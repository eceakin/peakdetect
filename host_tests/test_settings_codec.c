/*
 * test_settings_codec.c - settings_codec PC (Unity) testleri
 */
#include "unity.h"

#include <stdint.h>
#include <string.h>

#include "app_config.h"
#include "crc16.h"
#include "imu_convert.h"
#include "sensitivity.h"
#include "settings_codec.h"

void setUp(void) {}
void tearDown(void) {}

static void assert_is_default(const settings_t *s)
{
    TEST_ASSERT_EQUAL_UINT8(PD_SETTINGS_VERSION, s->version);
    TEST_ASSERT_EQUAL_UINT8(SENS_MED, s->sensitivity);
    for (int i = 0; i < 3; i++) {
        TEST_ASSERT_EQUAL_INT16(0, s->calib.gyro_bias[i]);
        TEST_ASSERT_EQUAL_INT16(PD_SCALE_Q10_ONE, s->calib.accel_scale[i]);
    }
    TEST_ASSERT_TRUE(sensitivity_is_valid(s->sensitivity));
    TEST_ASSERT_TRUE(calib_is_valid(&s->calib));
}

static void assert_calib_equal(const calib_t *a, const calib_t *b)
{
    for (int i = 0; i < 3; i++) {
        TEST_ASSERT_EQUAL_INT16(a->gyro_bias[i], b->gyro_bias[i]);
        TEST_ASSERT_EQUAL_INT16(a->accel_scale[i], b->accel_scale[i]);
    }
}

static void test_default_values(void)
{
    settings_t s;
    memset(&s, 0xAA, sizeof s);
    settings_default(&s);
    assert_is_default(&s);

    uint8_t blob[PD_SETTINGS_BLOB_LEN];
    settings_pack(&s, blob);
    settings_t out;
    TEST_ASSERT_EQUAL_INT(SETTINGS_OK, settings_unpack(blob, sizeof blob, &out));
    TEST_ASSERT_EQUAL_UINT16(s.crc, out.crc);
}

static void test_pack_unpack_roundtrip(void)
{
    settings_t in = {
        .version = PD_SETTINGS_VERSION,
        .sensitivity = SENS_HIGH,
        .calib = {
            .gyro_bias = {-34, 12, -1200},
            .accel_scale = {1000, 1024, 1050},
        },
        .crc = 0,
    };

    uint8_t blob[PD_SETTINGS_BLOB_LEN];
    settings_pack(&in, blob);

    /* Little-endian ve sabit byte sırası kontrolü */
    TEST_ASSERT_EQUAL_UINT8(PD_SETTINGS_VERSION, blob[0]);
    TEST_ASSERT_EQUAL_UINT8(SENS_HIGH, blob[1]);
    /* -34 = 0xFFDE -> LE: 0xDE, 0xFF */
    TEST_ASSERT_EQUAL_UINT8(0xDE, blob[2]);
    TEST_ASSERT_EQUAL_UINT8(0xFF, blob[3]);
    /* 1000 = 0x03E8 -> LE: 0xE8, 0x03 */
    TEST_ASSERT_EQUAL_UINT8(0xE8, blob[8]);
    TEST_ASSERT_EQUAL_UINT8(0x03, blob[9]);

    settings_t out;
    memset(&out, 0x55, sizeof out);
    TEST_ASSERT_EQUAL_INT(SETTINGS_OK, settings_unpack(blob, sizeof blob, &out));
    TEST_ASSERT_EQUAL_UINT8(in.version, out.version);
    TEST_ASSERT_EQUAL_UINT8(in.sensitivity, out.sensitivity);
    assert_calib_equal(&in.calib, &out.calib);
    TEST_ASSERT_EQUAL_UINT16(crc16(blob, PD_SETTINGS_BLOB_LEN - 2), out.crc);
}

static void test_single_bit_flip_anywhere_gives_crc_error(void)
{
    settings_t in = {
        .version = PD_SETTINGS_VERSION,
        .sensitivity = SENS_LOW,
        .calib = {
            .gyro_bias = {45, -78, 100},
            .accel_scale = {1010, 1020, 1030},
        },
        .crc = 0,
    };

    uint8_t blob[PD_SETTINGS_BLOB_LEN];
    settings_pack(&in, blob);

    for (size_t byte_i = 0; byte_i < PD_SETTINGS_BLOB_LEN; byte_i++) {
        for (uint8_t bit = 0; bit < 8; bit++) {
            uint8_t bad[PD_SETTINGS_BLOB_LEN];
            memcpy(bad, blob, sizeof bad);
            bad[byte_i] ^= (uint8_t)(1u << bit);

            settings_t out;
            TEST_ASSERT_EQUAL_INT(SETTINGS_ERR_CRC, settings_unpack(bad, sizeof bad, &out));
            assert_is_default(&out);
        }
    }
}

static void test_wrong_version_returns_default(void)
{
    const uint8_t bad_versions[] = {0, (uint8_t)(PD_SETTINGS_VERSION + 1), 255};
    for (size_t i = 0; i < sizeof bad_versions; i++) {
        settings_t in;
        settings_default(&in);
        in.version = bad_versions[i];
        in.sensitivity = SENS_HIGH;
        in.calib.gyro_bias[0] = 55;

        uint8_t blob[PD_SETTINGS_BLOB_LEN];
        settings_pack(&in, blob); /* geçerli CRC ile yanlış sürüm */

        settings_t out;
        TEST_ASSERT_EQUAL_INT(SETTINGS_ERR_VERSION, settings_unpack(blob, sizeof blob, &out));
        assert_is_default(&out);
    }
}

static void test_wrong_length_and_null(void)
{
    settings_t in;
    settings_default(&in);
    in.sensitivity = SENS_LOW;
    uint8_t blob[PD_SETTINGS_BLOB_LEN + 4];
    memset(blob, 0, sizeof blob);
    settings_pack(&in, blob);

    const size_t bad_lens[] = {0, 1, PD_SETTINGS_BLOB_LEN - 1, PD_SETTINGS_BLOB_LEN + 1, sizeof blob};
    for (size_t i = 0; i < sizeof bad_lens / sizeof bad_lens[0]; i++) {
        settings_t out;
        TEST_ASSERT_EQUAL_INT(SETTINGS_ERR_LEN, settings_unpack(blob, bad_lens[i], &out));
        assert_is_default(&out);
    }

    settings_t out;
    TEST_ASSERT_EQUAL_INT(SETTINGS_ERR_LEN, settings_unpack(NULL, PD_SETTINGS_BLOB_LEN, &out));
    assert_is_default(&out);
    TEST_ASSERT_EQUAL_INT(SETTINGS_ERR_LEN, settings_unpack(blob, PD_SETTINGS_BLOB_LEN, NULL));
}

static void test_invalid_sensitivity_preserves_valid_calib(void)
{
    const uint8_t bad_sens[] = {3, 7, 255};
    for (size_t i = 0; i < sizeof bad_sens; i++) {
        settings_t in = {
            .version = PD_SETTINGS_VERSION,
            .sensitivity = bad_sens[i],
            .calib = {
                .gyro_bias = {-25, 40, -15},
                .accel_scale = {990, 1024, 1060},
            },
            .crc = 0,
        };
        uint8_t blob[PD_SETTINGS_BLOB_LEN];
        settings_pack(&in, blob);

        settings_t out;
        TEST_ASSERT_EQUAL_INT(SETTINGS_ERR_RANGE, settings_unpack(blob, sizeof blob, &out));
        TEST_ASSERT_EQUAL_UINT8(SENS_MED, out.sensitivity);
        assert_calib_equal(&in.calib, &out.calib);
    }
}

static void test_out_of_range_bias_preserves_valid_sensitivity(void)
{
    const int16_t bad_biases[] = {
        (int16_t)(PD_GYRO_BIAS_LIMIT_LSB + 1),
        (int16_t)(-PD_GYRO_BIAS_LIMIT_LSB - 1),
        INT16_MAX,
        INT16_MIN,
    };

    calib_t def_cal;
    calib_set_default(&def_cal);

    for (size_t i = 0; i < sizeof bad_biases / sizeof bad_biases[0]; i++) {
        settings_t in;
        settings_default(&in);
        in.sensitivity = SENS_HIGH;
        in.calib.gyro_bias[i % 3] = bad_biases[i];

        uint8_t blob[PD_SETTINGS_BLOB_LEN];
        settings_pack(&in, blob);

        settings_t out;
        TEST_ASSERT_EQUAL_INT(SETTINGS_ERR_RANGE, settings_unpack(blob, sizeof blob, &out));
        TEST_ASSERT_EQUAL_UINT8(SENS_HIGH, out.sensitivity);
        assert_calib_equal(&def_cal, &out.calib);
    }
}

static void test_out_of_range_scale_preserves_valid_sensitivity(void)
{
    const int16_t bad_scales[] = {
        (int16_t)(PD_ACCEL_SCALE_MIN_Q10 - 1),
        (int16_t)(PD_ACCEL_SCALE_MAX_Q10 + 1),
        0,
        -1024,
    };

    calib_t def_cal;
    calib_set_default(&def_cal);

    for (size_t i = 0; i < sizeof bad_scales / sizeof bad_scales[0]; i++) {
        settings_t in;
        settings_default(&in);
        in.sensitivity = SENS_LOW;
        in.calib.accel_scale[i % 3] = bad_scales[i];

        uint8_t blob[PD_SETTINGS_BLOB_LEN];
        settings_pack(&in, blob);

        settings_t out;
        TEST_ASSERT_EQUAL_INT(SETTINGS_ERR_RANGE, settings_unpack(blob, sizeof blob, &out));
        TEST_ASSERT_EQUAL_UINT8(SENS_LOW, out.sensitivity);
        assert_calib_equal(&def_cal, &out.calib);
    }
}

static void test_both_invalid_reset_both_to_default(void)
{
    settings_t in = {
        .version = PD_SETTINGS_VERSION,
        .sensitivity = 99,
        .calib = {
            .gyro_bias = {2000, 0, 0},
            .accel_scale = {1024, 1024, 1024},
        },
        .crc = 0,
    };
    uint8_t blob[PD_SETTINGS_BLOB_LEN];
    settings_pack(&in, blob);

    settings_t out;
    TEST_ASSERT_EQUAL_INT(SETTINGS_ERR_RANGE, settings_unpack(blob, sizeof blob, &out));
    assert_is_default(&out);
}

static void test_boundary_values_are_accepted(void)
{
    settings_t in = {
        .version = PD_SETTINGS_VERSION,
        .sensitivity = SENS_LOW,
        .calib = {
            .gyro_bias = {
                PD_GYRO_BIAS_LIMIT_LSB,
                (int16_t)(-PD_GYRO_BIAS_LIMIT_LSB),
                0,
            },
            .accel_scale = {
                PD_ACCEL_SCALE_MIN_Q10,
                PD_ACCEL_SCALE_MAX_Q10,
                PD_SCALE_Q10_ONE,
            },
        },
        .crc = 0,
    };

    uint8_t blob[PD_SETTINGS_BLOB_LEN];
    settings_pack(&in, blob);

    settings_t out;
    TEST_ASSERT_EQUAL_INT(SETTINGS_OK, settings_unpack(blob, sizeof blob, &out));
    TEST_ASSERT_EQUAL_UINT8(SENS_LOW, out.sensitivity);
    assert_calib_equal(&in.calib, &out.calib);

    /* SENS_HIGH üst sınır hassasiyet */
    in.sensitivity = SENS_HIGH;
    settings_pack(&in, blob);
    TEST_ASSERT_EQUAL_INT(SETTINGS_OK, settings_unpack(blob, sizeof blob, &out));
    TEST_ASSERT_EQUAL_UINT8(SENS_HIGH, out.sensitivity);
}

int main(void)
{
    UNITY_BEGIN();
    RUN_TEST(test_default_values);
    RUN_TEST(test_pack_unpack_roundtrip);
    RUN_TEST(test_single_bit_flip_anywhere_gives_crc_error);
    RUN_TEST(test_wrong_version_returns_default);
    RUN_TEST(test_wrong_length_and_null);
    RUN_TEST(test_invalid_sensitivity_preserves_valid_calib);
    RUN_TEST(test_out_of_range_bias_preserves_valid_sensitivity);
    RUN_TEST(test_out_of_range_scale_preserves_valid_sensitivity);
    RUN_TEST(test_both_invalid_reset_both_to_default);
    RUN_TEST(test_boundary_values_are_accepted);
    return UNITY_END();
}

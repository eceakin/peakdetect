/*
 * test_raw_logger.c - core/raw_logger birim testleri (yol haritası 6.6)
 */
#include <stddef.h>
#include <stdint.h>

#include "app_config.h"
#include "frame_codec.h"
#include "raw_logger.h"
#include "unity.h"

void setUp(void)
{
    raw_logger_reset();
}

void tearDown(void) {}

static imu_raw_t make_raw(int16_t ax, int16_t ay, int16_t az,
                          int16_t gx, int16_t gy, int16_t gz)
{
    imu_raw_t r = {
        .accel = { ax, ay, az },
        .gyro  = { gx, gy, gz },
        .temp  = 1234, /* çerçeveye girmez */
    };
    return r;
}

static raw_logger_in_t make_in(const imu_raw_t *raw)
{
    raw_logger_in_t in = {
        .raw            = raw,
        .decision       = GESTURE_NONE,
        .button_mark    = false,
        .saturated      = false,
        .gravity_frozen = false,
        .sensor_err     = false,
    };
    return in;
}

/* seq her çerçevede +1, 255'ten sonra 0'a sarar; reset 0'a döndürür */
static void test_seq_wraps_after_255(void)
{
    const imu_raw_t raw = make_raw(10, -20, 4096, 1, -2, 3);
    const raw_logger_in_t in = make_in(&raw);
    uint8_t buf[PD_FRAME_LEN];
    log_frame_t f;

    for (int i = 0; i < 260; i++) {
        raw_logger_build(&in, buf);
        TEST_ASSERT_EQUAL_INT(FRAME_OK, frame_unpack(buf, &f));
        TEST_ASSERT_EQUAL_UINT8((uint8_t)(i & 0xFF), f.seq);
    }

    raw_logger_reset();
    raw_logger_build(&in, buf);
    TEST_ASSERT_EQUAL_INT(FRAME_OK, frame_unpack(buf, &f));
    TEST_ASSERT_EQUAL_UINT8(0, f.seq);
}

/* Her bayrak biti tek tek doğru konumda ve ayrılmış bitler 7:6 hep 0 */
static void test_flags_individual_bits(void)
{
    const imu_raw_t raw = make_raw(0, 0, 4096, 0, 0, 0);
    uint8_t buf[PD_FRAME_LEN];
    log_frame_t f;

    /* Hiç bayrak yok */
    raw_logger_in_t in = make_in(&raw);
    raw_logger_build(&in, buf);
    TEST_ASSERT_EQUAL_INT(FRAME_OK, frame_unpack(buf, &f));
    TEST_ASSERT_EQUAL_HEX8(0x00u, f.flags);

    /* Karar bitleri 1:0 (WEB=1, ICE=2, FIRE=3) */
    const gesture_t gestures[] = { GESTURE_WEB, GESTURE_ICE, GESTURE_FIRE };
    for (size_t i = 0; i < 3; i++) {
        in = make_in(&raw);
        in.decision = gestures[i];
        raw_logger_build(&in, buf);
        TEST_ASSERT_EQUAL_INT(FRAME_OK, frame_unpack(buf, &f));
        TEST_ASSERT_EQUAL_HEX8((uint8_t)gestures[i], f.flags);
        TEST_ASSERT_EQUAL_HEX8(0x00u, (uint8_t)(f.flags & PD_FLAG_RESERVED_MASK));
    }

    /* Bit 2: buton işareti */
    in = make_in(&raw);
    in.button_mark = true;
    raw_logger_build(&in, buf);
    TEST_ASSERT_EQUAL_INT(FRAME_OK, frame_unpack(buf, &f));
    TEST_ASSERT_EQUAL_HEX8(PD_FLAG_BUTTON, f.flags);

    /* Bit 3: doymuş örnek */
    in = make_in(&raw);
    in.saturated = true;
    raw_logger_build(&in, buf);
    TEST_ASSERT_EQUAL_INT(FRAME_OK, frame_unpack(buf, &f));
    TEST_ASSERT_EQUAL_HEX8(PD_FLAG_SATURATED, f.flags);

    /* Bit 4: yerçekimi donuk */
    in = make_in(&raw);
    in.gravity_frozen = true;
    raw_logger_build(&in, buf);
    TEST_ASSERT_EQUAL_INT(FRAME_OK, frame_unpack(buf, &f));
    TEST_ASSERT_EQUAL_HEX8(PD_FLAG_FROZEN, f.flags);

    /* Bit 5: sensör hatası */
    in = make_in(&raw);
    in.sensor_err = true;
    raw_logger_build(&in, buf);
    TEST_ASSERT_EQUAL_INT(FRAME_OK, frame_unpack(buf, &f));
    TEST_ASSERT_EQUAL_HEX8(PD_FLAG_SENSOR_ERR, f.flags);
}

/* Tüm bayraklar birlikte konduğunda doğru maske, ayrılmış bitler 7:6 yine 0 */
static void test_flags_combined_and_reserved_zero(void)
{
    const imu_raw_t raw = make_raw(100, 200, 300, -10, -20, -30);
    raw_logger_in_t in = {
        .raw            = &raw,
        .decision       = GESTURE_FIRE,
        .button_mark    = true,
        .saturated      = true,
        .gravity_frozen = true,
        .sensor_err     = true,
    };
    uint8_t buf[PD_FRAME_LEN];
    log_frame_t f;

    raw_logger_build(&in, buf);
    TEST_ASSERT_EQUAL_INT(FRAME_OK, frame_unpack(buf, &f));

    const uint8_t expected = (uint8_t)(GESTURE_FIRE | PD_FLAG_BUTTON | PD_FLAG_SATURATED |
                                       PD_FLAG_FROZEN | PD_FLAG_SENSOR_ERR);
    TEST_ASSERT_EQUAL_HEX8(expected, f.flags);
    TEST_ASSERT_EQUAL_HEX8(0x00u, (uint8_t)(f.flags & PD_FLAG_RESERVED_MASK));

    /* Geçersiz gesture_t değeri karar bitlerine çöp yazmamalı */
    in = make_in(&raw);
    in.decision = (gesture_t)0xFF;
    raw_logger_build(&in, buf);
    TEST_ASSERT_EQUAL_INT(FRAME_OK, frame_unpack(buf, &f));
    TEST_ASSERT_EQUAL_HEX8(0x00u, f.flags);
}

/* Sensör hatası: ilk örnek yoksa 0, varsa önceki başarılı örnek; seq yine +1 */
static void test_sensor_error_uses_previous_or_zero(void)
{
    uint8_t buf[PD_FRAME_LEN];
    log_frame_t f;

    /* Açılıştan beri hiç başarılı örnek yokken sensör hatası -> eksenler 0 */
    raw_logger_in_t in = make_in(NULL);
    in.sensor_err = true;
    raw_logger_build(&in, buf);
    TEST_ASSERT_EQUAL_INT(FRAME_OK, frame_unpack(buf, &f));
    TEST_ASSERT_EQUAL_UINT8(0, f.seq);
    TEST_ASSERT_EQUAL_HEX8(PD_FLAG_SENSOR_ERR, f.flags);
    for (int i = 0; i < 3; i++) {
        TEST_ASSERT_EQUAL_INT16(0, f.accel[i]);
        TEST_ASSERT_EQUAL_INT16(0, f.gyro[i]);
    }

    /* Başarılı bir örnek geldi */
    const imu_raw_t good = make_raw(-1234, 5678, 4096, -32768, 32767, -1);
    in = make_in(&good);
    raw_logger_build(&in, buf);
    TEST_ASSERT_EQUAL_INT(FRAME_OK, frame_unpack(buf, &f));
    TEST_ASSERT_EQUAL_UINT8(1, f.seq);
    TEST_ASSERT_EQUAL_HEX8(0x00u, f.flags);

    /* Sonraki tick'te sensör hatası: sahte yeni raw verilse bile önceki başarılı örnek gider */
    const imu_raw_t junk = make_raw(999, 999, 999, 999, 999, 999);
    in = make_in(&junk);
    in.sensor_err = true;
    raw_logger_build(&in, buf);
    TEST_ASSERT_EQUAL_INT(FRAME_OK, frame_unpack(buf, &f));
    TEST_ASSERT_EQUAL_UINT8(2, f.seq);
    TEST_ASSERT_EQUAL_HEX8(PD_FLAG_SENSOR_ERR, f.flags);
    for (int i = 0; i < 3; i++) {
        TEST_ASSERT_EQUAL_INT16(good.accel[i], f.accel[i]);
        TEST_ASSERT_EQUAL_INT16(good.gyro[i], f.gyro[i]);
    }

    /* Yeni başarılı örnek önceki örneği günceller */
    const imu_raw_t newer = make_raw(11, 22, 33, 44, 55, 66);
    in = make_in(&newer);
    raw_logger_build(&in, buf);
    TEST_ASSERT_EQUAL_INT(FRAME_OK, frame_unpack(buf, &f));
    TEST_ASSERT_EQUAL_UINT8(3, f.seq);
    TEST_ASSERT_EQUAL_HEX8(0x00u, f.flags);
    for (int i = 0; i < 3; i++) {
        TEST_ASSERT_EQUAL_INT16(newer.accel[i], f.accel[i]);
        TEST_ASSERT_EQUAL_INT16(newer.gyro[i], f.gyro[i]);
    }
}

/* frame_unpack ile geri çözülünce eksenler, bayraklar, sync ve checksum birebir tutar */
static void test_pack_unpack_roundtrip_and_checksum(void)
{
    const imu_raw_t raw = make_raw(-32768, 0, 32767, -15000, 12345, -1);
    raw_logger_in_t in = {
        .raw            = &raw,
        .decision       = GESTURE_ICE,
        .button_mark    = true,
        .saturated      = true,
        .gravity_frozen = false,
        .sensor_err     = false,
    };
    uint8_t buf[PD_FRAME_LEN];
    raw_logger_build(&in, buf);

    TEST_ASSERT_EQUAL_HEX8(PD_FRAME_SYNC, buf[0]);
    TEST_ASSERT_EQUAL_HEX8(frame_checksum(buf), buf[PD_FRAME_LEN - 1]);

    log_frame_t f;
    TEST_ASSERT_EQUAL_INT(FRAME_OK, frame_unpack(buf, &f));
    TEST_ASSERT_EQUAL_UINT8(0, f.seq);
    TEST_ASSERT_EQUAL_HEX8((uint8_t)(GESTURE_ICE | PD_FLAG_BUTTON | PD_FLAG_SATURATED), f.flags);
    for (int i = 0; i < 3; i++) {
        TEST_ASSERT_EQUAL_INT16(raw.accel[i], f.accel[i]);
        TEST_ASSERT_EQUAL_INT16(raw.gyro[i], f.gyro[i]);
    }
}

/* raw_logger_skip kaçırılan tikler için seq'i ileri sarar (8 bit sarma dahil) */
static void test_skip_advances_seq_with_wrap(void)
{
    const imu_raw_t raw = make_raw(0, 0, 4096, 0, 0, 0);
    const raw_logger_in_t in = make_in(&raw);
    uint8_t buf[PD_FRAME_LEN];
    log_frame_t f;

    raw_logger_skip(254);
    raw_logger_build(&in, buf);
    TEST_ASSERT_EQUAL_INT(FRAME_OK, frame_unpack(buf, &f));
    TEST_ASSERT_EQUAL_UINT8(254, f.seq);

    raw_logger_skip(3); /* 255 -> 255+3 = 2 (mod 256) */
    raw_logger_build(&in, buf);
    TEST_ASSERT_EQUAL_INT(FRAME_OK, frame_unpack(buf, &f));
    TEST_ASSERT_EQUAL_UINT8(2, f.seq);
}

/* NULL girdi/çıktı güvenliği: çökmez ve seq ilerlemez */
static void test_null_guards(void)
{
    const imu_raw_t raw = make_raw(1, 2, 3, 4, 5, 6);
    const raw_logger_in_t in = make_in(&raw);
    uint8_t buf[PD_FRAME_LEN];
    log_frame_t f;

    raw_logger_build(NULL, buf);
    raw_logger_build(&in, NULL);

    raw_logger_build(&in, buf);
    TEST_ASSERT_EQUAL_INT(FRAME_OK, frame_unpack(buf, &f));
    TEST_ASSERT_EQUAL_UINT8(0, f.seq);
}

int main(void)
{
    UNITY_BEGIN();
    RUN_TEST(test_seq_wraps_after_255);
    RUN_TEST(test_flags_individual_bits);
    RUN_TEST(test_flags_combined_and_reserved_zero);
    RUN_TEST(test_sensor_error_uses_previous_or_zero);
    RUN_TEST(test_pack_unpack_roundtrip_and_checksum);
    RUN_TEST(test_skip_advances_seq_with_wrap);
    RUN_TEST(test_null_guards);
    return UNITY_END();
}

/*
 * settings_codec.c - NVS ayar blob'unun paketleme, çözme ve doğrulaması (bkz. settings_codec.h)
 */
#include "settings_codec.h"

#include "crc16.h"
#include "imu_convert.h"
#include "sensitivity.h"

/* ------------------------------------------------------------------ */
/* Little-endian yardımcıları (platform bayt sırasından bağımsız)      */
/* ------------------------------------------------------------------ */

static void put_u16_le(uint8_t *p, uint16_t u)
{
    p[0] = (uint8_t)(u & 0xFFu);
    p[1] = (uint8_t)(u >> 8);
}

static uint16_t get_u16_le(const uint8_t *p)
{
    return (uint16_t)((uint16_t)p[0] | ((uint16_t)p[1] << 8));
}

static void put_i16_le(uint8_t *p, int16_t v)
{
    put_u16_le(p, (uint16_t)v);
}

static int16_t get_i16_le(const uint8_t *p)
{
    return (int16_t)get_u16_le(p);
}

static uint16_t compute_settings_crc(const settings_t *s)
{
    uint8_t buf[PD_SETTINGS_BLOB_LEN];
    settings_pack(s, buf);
    return get_u16_le(&buf[PD_SETTINGS_BLOB_LEN - 2]);
}

/* ------------------------------------------------------------------ */
/* Açık arayüz                                                         */
/* ------------------------------------------------------------------ */

void settings_default(settings_t *s)
{
    if (s == NULL) {
        return;
    }
    s->version = (uint8_t)PD_SETTINGS_VERSION;
    s->sensitivity = (uint8_t)PD_SENS_DEFAULT;
    calib_set_default(&s->calib);
    s->crc = compute_settings_crc(s);
}

void settings_pack(const settings_t *s, uint8_t out[PD_SETTINGS_BLOB_LEN])
{
    if (s == NULL || out == NULL) {
        return;
    }
    out[0] = s->version;
    out[1] = s->sensitivity;
    for (int i = 0; i < 3; i++) {
        put_i16_le(&out[2 + 2 * i], s->calib.gyro_bias[i]);   /* byte 2..7  */
        put_i16_le(&out[8 + 2 * i], s->calib.accel_scale[i]); /* byte 8..13 */
    }
    const uint16_t c = crc16(out, PD_SETTINGS_BLOB_LEN - 2);
    put_u16_le(&out[14], c);                                  /* byte 14..15 */
}

settings_status_t settings_unpack(const uint8_t *in, size_t len, settings_t *out)
{
    if (out == NULL) {
        return SETTINGS_ERR_LEN;
    }
    if (in == NULL || len != (size_t)PD_SETTINGS_BLOB_LEN) {
        settings_default(out);
        return SETTINGS_ERR_LEN;
    }

    const uint16_t expected_crc = crc16(in, PD_SETTINGS_BLOB_LEN - 2);
    const uint16_t stored_crc = get_u16_le(&in[14]);
    if (stored_crc != expected_crc) {
        settings_default(out);
        return SETTINGS_ERR_CRC;
    }

    const uint8_t ver = in[0];
    if (ver != (uint8_t)PD_SETTINGS_VERSION) {
        settings_default(out);
        return SETTINGS_ERR_VERSION;
    }

    out->version = ver;
    out->sensitivity = in[1];
    for (int i = 0; i < 3; i++) {
        out->calib.gyro_bias[i] = get_i16_le(&in[2 + 2 * i]);
        out->calib.accel_scale[i] = get_i16_le(&in[8 + 2 * i]);
    }
    out->crc = stored_crc;

    bool range_err = false;
    if (!sensitivity_is_valid(out->sensitivity)) {
        out->sensitivity = (uint8_t)PD_SENS_DEFAULT;
        range_err = true;
    }
    if (!calib_is_valid(&out->calib)) {
        calib_set_default(&out->calib);
        range_err = true;
    }

    if (range_err) {
        out->crc = compute_settings_crc(out);
        return SETTINGS_ERR_RANGE;
    }
    return SETTINGS_OK;
}

/*
 * raw_logger.c - LOG modu 16 byte'lık ham veri çerçevesi üreticisi (bkz. raw_logger.h)
 */
#include "raw_logger.h"

#include <stddef.h>

#include "frame_codec.h"

static uint8_t s_seq;          /* sıra sayacı, 0..255 (her çerçevede +1, 8 bit sarar) */
static imu_raw_t s_last_raw;   /* son başarılı ham örnek, LSB; hiç yoksa 0 */

static uint8_t build_flags(const raw_logger_in_t *in, bool sensor_err)
{
    uint8_t flags = 0;

    if (in->decision == GESTURE_WEB || in->decision == GESTURE_ICE ||
        in->decision == GESTURE_FIRE) {
        flags |= (uint8_t)((uint8_t)in->decision & PD_FLAG_DECISION_MASK);
    }
    if (in->button_mark) {
        flags |= PD_FLAG_BUTTON;
    }
    if (in->saturated) {
        flags |= PD_FLAG_SATURATED;
    }
    if (in->gravity_frozen) {
        flags |= PD_FLAG_FROZEN;
    }
    if (sensor_err) {
        flags |= PD_FLAG_SENSOR_ERR;
    }

    /* Ayrılmış bitler (7:6) her zaman 0 */
    flags &= (uint8_t)~PD_FLAG_RESERVED_MASK;
    return flags;
}

void raw_logger_reset(void)
{
    s_seq = 0;
    s_last_raw = (imu_raw_t){0};
}

void raw_logger_skip(uint32_t missed_ticks)
{
    s_seq = (uint8_t)(s_seq + (uint8_t)missed_ticks);
}

void raw_logger_build(const raw_logger_in_t *in, uint8_t out[PD_FRAME_LEN])
{
    if (in == NULL || out == NULL) {
        return;
    }

    const bool err = in->sensor_err || (in->raw == NULL);
    if (!err) {
        s_last_raw = *in->raw;
    }

    const uint8_t flags = build_flags(in, err);
    log_frame_t frame;
    frame_from_raw(&s_last_raw, s_seq, flags, &frame);
    frame_pack(&frame, out);

    s_seq++;
}

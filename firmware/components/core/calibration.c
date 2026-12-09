#include "calibration.h"

#include <stddef.h>

#include "app_config.h"
#include "imu_convert.h"

/*
 * Taşma: toplam en fazla PD_CALIB_SAMPLES * 32767 = 6 553 400 -> int32_t yeterli.
 * Fark (max - min) en fazla 65 535 -> int32_t yeterli.
 */

static cal_status_t s_status;
static cal_fail_t s_fail;
static pd_tick_t s_start;         /* tick, calibration_start anı */
static int16_t s_scale[3];        /* Q10, korunacak accel_scale */
static int32_t s_sum[3];          /* LSB toplamı */
static int16_t s_min[3], s_max[3]; /* LSB */
static uint16_t s_n;              /* toplanan örnek */

static bool is_saturated(int16_t v)
{
    return v >= PD_SAT_LIMIT || v <= -PD_SAT_LIMIT;
}

static bool raw_saturated(const imu_raw_t *raw)
{
    for (int i = 0; i < 3; i++) {
        if (is_saturated(raw->accel[i]) || is_saturated(raw->gyro[i])) {
            return true;
        }
    }
    return false;
}

/* En yakın tamsayıya yuvarlanan bölme; yarımlar sıfırdan uzağa (simetrik: f(-x) == -f(x)). */
static int32_t div_round(int32_t num, int32_t den)
{
    if (num >= 0) {
        return (num + den / 2) / den;
    }
    return -((-num + den / 2) / den);
}

static void mean_bias(int16_t out[3])
{
    for (int i = 0; i < 3; i++) {
        out[i] = (s_n == 0) ? 0 : (int16_t)div_round(s_sum[i], (int32_t)s_n);
    }
}

static void finish_fail(cal_fail_t why)
{
    s_status = CAL_DONE_FAIL;
    s_fail = why;
}

void calibration_reset(void)
{
    s_status = CAL_IDLE;
    s_fail = CAL_FAIL_NONE;
    s_start = 0;
    s_n = 0;
    for (int i = 0; i < 3; i++) {
        s_scale[i] = PD_SCALE_Q10_ONE;
        s_sum[i] = 0;
        s_min[i] = 0;
        s_max[i] = 0;
    }
}

void calibration_start(const calib_t *current, pd_tick_t now)
{
    calibration_reset();
    if (current != NULL) {
        for (int i = 0; i < 3; i++) {
            s_scale[i] = current->accel_scale[i];
        }
    }
    s_start = now;
    s_status = CAL_SETTLING;
}

cal_status_t calibration_feed(const imu_raw_t *raw, pd_tick_t now)
{
    if (s_status == CAL_SETTLING) {
        /* İşaretsiz çıkarma: tick sayacı başa dönse de geçen süre doğru çıkar. */
        pd_tick_t elapsed = now - s_start;
        if (elapsed < (pd_tick_t)PD_CALIB_SETTLE_TICKS) {
            return s_status;
        }
        s_status = CAL_COLLECTING; /* bu örnek toplanan ilk örnek olur */
    }
    if (s_status != CAL_COLLECTING) {
        return s_status; /* IDLE ya da bitmiş: örnek yok sayılır */
    }

    if (raw_saturated(raw)) {
        finish_fail(CAL_FAIL_SATURATED);
        return s_status;
    }

    bool moved = false;
    for (int i = 0; i < 3; i++) {
        int16_t g = raw->gyro[i];
        if (s_n == 0 || g < s_min[i]) {
            s_min[i] = g;
        }
        if (s_n == 0 || g > s_max[i]) {
            s_max[i] = g;
        }
        s_sum[i] += g;
        if ((int32_t)s_max[i] - (int32_t)s_min[i] > PD_CALIB_MAX_SPREAD_LSB) {
            moved = true;
        }
    }
    s_n++;

    if (moved) {
        finish_fail(CAL_FAIL_MOVED);
        return s_status;
    }

    if (s_n >= PD_CALIB_SAMPLES) {
        calib_t c;
        mean_bias(c.gyro_bias);
        for (int i = 0; i < 3; i++) {
            c.accel_scale[i] = s_scale[i];
        }
        if (calib_is_valid(&c)) {
            s_status = CAL_DONE_OK;
        } else {
            finish_fail(CAL_FAIL_RANGE);
        }
    }
    return s_status;
}

void calibration_get(cal_result_t *out)
{
    out->status = s_status;
    out->fail = s_fail;
    out->n_samples = s_n;
    mean_bias(out->bias);
    for (int i = 0; i < 3; i++) {
        out->calib.gyro_bias[i] = out->bias[i];
        out->calib.accel_scale[i] = s_scale[i];
    }
}

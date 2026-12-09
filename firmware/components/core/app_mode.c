/*
 * app_mode.c - sistem mod durum makinesi geçiş kararı (bkz. app_mode.h)
 */
#include "app_mode.h"

#include <stddef.h>

#include "app_config.h"

sys_mode_t app_mode_next(sys_mode_t cur, const app_mode_input_t *in)
{
    if (in == NULL) {
        return cur;
    }

    switch (cur) {
    case MODE_BOOT:
        if (in->boot_done) {
            return MODE_SELFTEST;
        }
        return MODE_BOOT;

    case MODE_SELFTEST:
        if (in->who_am_i_checked) {
            return in->who_am_i_ok ? MODE_CALIBRATE : MODE_FAULT;
        }
        return MODE_SELFTEST;

    case MODE_CALIBRATE:
        if (in->i2c_err_streak >= (uint8_t)PD_I2C_RETRIES) {
            return MODE_FAULT;
        }
        if (in->cal_done) {
            /* Ekip kararı: OK de FAIL de devam eder (FAIL'de bias 0 ile).
             * LOG isteği yalnızca CONFIG_PD_LOG_MODE_ENABLE (log_enabled) açıkken geçerlidir. */
            (void)in->cal_ok;
            if (in->log_enabled && (in->log_requested || in->btn == BTN_HELD_AT_BOOT)) {
                return MODE_LOG;
            }
            return MODE_RUN;
        }
        return MODE_CALIBRATE;

    case MODE_RUN:
        if (in->i2c_err_streak >= (uint8_t)PD_I2C_RETRIES) {
            return MODE_FAULT;
        }
        if (in->btn == BTN_LONG) {
            return MODE_CALIBRATE;
        }
        /* BTN_SHORT mod değiştirmez (yalnızca hassasiyet).
         * BTN_HELD_AT_BOOT yalnızca açılış kalibrasyonundan sonra LOG'a geçirir; RUN'da etkisiz. */
        return MODE_RUN;

    case MODE_FAULT:
        if (in->sensor_ok) {
            return MODE_RUN;
        }
        return MODE_FAULT;

    case MODE_LOG:
        /* LOG'dan çıkış yok (yalnızca reset). Sensör hatası FAULT'a geçirmez. */
        return MODE_LOG;

    default:
        return cur;
    }
}

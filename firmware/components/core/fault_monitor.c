/*
 * fault_monitor.c - hata izleme ve kurtarma kararları (bkz. fault_monitor.h)
 */
#include "fault_monitor.h"

#include <stddef.h>

#include "app_config.h"

static bool s_active;            /* FAULT sürüyor */
static fault_t s_fault;          /* etkin hata */
static bool s_can_reset;         /* bu FAULT'ta watchdog reset'i istenebilir mi (RUN'dan girildiyse) */
static bool s_reset_requested;   /* FM_ACT_WDT_RESET bir kez istendi */
static bool s_reinit_ok;         /* son yeniden kurulum başarılı */
static pd_tick_t s_fault_start;  /* tick, FAULT'a giriş anı */
static pd_tick_t s_last_try;     /* tick, son kurtarma + yeniden kurulum isteği */

static uint8_t s_err_streak;     /* art arda okuma hatası, adet */
static bool s_bus_recovered;     /* bu hata serisinde veri yolu kurtarması bir kez istendi */

static imu_raw_t s_prev;         /* son başarılı ham örnek (LSB) */
static bool s_have_prev;         /* s_prev geçerli */
static uint16_t s_same_run;      /* birebir aynı örnek dizisinin uzunluğu, adet */

static bool s_overrun_reported;  /* en az bir ERR,OVERRUN gönderildi */
static pd_tick_t s_last_overrun; /* tick, son ERR,OVERRUN */

static uint32_t s_recoveries;    /* FAULT'tan toparlanma sayısı */

static bool same_sample(const imu_raw_t *a, const imu_raw_t *b)
{
    for (int i = 0; i < 3; i++) {
        if (a->accel[i] != b->accel[i] || a->gyro[i] != b->gyro[i]) {
            return false;
        }
    }
    return true;
}

static void clear_counters(void)
{
    s_err_streak = 0;
    s_bus_recovered = false;
    s_have_prev = false;
    s_same_run = 0;
}

static void enter_fault(fault_t f, bool can_reset, pd_tick_t now, fm_output_t *out)
{
    s_active = true;
    s_fault = f;
    s_can_reset = can_reset;
    s_reset_requested = false;
    s_reinit_ok = false;
    s_fault_start = now;
    s_last_try = now;
    clear_counters();
    out->actions |= FM_ACT_REPORT | FM_ACT_BUS_RECOVER | FM_ACT_SENSOR_REINIT;
    out->fault = f;
}

void fault_monitor_reset(void)
{
    s_active = false;
    s_fault = FAULT_NONE;
    s_can_reset = false;
    s_reset_requested = false;
    s_reinit_ok = false;
    s_fault_start = 0;
    s_last_try = 0;
    clear_counters();
    s_overrun_reported = false;
    s_last_overrun = 0;
    s_recoveries = 0;
}

void fault_monitor_force(fault_t f, pd_tick_t now)
{
    s_active = true;
    s_fault = f;
    s_can_reset = false; /* açılış hatası: reset döngüsüne girme */
    s_reset_requested = false;
    s_reinit_ok = false;
    s_fault_start = now;
    /* İlk update'te hemen bir deneme yapılsın (işaretsiz çıkarma: başa dönmede de doğru) */
    s_last_try = now - (pd_tick_t)PD_FAULT_RETRY_TICKS;
    clear_counters();
}

void fault_monitor_reinit_result(bool ok)
{
    s_reinit_ok = ok;
}

static void check_overrun(const fm_input_t *in, pd_tick_t now, fm_output_t *out)
{
    if (!in->tick_missed) {
        return;
    }
    if (!s_overrun_reported ||
        (pd_tick_t)(now - s_last_overrun) >= (pd_tick_t)PD_FAULT_REPORT_MIN_TICKS) {
        s_overrun_reported = true;
        s_last_overrun = now;
        /* FAULT girişi aynı tick'te REPORT kullanırsa o öncelikli (aşağıda üzerine yazılır) */
        out->actions |= FM_ACT_REPORT;
        out->fault = FAULT_LOOP_OVERRUN;
    }
}

static void update_normal(const fm_input_t *in, pd_tick_t now, fm_output_t *out)
{
    if (in->tick_missed || !in->read_attempted) {
        return;
    }
    if (in->read_ok && in->raw != NULL) {
        s_err_streak = 0;
        s_bus_recovered = false;
        if (s_have_prev && same_sample(in->raw, &s_prev)) {
            if (s_same_run < UINT16_MAX) {
                s_same_run++;
            }
        } else {
            s_same_run = 1;
        }
        s_prev = *in->raw;
        s_have_prev = true;
        if (s_same_run >= (uint16_t)PD_STUCK_SAMPLES) {
            enter_fault(FAULT_SENSOR_STUCK, in->mode_is_run, now, out);
        }
        return;
    }

    /* Okuma hatası: takılı örnek dizisi bozulur */
    s_have_prev = false;
    s_same_run = 0;
    if (s_err_streak < UINT8_MAX) {
        s_err_streak++;
    }
    if (!s_bus_recovered) {
        if (s_err_streak >= (uint8_t)PD_I2C_ERRORS_TO_RECOVER) {
            out->actions |= FM_ACT_BUS_RECOVER;
            s_bus_recovered = true;
            s_err_streak = 0;
        }
    } else if (s_err_streak >= (uint8_t)PD_I2C_RETRIES) {
        enter_fault(FAULT_I2C, in->mode_is_run, now, out);
    }
}

static void update_fault(const fm_input_t *in, pd_tick_t now, fm_output_t *out)
{
    /* Toparlanma: yeniden kurulum başarılı ve ardından gerçek bir okuma başarılı */
    if (s_reinit_ok && !in->tick_missed && in->read_attempted && in->read_ok) {
        s_active = false;
        s_fault = FAULT_NONE;
        s_reinit_ok = false;
        s_recoveries++;
        clear_counters();
        out->actions |= FM_ACT_CLEARED;
        return;
    }

    if ((pd_tick_t)(now - s_last_try) >= (pd_tick_t)PD_FAULT_RETRY_TICKS) {
        s_last_try = now;
        s_reinit_ok = false;
        out->actions |= FM_ACT_BUS_RECOVER | FM_ACT_SENSOR_REINIT;
    }

    if (s_can_reset && !s_reset_requested &&
        (pd_tick_t)(now - s_fault_start) >= (pd_tick_t)PD_FAULT_RESET_TICKS) {
        s_reset_requested = true;
        out->actions |= FM_ACT_WDT_RESET;
    }
}

void fault_monitor_update(const fm_input_t *in, pd_tick_t now, fm_output_t *out)
{
    out->actions = FM_ACT_NONE;
    out->fault = FAULT_NONE;
    if (in == NULL) {
        return;
    }
    check_overrun(in, now, out);
    if (s_active) {
        update_fault(in, now, out);
    } else {
        update_normal(in, now, out);
    }
}

bool fault_monitor_active(void)
{
    return s_active;
}

fault_t fault_monitor_fault(void)
{
    return s_active ? s_fault : FAULT_NONE;
}

uint32_t fault_monitor_recoveries(void)
{
    return s_recoveries;
}

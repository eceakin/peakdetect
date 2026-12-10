#include "event_reporter.h"

#include <stddef.h>

#include "frame_codec.h"

/* aim_due() fazın tick sayacı başa dönünce kaymaması için periyodun 2'nin kuvveti olmasına dayanır */
#if (PD_AIM_PERIOD_TICKS <= 0) || (PD_AIM_PERIOD_TICKS & (PD_AIM_PERIOD_TICKS - 1))
#error "event_reporter: PD_AIM_PERIOD_TICKS 2'nin kuvveti olmalı"
#endif

static sys_mode_t s_mode;
static bool s_stat_enabled;
static pd_tick_t s_run_start; /* tick, RUN'a son giriş anı (AIM fazı buna göre) */
static uint32_t s_dropped;    /* biçimlendirilemeyen satır sayısı */

/* ---------------- Mod kuralları ---------------- */

/* CFG, CAL, ERR, STAT: LOG dışındaki her modda */
static bool text_allowed(void)
{
    return s_mode != MODE_LOG;
}

/* EVT ve AIM: yalnızca RUN */
static bool run_only(void)
{
    return s_mode == MODE_RUN;
}

static bool aim_due(pd_tick_t now)
{
    /* İşaretsiz çıkarma tick sayacı başa dönse de doğru. 2^32, PD_AIM_PERIOD_TICKS'e (4)
     * tam bölündüğü için faz başa dönmede de kaymaz. */
    pd_tick_t since = now - s_run_start;
    return (since % (pd_tick_t)PD_AIM_PERIOD_TICKS) == 0;
}

/* ---------------- Çıktı yardımcıları ---------------- */

static void out_clear(report_out_t *out)
{
    out->n = 0;
}

/* len: line_*'ın dönüşü. -1 ise satır atılır ve sayılır; değilse satır kabul edilir. */
static void out_commit(report_out_t *out, int len)
{
    if (len < 0) {
        s_dropped++;
        return;
    }
    out->len[out->n] = (uint8_t)len;
    out->n++;
}

/* Sıradaki boş satırın tamponu */
static char *out_slot(report_out_t *out)
{
    return out->line[out->n];
}

#define SLOT_SIZE ((size_t)(PD_LINE_MAX + 1))

/* ---------------- Genel arayüz ---------------- */

void reporter_reset(bool stat_enabled)
{
    s_mode = MODE_BOOT;
    s_stat_enabled = stat_enabled;
    s_run_start = 0;
    s_dropped = 0;
}

void reporter_set_mode(sys_mode_t mode, pd_tick_t now)
{
    if (mode == MODE_RUN && s_mode != MODE_RUN) {
        s_run_start = now; /* giriş tick'inde hemen AIM */
    }
    s_mode = mode;
}

sys_mode_t reporter_mode(void)
{
    return s_mode;
}

void reporter_tick(pd_tick_t now, const aim_t *aim, const gesture_result_t *evt, report_out_t *out)
{
    out_clear(out);
    if (!run_only()) {
        return;
    }
    /* Önce AIM: aynı tick'teki EVT bu nişanı kullanır (protocol.md) */
    if (aim != NULL && aim_due(now)) {
        out_commit(out, line_aim(out_slot(out), SLOT_SIZE, aim->yaw, aim->pitch));
    }
    if (evt != NULL && evt->gesture != GESTURE_NONE) {
        out_commit(out, line_evt(out_slot(out), SLOT_SIZE, evt));
    }
}

void reporter_boot(const char *fw, const char *reset, int imu_id, report_out_t *out)
{
    out_clear(out);
    out_commit(out, line_boot(out_slot(out), SLOT_SIZE, fw, reset, imu_id));
}

void reporter_cfg(sensitivity_t level, report_out_t *out)
{
    out_clear(out);
    if (text_allowed()) {
        out_commit(out, line_cfg(out_slot(out), SLOT_SIZE, level));
    }
}

void reporter_cal(bool ok, const int16_t bias[3], report_out_t *out)
{
    out_clear(out);
    if (text_allowed()) {
        out_commit(out, line_cal(out_slot(out), SLOT_SIZE, ok, bias));
    }
}

void reporter_err(fault_t fault, report_out_t *out)
{
    out_clear(out);
    if (text_allowed()) {
        out_commit(out, line_err(out_slot(out), SLOT_SIZE, fault));
    }
}

void reporter_stat(uint32_t loop_max_us, uint32_t overruns, uint32_t i2c_errors, report_out_t *out)
{
    out_clear(out);
    if (text_allowed() && s_stat_enabled) {
        out_commit(out, line_stat(out_slot(out), SLOT_SIZE, loop_max_us, overruns, i2c_errors));
    }
}

void reporter_aimmode(bool free, report_out_t *out)
{
    out_clear(out);
    if (text_allowed()) {
        out_commit(out, line_aimmode(out_slot(out), SLOT_SIZE, free));
    }
}

uint32_t reporter_dropped(void)
{
    return s_dropped;
}

#include <stdint.h>
#include <string.h>

#include "app_config.h"
#include "event_reporter.h"
#include "unity.h"

void setUp(void) { reporter_reset(false); }
void tearDown(void) {}

static const int16_t BIAS[3] = {-34, 12, 7};

static aim_t aim(int16_t yaw, int16_t pitch)
{
    aim_t a = {.yaw = yaw, .pitch = pitch, .frozen = false};
    return a;
}

static gesture_result_t evt(gesture_t g, pd_tick_t t)
{
    gesture_result_t r = {.gesture = g, .reject = REJECT_NONE, .peak_mg = 2310, .margin_pct = 54, .t = t};
    return r;
}

/* RUN'a girip n tick boyunca sabit nişan verir; gelen AIM satırı sayısını döndürür */
static int count_aims(pd_tick_t t0, int n)
{
    int count = 0;
    aim_t a = aim(0, 0);
    report_out_t out;
    for (int i = 0; i < n; i++) {
        reporter_tick(t0 + (pd_tick_t)i, &a, NULL, &out);
        for (int k = 0; k < out.n; k++) {
            if (strncmp(out.line[k], "AIM,", 4) == 0) {
                count++;
            }
        }
    }
    return count;
}

static sys_mode_t const ALL_MODES[] = {MODE_BOOT, MODE_SELFTEST, MODE_RUN, MODE_CALIBRATE, MODE_LOG, MODE_FAULT};
#define N_MODES ((int)(sizeof(ALL_MODES) / sizeof(ALL_MODES[0])))

/* ================== Her satır türü doğru biçimde ================== */

static void test_each_line_type_text(void)
{
    report_out_t out;
    reporter_reset(true);
    reporter_set_mode(MODE_RUN, 0);

    reporter_boot(PD_FW_VERSION, "POWERON", 0x70, &out);
    TEST_ASSERT_EQUAL_UINT8(1, out.n);
    TEST_ASSERT_EQUAL_STRING("BOOT,0.1.0,POWERON,0x70\n", out.line[0]);
    TEST_ASSERT_EQUAL_UINT8(strlen(out.line[0]), out.len[0]);

    reporter_cfg(SENS_HIGH, &out);
    TEST_ASSERT_EQUAL_STRING("CFG,HIGH\n", out.line[0]);

    reporter_cal(true, BIAS, &out);
    TEST_ASSERT_EQUAL_STRING("CAL,OK,-34,12,7\n", out.line[0]);
    reporter_cal(false, BIAS, &out);
    TEST_ASSERT_EQUAL_STRING("CAL,FAIL,-34,12,7\n", out.line[0]);

    reporter_err(FAULT_I2C, &out);
    TEST_ASSERT_EQUAL_STRING("ERR,I2C\n", out.line[0]);

    reporter_stat(612, 0, 3, &out);
    TEST_ASSERT_EQUAL_STRING("STAT,612,0,3\n", out.line[0]);

    aim_t a = aim(-125, 40);
    gesture_result_t e = evt(GESTURE_FIRE, 9643); /* 48215 ms */
    reporter_tick(0, &a, &e, &out);
    TEST_ASSERT_EQUAL_UINT8(2, out.n);
    TEST_ASSERT_EQUAL_STRING("AIM,-125,40\n", out.line[0]);
    TEST_ASSERT_EQUAL_STRING("EVT,FIRE,2310,48215,54\n", out.line[1]);
    TEST_ASSERT_EQUAL_UINT8(strlen(out.line[1]), out.len[1]);
    TEST_ASSERT_EQUAL_UINT32(0, reporter_dropped());
}

/* Her hareket türü için EVT */
static void test_evt_for_each_gesture(void)
{
    const gesture_t g[3] = {GESTURE_WEB, GESTURE_ICE, GESTURE_FIRE};
    const char *exp[3] = {"EVT,WEB,", "EVT,ICE,", "EVT,FIRE,"};
    report_out_t out;
    reporter_set_mode(MODE_RUN, 0);
    for (int i = 0; i < 3; i++) {
        gesture_result_t e = evt(g[i], 100);
        reporter_tick(1, NULL, &e, &out); /* takvim dışı tick, nişan yok */
        TEST_ASSERT_EQUAL_UINT8(1, out.n);
        TEST_ASSERT_EQUAL_INT(0, strncmp(exp[i], out.line[0], strlen(exp[i])));
    }
}

/* Reddedilen karar (GESTURE_NONE) satır üretmez ve hata sayılmaz */
static void test_rejected_result_sends_nothing(void)
{
    report_out_t out;
    reporter_set_mode(MODE_RUN, 0);
    gesture_result_t e = evt(GESTURE_NONE, 100);
    e.reject = REJECT_AMBIGUOUS;
    reporter_tick(1, NULL, &e, &out);
    TEST_ASSERT_EQUAL_UINT8(0, out.n);
    TEST_ASSERT_EQUAL_UINT32(0, reporter_dropped());
}

/* ================== AIM takvimi ================== */

/* RUN'a girişte ilk tick'te hemen AIM, sonra her PD_AIM_PERIOD_TICKS'te bir */
static void test_aim_immediately_on_run_entry_then_every_period(void)
{
    const pd_tick_t t0 = 1001; /* 4'ün katı değil: faz giriş anına göre */
    reporter_set_mode(MODE_RUN, t0);
    aim_t a = aim(10, 20);
    report_out_t out;
    for (pd_tick_t i = 0; i < 40; i++) {
        reporter_tick(t0 + i, &a, NULL, &out);
        bool expect = (i % PD_AIM_PERIOD_TICKS) == 0;
        TEST_ASSERT_EQUAL_UINT8_MESSAGE(expect ? 1 : 0, out.n, "AIM takvimi");
    }
}

/* 1 saniyede (200 tick) tam 50 AIM: 50 Hz */
static void test_aim_rate_is_50hz(void)
{
    reporter_set_mode(MODE_RUN, 7);
    TEST_ASSERT_EQUAL_INT(PD_SAMPLE_HZ / PD_AIM_PERIOD_TICKS, count_aims(7, PD_SAMPLE_HZ));
}

/* Kaçırılan tick takvimi kaydırmaz: faz `now`a göre */
static void test_missed_tick_does_not_shift_schedule(void)
{
    reporter_set_mode(MODE_RUN, 0);
    aim_t a = aim(0, 0);
    report_out_t out;
    reporter_tick(0, &a, NULL, &out);
    TEST_ASSERT_EQUAL_UINT8(1, out.n);
    reporter_tick(1, &a, NULL, &out);
    /* 2, 3, 4 kaçırıldı */
    reporter_tick(5, &a, NULL, &out);
    TEST_ASSERT_EQUAL_UINT8(0, out.n); /* 4 kaçırıldı, 5 takvimde değil */
    reporter_tick(8, &a, NULL, &out);
    TEST_ASSERT_EQUAL_UINT8(1, out.n);
}

/* Tick sayacı başa dönerken faz kaymaz */
static void test_schedule_survives_tick_wraparound(void)
{
    const pd_tick_t t0 = UINT32_MAX - 5; /* başa dönmeden 6 tick önce */
    reporter_set_mode(MODE_RUN, t0);
    aim_t a = aim(0, 0);
    report_out_t out;
    for (pd_tick_t i = 0; i < 20; i++) {
        reporter_tick(t0 + i, &a, NULL, &out);
        TEST_ASSERT_EQUAL_UINT8((i % PD_AIM_PERIOD_TICKS) == 0 ? 1 : 0, out.n);
    }
}

/* RUN'dayken tekrar RUN verilmesi takvimi yeniden başlatmaz */
static void test_run_to_run_keeps_schedule(void)
{
    reporter_set_mode(MODE_RUN, 0);
    aim_t a = aim(0, 0);
    report_out_t out;
    reporter_set_mode(MODE_RUN, 2);
    reporter_tick(2, &a, NULL, &out);
    TEST_ASSERT_EQUAL_UINT8(0, out.n);
    reporter_tick(4, &a, NULL, &out);
    TEST_ASSERT_EQUAL_UINT8(1, out.n);
}

/* Kalibrasyondan dönüş: CALIBRATE'te AIM yok, CAL gider, RUN'a girişte hemen yeni AIM */
static void test_calibration_round_trip(void)
{
    report_out_t out;
    aim_t a = aim(300, -50);
    reporter_set_mode(MODE_RUN, 0);
    reporter_set_mode(MODE_CALIBRATE, 10);
    TEST_ASSERT_EQUAL_INT(0, count_aims(10, 300));
    reporter_cal(true, BIAS, &out);
    TEST_ASSERT_EQUAL_UINT8(1, out.n);

    reporter_set_mode(MODE_RUN, 311); /* 311 - 0 periyodun katı değil: faz yeni girişe göre */
    a = aim(0, 0);
    reporter_tick(311, &a, NULL, &out);
    TEST_ASSERT_EQUAL_UINT8(1, out.n);
    TEST_ASSERT_EQUAL_STRING("AIM,0,0\n", out.line[0]);
}

/* FAULT'tan RUN'a dönüş de takvimi yeniler */
static void test_fault_recovery_restarts_aim(void)
{
    report_out_t out;
    aim_t a = aim(0, 0);
    reporter_set_mode(MODE_RUN, 0);
    reporter_set_mode(MODE_FAULT, 13);
    reporter_tick(16, &a, NULL, &out);
    TEST_ASSERT_EQUAL_UINT8(0, out.n);
    reporter_set_mode(MODE_RUN, 17);
    reporter_tick(17, &a, NULL, &out);
    TEST_ASSERT_EQUAL_UINT8(1, out.n);
}

/* ================== AIM ve EVT sırası ================== */

/* Aynı tick: önce AIM, sonra EVT */
static void test_aim_before_evt_on_same_tick(void)
{
    report_out_t out;
    aim_t a = aim(-1800, -900);
    gesture_result_t e = evt(GESTURE_WEB, 400);
    reporter_set_mode(MODE_RUN, 0);
    reporter_tick(PD_AIM_PERIOD_TICKS * 3, &a, &e, &out);
    TEST_ASSERT_EQUAL_UINT8(2, out.n);
    TEST_ASSERT_EQUAL_STRING("AIM,-1800,-900\n", out.line[0]);
    TEST_ASSERT_EQUAL_INT(0, strncmp("EVT,WEB,", out.line[1], 8));
}

/* Takvim dışındaki tick'te EVT tek başına gider (ek AIM yok: 50 Hz bozulmaz) */
static void test_evt_off_schedule_has_no_extra_aim(void)
{
    report_out_t out;
    aim_t a = aim(5, 5);
    gesture_result_t e = evt(GESTURE_ICE, 400);
    reporter_set_mode(MODE_RUN, 0);
    reporter_tick(PD_AIM_PERIOD_TICKS * 3 + 1, &a, &e, &out);
    TEST_ASSERT_EQUAL_UINT8(1, out.n);
    TEST_ASSERT_EQUAL_INT(0, strncmp("EVT,ICE,", out.line[0], 8));
}

/* aim NULL ise AIM yok, EVT yine gider */
static void test_null_aim_skips_aim_only(void)
{
    report_out_t out;
    gesture_result_t e = evt(GESTURE_FIRE, 1);
    reporter_set_mode(MODE_RUN, 0);
    reporter_tick(0, NULL, &e, &out);
    TEST_ASSERT_EQUAL_UINT8(1, out.n);
    TEST_ASSERT_EQUAL_INT(0, strncmp("EVT,", out.line[0], 4));
}

/* ================== Mod kuralları ================== */

/* AIM ve EVT yalnızca RUN'da */
static void test_aim_and_evt_only_in_run(void)
{
    report_out_t out;
    aim_t a = aim(0, 0);
    gesture_result_t e = evt(GESTURE_WEB, 1);
    for (int m = 0; m < N_MODES; m++) {
        reporter_reset(true);
        reporter_set_mode(ALL_MODES[m], 0);
        reporter_tick(0, &a, &e, &out);
        TEST_ASSERT_EQUAL_UINT8(ALL_MODES[m] == MODE_RUN ? 2 : 0, out.n);
    }
}

/* LOG'da yalnızca BOOT; CFG, CAL, ERR, STAT susar (ikili akış bozulmasın) */
static void test_log_mode_is_silent_except_boot(void)
{
    report_out_t out;
    reporter_reset(true);
    reporter_set_mode(MODE_LOG, 0);
    reporter_boot(PD_FW_VERSION, "POWERON", 0x70, &out);
    TEST_ASSERT_EQUAL_UINT8(1, out.n);
    reporter_cfg(SENS_LOW, &out);
    TEST_ASSERT_EQUAL_UINT8(0, out.n);
    reporter_cal(true, BIAS, &out);
    TEST_ASSERT_EQUAL_UINT8(0, out.n);
    reporter_err(FAULT_I2C, &out);
    TEST_ASSERT_EQUAL_UINT8(0, out.n);
    reporter_stat(1, 2, 3, &out);
    TEST_ASSERT_EQUAL_UINT8(0, out.n);
    reporter_aimmode(true, &out);
    TEST_ASSERT_EQUAL_UINT8(0, out.n);
    TEST_ASSERT_EQUAL_INT(0, count_aims(0, 100));
    TEST_ASSERT_EQUAL_UINT32(0, reporter_dropped()); /* susturma hata değildir */
}

/* LOG dışındaki her modda CFG, CAL, ERR, BOOT gider (ör. SELFTEST'te ERR,WHOAMI) */
static void test_text_lines_allowed_outside_log(void)
{
    report_out_t out;
    for (int m = 0; m < N_MODES; m++) {
        if (ALL_MODES[m] == MODE_LOG) {
            continue;
        }
        reporter_reset(true);
        reporter_set_mode(ALL_MODES[m], 0);
        reporter_boot(PD_FW_VERSION, "SW", -1, &out);
        TEST_ASSERT_EQUAL_UINT8(1, out.n);
        reporter_cfg(SENS_MED, &out);
        TEST_ASSERT_EQUAL_UINT8(1, out.n);
        reporter_cal(false, BIAS, &out);
        TEST_ASSERT_EQUAL_UINT8(1, out.n);
        reporter_err(FAULT_WHO_AM_I, &out);
        TEST_ASSERT_EQUAL_UINT8(1, out.n);
        reporter_stat(1, 2, 3, &out);
        TEST_ASSERT_EQUAL_UINT8(1, out.n);
        reporter_aimmode(true, &out);
        TEST_ASSERT_EQUAL_UINT8(1, out.n);
        TEST_ASSERT_EQUAL_STRING("AIMMODE,FREE\n", out.line[0]);
        reporter_aimmode(false, &out);
        TEST_ASSERT_EQUAL_UINT8(1, out.n);
        TEST_ASSERT_EQUAL_STRING("AIMMODE,HOLD\n", out.line[0]);
    }
}

/* STAT yalnızca debug derlemesinde (stat_enabled) */
static void test_stat_only_when_enabled(void)
{
    report_out_t out;
    reporter_reset(false);
    reporter_set_mode(MODE_RUN, 0);
    reporter_stat(612, 0, 0, &out);
    TEST_ASSERT_EQUAL_UINT8(0, out.n);
    reporter_reset(true);
    reporter_set_mode(MODE_RUN, 0);
    reporter_stat(612, 0, 0, &out);
    TEST_ASSERT_EQUAL_UINT8(1, out.n);
}

/* Açılışta mod BOOT: RUN'a geçilmeden AIM/EVT yok */
static void test_reset_starts_in_boot(void)
{
    TEST_ASSERT_EQUAL(MODE_BOOT, reporter_mode());
    report_out_t out;
    aim_t a = aim(0, 0);
    reporter_tick(0, &a, NULL, &out);
    TEST_ASSERT_EQUAL_UINT8(0, out.n);
}

/* ================== Biçimlendirilemeyen satırlar ================== */

/* Aralık dışı AIM (aim_tracker'ın işini yapmadığı durum) atılır ve sayılır; EVT yine gider */
static void test_out_of_range_aim_is_dropped_and_counted(void)
{
    report_out_t out;
    aim_t a = aim(1800, 0); /* yaw üst sınırı 1799 */
    gesture_result_t e = evt(GESTURE_WEB, 1);
    reporter_set_mode(MODE_RUN, 0);
    reporter_tick(0, &a, &e, &out);
    TEST_ASSERT_EQUAL_UINT8(1, out.n);
    TEST_ASSERT_EQUAL_INT(0, strncmp("EVT,", out.line[0], 4));
    TEST_ASSERT_EQUAL_UINT32(1, reporter_dropped());

    a = aim(0, 901); /* pitch üst sınırı 900 */
    reporter_tick(PD_AIM_PERIOD_TICKS, &a, NULL, &out);
    TEST_ASSERT_EQUAL_UINT8(0, out.n);
    TEST_ASSERT_EQUAL_UINT32(2, reporter_dropped());
}

/* Geçersiz enum değerleri satır üretmez, sayılır */
static void test_invalid_values_are_dropped(void)
{
    report_out_t out;
    reporter_set_mode(MODE_RUN, 0);
    reporter_cfg((sensitivity_t)7, &out);
    TEST_ASSERT_EQUAL_UINT8(0, out.n);
    reporter_err(FAULT_NONE, &out);
    TEST_ASSERT_EQUAL_UINT8(0, out.n);
    gesture_result_t e = evt((gesture_t)9, 1);
    reporter_tick(1, NULL, &e, &out);
    TEST_ASSERT_EQUAL_UINT8(0, out.n);
    reporter_cal(true, NULL, &out);
    TEST_ASSERT_EQUAL_UINT8(0, out.n);
    TEST_ASSERT_EQUAL_UINT32(4, reporter_dropped());
}

/* Satırlar 64 byte sınırını aşmaz; en uzun gerçekçi satırlar sığar */
static void test_longest_lines_fit(void)
{
    report_out_t out;
    reporter_reset(true);
    reporter_set_mode(MODE_RUN, 0);
    reporter_stat(UINT32_MAX, UINT32_MAX, UINT32_MAX, &out);
    TEST_ASSERT_EQUAL_UINT8(1, out.n);
    TEST_ASSERT_LESS_OR_EQUAL_UINT8(PD_LINE_MAX, out.len[0]);

    gesture_result_t e = evt(GESTURE_FIRE, UINT32_MAX);
    e.peak_mg = INT32_MIN;
    e.margin_pct = INT16_MIN;
    aim_t a = aim(-1800, -900);
    reporter_tick(0, &a, &e, &out);
    TEST_ASSERT_EQUAL_UINT8(2, out.n);
    for (int k = 0; k < out.n; k++) {
        TEST_ASSERT_LESS_OR_EQUAL_UINT8(PD_LINE_MAX, out.len[k]);
        TEST_ASSERT_EQUAL_UINT8(strlen(out.line[k]), out.len[k]);
        TEST_ASSERT_EQUAL_CHAR('\n', out.line[k][out.len[k] - 1]);
    }
}

/* reset sayaçları ve modu temizler */
static void test_reset_clears_state(void)
{
    report_out_t out;
    reporter_set_mode(MODE_RUN, 0);
    reporter_err(FAULT_NONE, &out);
    TEST_ASSERT_EQUAL_UINT32(1, reporter_dropped());
    reporter_reset(false);
    TEST_ASSERT_EQUAL_UINT32(0, reporter_dropped());
    TEST_ASSERT_EQUAL(MODE_BOOT, reporter_mode());
}

int main(void)
{
    UNITY_BEGIN();
    RUN_TEST(test_each_line_type_text);
    RUN_TEST(test_evt_for_each_gesture);
    RUN_TEST(test_rejected_result_sends_nothing);
    RUN_TEST(test_aim_immediately_on_run_entry_then_every_period);
    RUN_TEST(test_aim_rate_is_50hz);
    RUN_TEST(test_missed_tick_does_not_shift_schedule);
    RUN_TEST(test_schedule_survives_tick_wraparound);
    RUN_TEST(test_run_to_run_keeps_schedule);
    RUN_TEST(test_calibration_round_trip);
    RUN_TEST(test_fault_recovery_restarts_aim);
    RUN_TEST(test_aim_before_evt_on_same_tick);
    RUN_TEST(test_evt_off_schedule_has_no_extra_aim);
    RUN_TEST(test_null_aim_skips_aim_only);
    RUN_TEST(test_aim_and_evt_only_in_run);
    RUN_TEST(test_log_mode_is_silent_except_boot);
    RUN_TEST(test_text_lines_allowed_outside_log);
    RUN_TEST(test_stat_only_when_enabled);
    RUN_TEST(test_reset_starts_in_boot);
    RUN_TEST(test_out_of_range_aim_is_dropped_and_counted);
    RUN_TEST(test_invalid_values_are_dropped);
    RUN_TEST(test_longest_lines_fit);
    RUN_TEST(test_reset_clears_state);
    return UNITY_END();
}

/*
 * test_fault_monitor.c - hata zinciri kararları (yol haritası 6.7)
 */
#include <stdint.h>

#include "app_config.h"
#include "fault_monitor.h"
#include "unity.h"

void setUp(void) { fault_monitor_reset(); }
void tearDown(void) {}

static imu_raw_t sample(int16_t v)
{
    imu_raw_t r = {.accel = {v, (int16_t)(v + 1), 4096}, .gyro = {(int16_t)(v + 2), 3, 4}, .temp = 0};
    return r;
}

/* Başarılı okuma; her çağrıda farklı örnek (takılı sayılmasın) */
static fm_output_t ok_read(pd_tick_t now)
{
    static int16_t k = 0;
    imu_raw_t r = sample(k++);
    fm_input_t in = {.read_attempted = true, .read_ok = true, .raw = &r, .mode_is_run = true};
    fm_output_t out;
    fault_monitor_update(&in, now, &out);
    return out;
}

static fm_output_t bad_read(pd_tick_t now)
{
    fm_input_t in = {.read_attempted = true, .read_ok = false, .raw = NULL, .mode_is_run = true};
    fm_output_t out;
    fault_monitor_update(&in, now, &out);
    return out;
}

static fm_output_t no_read(pd_tick_t now)
{
    fm_input_t in = {.read_attempted = false, .mode_is_run = true};
    fm_output_t out;
    fault_monitor_update(&in, now, &out);
    return out;
}

/* Art arda hatalarla FAULT_I2C'ye girer; giriş tick'ini döndürür */
static pd_tick_t drive_into_i2c_fault(pd_tick_t t)
{
    for (int i = 0; i < PD_I2C_ERRORS_TO_RECOVER + PD_I2C_RETRIES; i++) {
        bad_read(t++);
    }
    TEST_ASSERT_TRUE(fault_monitor_active());
    return t - 1;
}

/* ================== NORMAL ================== */

static void test_good_reads_no_action(void)
{
    for (pd_tick_t t = 0; t < 1000; t++) {
        TEST_ASSERT_EQUAL_HEX8(FM_ACT_NONE, ok_read(t).actions);
    }
    TEST_ASSERT_FALSE(fault_monitor_active());
    TEST_ASSERT_EQUAL(FAULT_NONE, fault_monitor_fault());
}

/* PD_I2C_ERRORS_TO_RECOVER - 1 hata işlem yapmaz; bir sonraki veri yolu kurtarması ister */
static void test_bus_recover_after_n_errors(void)
{
    pd_tick_t t = 0;
    for (int i = 0; i < PD_I2C_ERRORS_TO_RECOVER - 1; i++) {
        TEST_ASSERT_EQUAL_HEX8(FM_ACT_NONE, bad_read(t++).actions);
    }
    fm_output_t o = bad_read(t++);
    TEST_ASSERT_EQUAL_HEX8(FM_ACT_BUS_RECOVER, o.actions);
    TEST_ASSERT_FALSE(fault_monitor_active());
}

/* Arada başarılı okuma sayaçları sıfırlar: seyrek hatalar FAULT'a götürmez */
static void test_sporadic_errors_reset_by_good_read(void)
{
    pd_tick_t t = 0;
    for (int k = 0; k < 100; k++) {
        for (int i = 0; i < PD_I2C_ERRORS_TO_RECOVER - 1; i++) {
            TEST_ASSERT_EQUAL_HEX8(FM_ACT_NONE, bad_read(t++).actions);
        }
        ok_read(t++);
    }
    TEST_ASSERT_FALSE(fault_monitor_active());
}

/* Kurtarmadan sonra PD_I2C_RETRIES hata -> FAULT_I2C, bir kez REPORT + kurtarma + yeniden kurulum */
static void test_i2c_fault_after_recover_and_retries(void)
{
    pd_tick_t t = 0;
    for (int i = 0; i < PD_I2C_ERRORS_TO_RECOVER; i++) {
        bad_read(t++);
    }
    for (int i = 0; i < PD_I2C_RETRIES - 1; i++) {
        TEST_ASSERT_EQUAL_HEX8(FM_ACT_NONE, bad_read(t++).actions);
        TEST_ASSERT_FALSE(fault_monitor_active());
    }
    fm_output_t o = bad_read(t++);
    TEST_ASSERT_EQUAL_HEX8(FM_ACT_REPORT | FM_ACT_BUS_RECOVER | FM_ACT_SENSOR_REINIT, o.actions);
    TEST_ASSERT_EQUAL(FAULT_I2C, o.fault);
    TEST_ASSERT_TRUE(fault_monitor_active());
    TEST_ASSERT_EQUAL(FAULT_I2C, fault_monitor_fault());
}

/* Öneri: hata LED'i hatadan sonra 1 s içinde -> FAULT girişi çok daha erken (birkaç tick) */
static void test_fault_detected_well_within_1s(void)
{
    pd_tick_t t = 0;
    int ticks = 0;
    while (!fault_monitor_active() && ticks < 1000) {
        bad_read(t++);
        ticks++;
    }
    TEST_ASSERT_LESS_OR_EQUAL_INT(PD_MS_TO_TICKS(1000), ticks);
    TEST_ASSERT_EQUAL_INT(PD_I2C_ERRORS_TO_RECOVER + PD_I2C_RETRIES, ticks);
}

/* ================== Takılı sensör ================== */

static void test_stuck_sensor_boundary(void)
{
    imu_raw_t r = sample(100);
    fm_input_t in = {.read_attempted = true, .read_ok = true, .raw = &r, .mode_is_run = true};
    fm_output_t out;
    for (int i = 0; i < PD_STUCK_SAMPLES - 1; i++) {
        fault_monitor_update(&in, (pd_tick_t)i, &out);
        TEST_ASSERT_EQUAL_HEX8(FM_ACT_NONE, out.actions);
    }
    fault_monitor_update(&in, (pd_tick_t)PD_STUCK_SAMPLES, &out);
    TEST_ASSERT_TRUE(out.actions & FM_ACT_REPORT);
    TEST_ASSERT_EQUAL(FAULT_SENSOR_STUCK, out.fault);
    TEST_ASSERT_TRUE(out.actions & FM_ACT_SENSOR_REINIT);
}

/* Tek bir farklı örnek ya da okuma hatası diziyi bozar */
static void test_stuck_run_broken_by_change_or_error(void)
{
    imu_raw_t a = sample(7), b = sample(8);
    fm_input_t in = {.read_attempted = true, .read_ok = true, .raw = &a, .mode_is_run = true};
    fm_output_t out;
    pd_tick_t t = 0;
    for (int i = 0; i < PD_STUCK_SAMPLES - 1; i++) {
        fault_monitor_update(&in, t++, &out);
    }
    in.raw = &b;
    fault_monitor_update(&in, t++, &out);
    in.raw = &a;
    for (int i = 0; i < PD_STUCK_SAMPLES - 1; i++) {
        fault_monitor_update(&in, t++, &out);
        TEST_ASSERT_FALSE(fault_monitor_active());
    }
    bad_read(t++);
    for (int i = 0; i < PD_STUCK_SAMPLES - 1; i++) {
        fault_monitor_update(&in, t++, &out);
        TEST_ASSERT_FALSE(fault_monitor_active());
    }
}

/* Tek eksenin değişmesi bile "takılı değil" demektir */
static void test_any_axis_change_breaks_stuck(void)
{
    imu_raw_t a = sample(3);
    fm_input_t in = {.read_attempted = true, .read_ok = true, .raw = &a, .mode_is_run = true};
    fm_output_t out;
    for (int i = 0; i < 10 * PD_STUCK_SAMPLES; i++) {
        a.gyro[2] = (int16_t)(i & 1); /* yalnızca gz titriyor */
        fault_monitor_update(&in, (pd_tick_t)i, &out);
    }
    TEST_ASSERT_FALSE(fault_monitor_active());
}

/* ================== FAULT ve toparlanma ================== */

/* FAULT'ta her PD_FAULT_RETRY_TICKS'te kurtarma + yeniden kurulum; arada yok; REPORT tekrarlanmaz */
static void test_fault_retry_period(void)
{
    pd_tick_t t = drive_into_i2c_fault(0) + 1;
    int tries = 0;
    for (int i = 1; i <= 3 * PD_FAULT_RETRY_TICKS; i++, t++) {
        fault_monitor_reinit_result(false);
        fm_output_t o = no_read(t);
        TEST_ASSERT_FALSE(o.actions & FM_ACT_REPORT);
        if (o.actions & FM_ACT_SENSOR_REINIT) {
            TEST_ASSERT_TRUE(o.actions & FM_ACT_BUS_RECOVER);
            TEST_ASSERT_EQUAL_INT(0, i % PD_FAULT_RETRY_TICKS);
            tries++;
        }
    }
    TEST_ASSERT_EQUAL_INT(3, tries);
    TEST_ASSERT_TRUE(fault_monitor_active());
}

/* Kurulum başarılı + ardından başarılı okuma -> CLEARED; kurulumsuz başarılı okuma yetmez */
static void test_recovery_needs_reinit_then_good_read(void)
{
    pd_tick_t t = drive_into_i2c_fault(0) + 1;
    /* Kurulum sonucu bildirilmeden gelen başarılı okuma FAULT'u bitirmez */
    TEST_ASSERT_FALSE(ok_read(t++).actions & FM_ACT_CLEARED);
    TEST_ASSERT_TRUE(fault_monitor_active());

    fault_monitor_reinit_result(true);
    TEST_ASSERT_FALSE(no_read(t++).actions & FM_ACT_CLEARED); /* okuma yok */
    TEST_ASSERT_FALSE(bad_read(t++).actions & FM_ACT_CLEARED); /* okuma hatalı */
    fm_output_t o = ok_read(t++);
    TEST_ASSERT_TRUE(o.actions & FM_ACT_CLEARED);
    TEST_ASSERT_FALSE(fault_monitor_active());
    TEST_ASSERT_EQUAL(FAULT_NONE, fault_monitor_fault());
    TEST_ASSERT_EQUAL_UINT32(1, fault_monitor_recoveries());
}

/* Öneri: kablo takılınca 1 s içinde toparlanma -> en kötü durumda bir deneme aralığı + 1 tick */
static void test_recovery_time_after_reconnect_under_1s(void)
{
    pd_tick_t t = drive_into_i2c_fault(0) + 1;
    /* Kablo çekik: birkaç deneme başarısız */
    for (int i = 0; i < 4 * PD_FAULT_RETRY_TICKS; i++, t++) {
        fm_output_t o = no_read(t);
        if (o.actions & FM_ACT_SENSOR_REINIT) {
            fault_monitor_reinit_result(false);
        }
    }
    /* Kablo şimdi takıldı: ilk başarılı kurulumdan sonraki okumada çıkış */
    const pd_tick_t plugged = t;
    bool sensor_up = false;
    while (fault_monitor_active() && (pd_tick_t)(t - plugged) < 1000) {
        fm_output_t o = sensor_up ? ok_read(t) : no_read(t);
        if (o.actions & FM_ACT_SENSOR_REINIT) {
            fault_monitor_reinit_result(true);
            sensor_up = true;
        }
        t++;
    }
    TEST_ASSERT_FALSE(fault_monitor_active());
    TEST_ASSERT_LESS_OR_EQUAL_UINT32(PD_FAULT_RETRY_TICKS + 1, (uint32_t)(t - plugged));
    TEST_ASSERT_LESS_THAN_UINT32(PD_MS_TO_TICKS(1000), (uint32_t)(t - plugged));
}

/* Toparlandıktan sonra sayaçlar temiz: yeni bir hata serisi yine kurtarma -> FAULT sırasıyla */
static void test_after_recovery_chain_starts_fresh(void)
{
    pd_tick_t t = drive_into_i2c_fault(0) + 1;
    fault_monitor_reinit_result(true);
    ok_read(t++);
    TEST_ASSERT_FALSE(fault_monitor_active());
    for (int i = 0; i < PD_I2C_ERRORS_TO_RECOVER - 1; i++) {
        TEST_ASSERT_EQUAL_HEX8(FM_ACT_NONE, bad_read(t++).actions);
    }
    TEST_ASSERT_EQUAL_HEX8(FM_ACT_BUS_RECOVER, bad_read(t++).actions);
}

/* ================== Watchdog reset'i ================== */

/* RUN'dan girilen FAULT PD_FAULT_RESET_TICKS sürerse tam bir kez WDT_RESET */
static void test_wdt_reset_once_after_timeout(void)
{
    const pd_tick_t start = drive_into_i2c_fault(100);
    int resets = 0;
    pd_tick_t first = 0;
    for (pd_tick_t t = start + 1; t < start + 3 * PD_FAULT_RESET_TICKS; t++) {
        fm_output_t o = no_read(t);
        if (o.actions & FM_ACT_SENSOR_REINIT) {
            fault_monitor_reinit_result(false);
        }
        if (o.actions & FM_ACT_WDT_RESET) {
            if (resets == 0) {
                first = t;
            }
            resets++;
        }
    }
    TEST_ASSERT_EQUAL_INT(1, resets);
    TEST_ASSERT_EQUAL_UINT32(PD_FAULT_RESET_TICKS, (uint32_t)(first - start));
}

/* Toparlanırsa reset istenmez */
static void test_no_wdt_reset_if_recovered_in_time(void)
{
    pd_tick_t t = drive_into_i2c_fault(0) + 1;
    fault_monitor_reinit_result(true);
    ok_read(t++);
    for (int i = 0; i < 2 * PD_FAULT_RESET_TICKS; i++) {
        TEST_ASSERT_FALSE(ok_read(t++).actions & FM_ACT_WDT_RESET);
    }
}

/* LOG modunda (mode_is_run false) girilen FAULT reset istemez */
static void test_no_wdt_reset_when_not_run(void)
{
    pd_tick_t t = 0;
    fm_input_t in = {.read_attempted = true, .read_ok = false, .mode_is_run = false};
    fm_output_t o;
    for (int i = 0; i < PD_I2C_ERRORS_TO_RECOVER + PD_I2C_RETRIES; i++) {
        fault_monitor_update(&in, t++, &o);
    }
    TEST_ASSERT_TRUE(fault_monitor_active());
    for (int i = 0; i < 2 * PD_FAULT_RESET_TICKS; i++) {
        fault_monitor_update(&in, t++, &o);
        TEST_ASSERT_FALSE(o.actions & FM_ACT_WDT_RESET);
    }
}

/* Açılış hatası (force): rapor üretmez, ilk tick'te deneme yapar, asla reset istemez */
static void test_force_boot_fault(void)
{
    fault_monitor_force(FAULT_WHO_AM_I, 500);
    TEST_ASSERT_TRUE(fault_monitor_active());
    TEST_ASSERT_EQUAL(FAULT_WHO_AM_I, fault_monitor_fault());
    fm_output_t o = no_read(500);
    TEST_ASSERT_FALSE(o.actions & FM_ACT_REPORT);
    TEST_ASSERT_TRUE(o.actions & FM_ACT_SENSOR_REINIT);
    for (pd_tick_t t = 501; t < 501 + 3 * PD_FAULT_RESET_TICKS; t++) {
        fm_output_t x = no_read(t);
        if (x.actions & FM_ACT_SENSOR_REINIT) {
            fault_monitor_reinit_result(false);
        }
        TEST_ASSERT_FALSE(x.actions & FM_ACT_WDT_RESET);
    }
    /* Sensör sonradan gelirse toparlanır */
    fault_monitor_reinit_result(true);
    TEST_ASSERT_TRUE(ok_read(10000).actions & FM_ACT_CLEARED);
}

/* ================== Döngü aşımı ================== */

/* Tick kaçarsa FAULT'a geçmeden uyarı; en sık PD_FAULT_REPORT_MIN_TICKS'te bir */
static void test_overrun_report_rate_limited(void)
{
    fm_input_t in = {.tick_missed = true};
    fm_output_t o;
    fault_monitor_update(&in, 10, &o);
    TEST_ASSERT_EQUAL_HEX8(FM_ACT_REPORT, o.actions);
    TEST_ASSERT_EQUAL(FAULT_LOOP_OVERRUN, o.fault);
    TEST_ASSERT_FALSE(fault_monitor_active());

    fault_monitor_update(&in, 10 + PD_FAULT_REPORT_MIN_TICKS - 1, &o);
    TEST_ASSERT_EQUAL_HEX8(FM_ACT_NONE, o.actions);
    fault_monitor_update(&in, 10 + PD_FAULT_REPORT_MIN_TICKS, &o);
    TEST_ASSERT_EQUAL_HEX8(FM_ACT_REPORT, o.actions);
}

/* Tick kaçan döngü okuma sayılmaz: hata serisini ne artırır ne sıfırlar */
static void test_missed_tick_does_not_count_as_read(void)
{
    pd_tick_t t = 1000;
    for (int i = 0; i < PD_I2C_ERRORS_TO_RECOVER - 1; i++) {
        bad_read(t++);
    }
    fm_input_t miss = {.tick_missed = true, .mode_is_run = true};
    fm_output_t o;
    fault_monitor_update(&miss, t++, &o);
    TEST_ASSERT_EQUAL_HEX8(FM_ACT_BUS_RECOVER, bad_read(t++).actions);
}

/* ================== Genel ================== */

static void test_wraparound_retry_and_reset(void)
{
    const pd_tick_t start = drive_into_i2c_fault(UINT32_MAX - 20);
    int tries = 0, resets = 0;
    for (pd_tick_t t = start + 1; t != start + 1 + PD_FAULT_RESET_TICKS + 5; t++) {
        fm_output_t o = no_read(t);
        if (o.actions & FM_ACT_SENSOR_REINIT) {
            tries++;
            fault_monitor_reinit_result(false);
        }
        if (o.actions & FM_ACT_WDT_RESET) {
            resets++;
        }
    }
    TEST_ASSERT_EQUAL_INT(PD_FAULT_RESET_TICKS / PD_FAULT_RETRY_TICKS + 0, tries);
    TEST_ASSERT_EQUAL_INT(1, resets);
}

static void test_null_input_and_reset(void)
{
    fm_output_t o = {.actions = 0xFF, .fault = FAULT_NVS};
    fault_monitor_update(NULL, 0, &o);
    TEST_ASSERT_EQUAL_HEX8(FM_ACT_NONE, o.actions);
    TEST_ASSERT_EQUAL(FAULT_NONE, o.fault);

    drive_into_i2c_fault(0);
    fault_monitor_reset();
    TEST_ASSERT_FALSE(fault_monitor_active());
    TEST_ASSERT_EQUAL_UINT32(0, fault_monitor_recoveries());
}

int main(void)
{
    UNITY_BEGIN();
    RUN_TEST(test_good_reads_no_action);
    RUN_TEST(test_bus_recover_after_n_errors);
    RUN_TEST(test_sporadic_errors_reset_by_good_read);
    RUN_TEST(test_i2c_fault_after_recover_and_retries);
    RUN_TEST(test_fault_detected_well_within_1s);
    RUN_TEST(test_stuck_sensor_boundary);
    RUN_TEST(test_stuck_run_broken_by_change_or_error);
    RUN_TEST(test_any_axis_change_breaks_stuck);
    RUN_TEST(test_fault_retry_period);
    RUN_TEST(test_recovery_needs_reinit_then_good_read);
    RUN_TEST(test_recovery_time_after_reconnect_under_1s);
    RUN_TEST(test_after_recovery_chain_starts_fresh);
    RUN_TEST(test_wdt_reset_once_after_timeout);
    RUN_TEST(test_no_wdt_reset_if_recovered_in_time);
    RUN_TEST(test_no_wdt_reset_when_not_run);
    RUN_TEST(test_force_boot_fault);
    RUN_TEST(test_overrun_report_rate_limited);
    RUN_TEST(test_missed_tick_does_not_count_as_read);
    RUN_TEST(test_wraparound_retry_and_reset);
    RUN_TEST(test_null_input_and_reset);
    return UNITY_END();
}

/*
 * test_app_mode.c - app_mode geçiş kuralları ve geçersiz/beklenmeyen girdi testleri
 */
#include <stddef.h>

#include "app_config.h"
#include "app_mode.h"
#include "unity.h"

void setUp(void) {}
void tearDown(void) {}

static app_mode_input_t empty_input(void)
{
    app_mode_input_t in = {0};
    return in;
}

/* BOOT -> SELFTEST */
static void test_boot_to_selftest(void)
{
    app_mode_input_t in = empty_input();
    TEST_ASSERT_EQUAL_INT(MODE_BOOT, app_mode_next(MODE_BOOT, &in));

    in.boot_done = true;
    TEST_ASSERT_EQUAL_INT(MODE_SELFTEST, app_mode_next(MODE_BOOT, &in));
}

/* BOOT'ta ilgisiz girdiler modu değiştirmez */
static void test_boot_ignores_unrelated_inputs(void)
{
    app_mode_input_t in = empty_input();
    in.who_am_i_checked = true;
    in.who_am_i_ok = true;
    in.cal_done = true;
    in.cal_ok = true;
    in.btn = BTN_LONG;
    in.i2c_err_streak = PD_I2C_RETRIES;
    in.sensor_ok = true;
    TEST_ASSERT_EQUAL_INT(MODE_BOOT, app_mode_next(MODE_BOOT, &in));
}

/* SELFTEST -> CALIBRATE (WHO_AM_I doğru) */
static void test_selftest_ok_to_calibrate(void)
{
    app_mode_input_t in = empty_input();
    TEST_ASSERT_EQUAL_INT(MODE_SELFTEST, app_mode_next(MODE_SELFTEST, &in));

    in.who_am_i_checked = true;
    in.who_am_i_ok = true;
    TEST_ASSERT_EQUAL_INT(MODE_CALIBRATE, app_mode_next(MODE_SELFTEST, &in));
}

/* SELFTEST -> FAULT (WHO_AM_I yanlış) */
static void test_selftest_fail_to_fault(void)
{
    app_mode_input_t in = empty_input();
    in.who_am_i_checked = true;
    in.who_am_i_ok = false;
    TEST_ASSERT_EQUAL_INT(MODE_FAULT, app_mode_next(MODE_SELFTEST, &in));
}

/* SELFTEST'te kontrol bitmeden ilgisiz girdiler modu değiştirmez */
static void test_selftest_ignores_unrelated_before_check(void)
{
    app_mode_input_t in = empty_input();
    in.boot_done = true;
    in.cal_done = true;
    in.btn = BTN_HELD_AT_BOOT;
    in.i2c_err_streak = PD_I2C_RETRIES;
    in.sensor_ok = true;
    TEST_ASSERT_EQUAL_INT(MODE_SELFTEST, app_mode_next(MODE_SELFTEST, &in));
}

/* CALIBRATE -> RUN (OK ve FAIL her ikisi de RUN'a geçer) */
static void test_calibrate_ok_and_fail_to_run(void)
{
    app_mode_input_t in = empty_input();
    TEST_ASSERT_EQUAL_INT(MODE_CALIBRATE, app_mode_next(MODE_CALIBRATE, &in));

    in.cal_done = true;
    in.cal_ok = true;
    TEST_ASSERT_EQUAL_INT(MODE_RUN, app_mode_next(MODE_CALIBRATE, &in));

    in.cal_done = true;
    in.cal_ok = false;
    TEST_ASSERT_EQUAL_INT(MODE_RUN, app_mode_next(MODE_CALIBRATE, &in));
}

/* CALIBRATE'te buton olayları ve ilgisiz girdiler modu değiştirmez */
static void test_calibrate_ignores_button_and_unrelated(void)
{
    app_mode_input_t in = empty_input();
    in.btn = BTN_SHORT;
    TEST_ASSERT_EQUAL_INT(MODE_CALIBRATE, app_mode_next(MODE_CALIBRATE, &in));

    in.btn = BTN_LONG;
    TEST_ASSERT_EQUAL_INT(MODE_CALIBRATE, app_mode_next(MODE_CALIBRATE, &in));

    in.btn = BTN_HELD_AT_BOOT;
    TEST_ASSERT_EQUAL_INT(MODE_CALIBRATE, app_mode_next(MODE_CALIBRATE, &in));

    in.i2c_err_streak = PD_I2C_RETRIES - 1;
    TEST_ASSERT_EQUAL_INT(MODE_CALIBRATE, app_mode_next(MODE_CALIBRATE, &in));
}

/* CALIBRATE sırasında art arda PD_I2C_RETRIES sensör hatası -> FAULT */
static void test_calibrate_i2c_fault(void)
{
    app_mode_input_t in = empty_input();
    in.i2c_err_streak = PD_I2C_RETRIES;
    TEST_ASSERT_EQUAL_INT(MODE_FAULT, app_mode_next(MODE_CALIBRATE, &in));
}

/* RUN: SHORT ve HELD_AT_BOOT (LOG 2.6'da) mod değiştirmez; LONG -> CALIBRATE */
static void test_run_button_transitions(void)
{
    app_mode_input_t in = empty_input();
    TEST_ASSERT_EQUAL_INT(MODE_RUN, app_mode_next(MODE_RUN, &in));

    in.btn = BTN_SHORT;
    TEST_ASSERT_EQUAL_INT(MODE_RUN, app_mode_next(MODE_RUN, &in));

    /* LOG modu 2.6'da: HELD_AT_BOOT RUN'da kalır */
    in.btn = BTN_HELD_AT_BOOT;
    TEST_ASSERT_EQUAL_INT(MODE_RUN, app_mode_next(MODE_RUN, &in));

    in.btn = BTN_LONG;
    TEST_ASSERT_EQUAL_INT(MODE_CALIBRATE, app_mode_next(MODE_RUN, &in));
}

/* RUN -> FAULT: PD_I2C_RETRIES üst üste hata; altı RUN'da kalır; hata LONG'dan öncelikli */
static void test_run_sensor_fault(void)
{
    app_mode_input_t in = empty_input();
    in.i2c_err_streak = PD_I2C_RETRIES - 1;
    TEST_ASSERT_EQUAL_INT(MODE_RUN, app_mode_next(MODE_RUN, &in));

    in.i2c_err_streak = PD_I2C_RETRIES;
    TEST_ASSERT_EQUAL_INT(MODE_FAULT, app_mode_next(MODE_RUN, &in));

    in.i2c_err_streak = PD_I2C_RETRIES + 5;
    in.btn = BTN_LONG;
    TEST_ASSERT_EQUAL_INT(MODE_FAULT, app_mode_next(MODE_RUN, &in));
}

/* FAULT -> RUN: sensör tekrar başarılı okuyunca; diğer girdiler modu değiştirmez */
static void test_fault_recovery_and_stay(void)
{
    app_mode_input_t in = empty_input();
    in.btn = BTN_LONG;
    in.cal_done = true;
    in.cal_ok = true;
    in.boot_done = true;
    TEST_ASSERT_EQUAL_INT(MODE_FAULT, app_mode_next(MODE_FAULT, &in));

    in.sensor_ok = true;
    TEST_ASSERT_EQUAL_INT(MODE_RUN, app_mode_next(MODE_FAULT, &in));
}

/* Tam açılış zinciri: BOOT -> SELFTEST -> CALIBRATE -> RUN -> CALIBRATE -> RUN */
static void test_full_normal_lifecycle(void)
{
    sys_mode_t m = MODE_BOOT;
    app_mode_input_t in = empty_input();

    in.boot_done = true;
    m = app_mode_next(m, &in);
    TEST_ASSERT_EQUAL_INT(MODE_SELFTEST, m);

    in = empty_input();
    in.who_am_i_checked = true;
    in.who_am_i_ok = true;
    m = app_mode_next(m, &in);
    TEST_ASSERT_EQUAL_INT(MODE_CALIBRATE, m);

    in = empty_input();
    in.cal_done = true;
    in.cal_ok = true;
    m = app_mode_next(m, &in);
    TEST_ASSERT_EQUAL_INT(MODE_RUN, m);

    in = empty_input();
    in.btn = BTN_LONG;
    m = app_mode_next(m, &in);
    TEST_ASSERT_EQUAL_INT(MODE_CALIBRATE, m);

    in = empty_input();
    in.cal_done = true;
    in.cal_ok = false;
    m = app_mode_next(m, &in);
    TEST_ASSERT_EQUAL_INT(MODE_RUN, m);
}

/* NULL girdi, MODE_LOG ve geçersiz enum değerinde mod değişmez */
static void test_invalid_inputs_keep_mode(void)
{
    TEST_ASSERT_EQUAL_INT(MODE_RUN, app_mode_next(MODE_RUN, NULL));
    TEST_ASSERT_EQUAL_INT(MODE_BOOT, app_mode_next(MODE_BOOT, NULL));

    app_mode_input_t in = empty_input();
    in.boot_done = true;
    in.who_am_i_checked = true;
    in.who_am_i_ok = true;
    in.cal_done = true;
    in.sensor_ok = true;
    in.btn = BTN_LONG;

    TEST_ASSERT_EQUAL_INT(MODE_LOG, app_mode_next(MODE_LOG, &in));

    sys_mode_t invalid = (sys_mode_t)99;
    TEST_ASSERT_EQUAL_INT((int)invalid, (int)app_mode_next(invalid, &in));

    /* Geçersiz button_event_t değeri RUN'ı bozmaz */
    in = empty_input();
    in.btn = (button_event_t)99;
    TEST_ASSERT_EQUAL_INT(MODE_RUN, app_mode_next(MODE_RUN, &in));
}

/* CALIBRATE -> LOG: log_enabled && log_requested (veya aynı tick'te BTN_HELD_AT_BOOT), OK ve FAIL */
static void test_calibrate_to_log_when_requested_and_enabled(void)
{
    app_mode_input_t in = empty_input();
    in.log_enabled = true;
    in.log_requested = true;
    /* Kalibrasyon bitmeden MODE_LOG'a geçmez */
    TEST_ASSERT_EQUAL_INT(MODE_CALIBRATE, app_mode_next(MODE_CALIBRATE, &in));

    in.cal_done = true;
    in.cal_ok = true;
    TEST_ASSERT_EQUAL_INT(MODE_LOG, app_mode_next(MODE_CALIBRATE, &in));

    /* Kalibrasyon FAIL olsa da LOG istendiyse MODE_LOG'a geçer */
    in.cal_ok = false;
    TEST_ASSERT_EQUAL_INT(MODE_LOG, app_mode_next(MODE_CALIBRATE, &in));

    /* Aynı tick'te BTN_HELD_AT_BOOT + cal_done -> MODE_LOG */
    in = empty_input();
    in.log_enabled = true;
    in.btn = BTN_HELD_AT_BOOT;
    in.cal_done = true;
    in.cal_ok = true;
    TEST_ASSERT_EQUAL_INT(MODE_LOG, app_mode_next(MODE_CALIBRATE, &in));
}

/* CONFIG_PD_LOG_MODE_ENABLE kapalıysa (log_enabled = false) LOG isteği yok sayılır -> RUN */
static void test_calibrate_log_disabled_falls_back_to_run(void)
{
    app_mode_input_t in = empty_input();
    in.log_enabled = false;
    in.log_requested = true;
    in.btn = BTN_HELD_AT_BOOT;
    in.cal_done = true;
    in.cal_ok = true;
    TEST_ASSERT_EQUAL_INT(MODE_RUN, app_mode_next(MODE_CALIBRATE, &in));
}

/* LOG'dan çıkış yok (yalnızca reset); sensör hatası FAULT'a geçirmez */
static void test_log_sticky_and_no_fault_on_sensor_error(void)
{
    app_mode_input_t in = empty_input();
    in.i2c_err_streak = PD_I2C_RETRIES + 10;
    in.btn = BTN_LONG;
    in.sensor_ok = false;
    TEST_ASSERT_EQUAL_INT(MODE_LOG, app_mode_next(MODE_LOG, &in));

    in = empty_input();
    in.btn = BTN_SHORT;
    in.cal_done = true;
    in.sensor_ok = true;
    TEST_ASSERT_EQUAL_INT(MODE_LOG, app_mode_next(MODE_LOG, &in));
}

/* Tam LOG açılış zinciri: BOOT -> SELFTEST -> CALIBRATE -> LOG (kalıcı) */
static void test_full_log_lifecycle(void)
{
    sys_mode_t m = MODE_BOOT;
    app_mode_input_t in = empty_input();

    in.boot_done = true;
    m = app_mode_next(m, &in);
    TEST_ASSERT_EQUAL_INT(MODE_SELFTEST, m);

    in = empty_input();
    in.who_am_i_checked = true;
    in.who_am_i_ok = true;
    m = app_mode_next(m, &in);
    TEST_ASSERT_EQUAL_INT(MODE_CALIBRATE, m);

    in = empty_input();
    in.log_enabled = true;
    in.log_requested = true;
    in.cal_done = true;
    in.cal_ok = true;
    m = app_mode_next(m, &in);
    TEST_ASSERT_EQUAL_INT(MODE_LOG, m);

    in = empty_input();
    in.i2c_err_streak = PD_I2C_RETRIES;
    in.btn = BTN_LONG;
    m = app_mode_next(m, &in);
    TEST_ASSERT_EQUAL_INT(MODE_LOG, m);
}

int main(void)
{
    UNITY_BEGIN();
    RUN_TEST(test_boot_to_selftest);
    RUN_TEST(test_boot_ignores_unrelated_inputs);
    RUN_TEST(test_selftest_ok_to_calibrate);
    RUN_TEST(test_selftest_fail_to_fault);
    RUN_TEST(test_selftest_ignores_unrelated_before_check);
    RUN_TEST(test_calibrate_ok_and_fail_to_run);
    RUN_TEST(test_calibrate_ignores_button_and_unrelated);
    RUN_TEST(test_calibrate_i2c_fault);
    RUN_TEST(test_run_button_transitions);
    RUN_TEST(test_run_sensor_fault);
    RUN_TEST(test_fault_recovery_and_stay);
    RUN_TEST(test_full_normal_lifecycle);
    RUN_TEST(test_invalid_inputs_keep_mode);
    RUN_TEST(test_calibrate_to_log_when_requested_and_enabled);
    RUN_TEST(test_calibrate_log_disabled_falls_back_to_run);
    RUN_TEST(test_log_sticky_and_no_fault_on_sensor_error);
    RUN_TEST(test_full_log_lifecycle);
    return UNITY_END();
}

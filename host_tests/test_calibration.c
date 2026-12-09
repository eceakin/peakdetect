#include <stdlib.h>

#include "app_config.h"
#include "calibration.h"
#include "imu_convert.h"
#include "signals.h"
#include "unity.h"

/* Bekleme + toplama: bir kalibrasyonun tamamlanması için gereken örnek sayısı */
#define SETTLE PD_CALIB_SETTLE_TICKS
#define TOTAL (PD_CALIB_SETTLE_TICKS + PD_CALIB_SAMPLES)

void setUp(void) { calibration_reset(); }
void tearDown(void) {}

/* Masada düz duran kart: az = +1 g, jiroskop = verilen sabit (LSB) */
static imu_raw_t still(int16_t gx, int16_t gy, int16_t gz)
{
    imu_raw_t r = {.accel = {0, 0, PD_ACCEL_LSB_PER_G}, .gyro = {gx, gy, gz}, .temp = 0};
    return r;
}

/* Aynı örneği t0'dan başlayarak n tick boyunca verir; son durumu döndürür */
static cal_status_t feed_const(const imu_raw_t *r, int n, pd_tick_t t0)
{
    cal_status_t st = CAL_IDLE;
    for (int i = 0; i < n; i++) {
        st = calibration_feed(r, t0 + (pd_tick_t)i);
    }
    return st;
}

/* Diziyi t0'dan başlayarak verir; son durumu döndürür */
static cal_status_t feed_buf(const imu_raw_t *buf, int n, pd_tick_t t0)
{
    cal_status_t st = CAL_IDLE;
    for (int i = 0; i < n; i++) {
        st = calibration_feed(&buf[i], t0 + (pd_tick_t)i);
    }
    return st;
}

/* Yapay hareketsiz el (signals) + bilinen bias */
static void make_still_signal(imu_raw_t *buf, int n, int noise, unsigned seed, const int16_t bias[3])
{
    signals_t s;
    sig_begin(&s, buf, n, noise, seed);
    sig_end(&s);
    for (int i = 0; i < n; i++) {
        for (int k = 0; k < 3; k++) {
            buf[i].gyro[k] = (int16_t)(buf[i].gyro[k] + bias[k]);
        }
    }
}

/* ================== Başlangıç ================== */

static void test_idle_ignores_samples(void)
{
    imu_raw_t r = still(500, 500, 500);
    TEST_ASSERT_EQUAL(CAL_IDLE, feed_const(&r, TOTAL + 10, 0));
    cal_result_t res;
    calibration_get(&res);
    TEST_ASSERT_EQUAL(CAL_IDLE, res.status);
    TEST_ASSERT_EQUAL_UINT16(0, res.n_samples);
}

/* ================== Doğru bias ================== */

/* Sabit giriş -> bias tam o değer */
static void test_constant_input_gives_exact_bias(void)
{
    imu_raw_t r = still(-34, 12, 7);
    calibration_start(NULL, 0);
    TEST_ASSERT_EQUAL(CAL_DONE_OK, feed_const(&r, TOTAL, 0));

    cal_result_t res;
    calibration_get(&res);
    TEST_ASSERT_EQUAL(CAL_FAIL_NONE, res.fail);
    TEST_ASSERT_EQUAL_INT16(-34, res.bias[AX_X]);
    TEST_ASSERT_EQUAL_INT16(12, res.bias[AX_Y]);
    TEST_ASSERT_EQUAL_INT16(7, res.bias[AX_Z]);
    TEST_ASSERT_EQUAL_INT16(-34, res.calib.gyro_bias[AX_X]);
    TEST_ASSERT_EQUAL_UINT16(PD_CALIB_SAMPLES, res.n_samples);
    TEST_ASSERT_TRUE(calib_is_valid(&res.calib));
}

/* Yol haritası 6.4: yapay hareketsiz sinyalde (gürültülü) doğru bias */
static void test_noisy_still_signal_gives_bias_within_1lsb(void)
{
    static imu_raw_t buf[TOTAL];
    const int16_t bias[3] = {-120, 45, 300};
    make_still_signal(buf, TOTAL, 10, 7, bias);

    calibration_start(NULL, 1000);
    TEST_ASSERT_EQUAL(CAL_DONE_OK, feed_buf(buf, TOTAL, 1000));
    cal_result_t res;
    calibration_get(&res);
    for (int k = 0; k < 3; k++) {
        TEST_ASSERT_INT16_WITHIN(1, bias[k], res.bias[k]);
    }
}

/* Öneri test planı: 5 kalibrasyon ±0.5 °/s (≈33 LSB) içinde tutarlı. Burada çok daha sıkı: ±2 LSB */
static void test_five_runs_repeat(void)
{
    static imu_raw_t buf[TOTAL];
    const int16_t bias[3] = {-34, 12, 7};
    int16_t lo[3] = {32767, 32767, 32767}, hi[3] = {-32768, -32768, -32768};
    for (unsigned run = 0; run < 5; run++) {
        make_still_signal(buf, TOTAL, 20, 100 + run, bias);
        calibration_start(NULL, 0);
        TEST_ASSERT_EQUAL(CAL_DONE_OK, feed_buf(buf, TOTAL, 0));
        cal_result_t res;
        calibration_get(&res);
        for (int k = 0; k < 3; k++) {
            if (res.bias[k] < lo[k]) lo[k] = res.bias[k];
            if (res.bias[k] > hi[k]) hi[k] = res.bias[k];
        }
    }
    for (int k = 0; k < 3; k++) {
        TEST_ASSERT_LESS_OR_EQUAL_INT(4, hi[k] - lo[k]);
    }
}

/* Ortalama en yakın tamsayıya yuvarlanır ve işaretten bağımsızdır (f(-x) == -f(x)) */
static void test_mean_rounds_to_nearest_symmetrically(void)
{
    /* Yarı örnek 2, yarı örnek 3 -> 2.5 -> 3; negatifte -2.5 -> -3. 0 ve 1 -> 0.5 -> 1 */
    imu_raw_t a = still(2, -2, 0), b = still(3, -3, 1);
    calibration_start(NULL, 0);
    feed_const(&a, SETTLE + PD_CALIB_SAMPLES / 2, 0);
    TEST_ASSERT_EQUAL(CAL_DONE_OK, feed_const(&b, PD_CALIB_SAMPLES / 2, SETTLE + PD_CALIB_SAMPLES / 2));
    cal_result_t res;
    calibration_get(&res);
    TEST_ASSERT_EQUAL_INT16(3, res.bias[AX_X]);
    TEST_ASSERT_EQUAL_INT16(-3, res.bias[AX_Y]);
    TEST_ASSERT_EQUAL_INT16(1, res.bias[AX_Z]);

    /* 2.4 -> 2 ve -2.4 -> -2 (kesme değil yuvarlama: 2.6 -> 3) */
    imu_raw_t c = still(2, -2, 2), d = still(4, -4, 4);
    calibration_start(NULL, 0);
    feed_const(&c, SETTLE + 160, 0);             /* 160 × 2 + 40 × 4 = 480 -> 2.4 */
    feed_const(&d, 40, SETTLE + 160);
    calibration_get(&res);
    TEST_ASSERT_EQUAL(CAL_DONE_OK, res.status);
    TEST_ASSERT_EQUAL_INT16(2, res.bias[AX_X]);
    TEST_ASSERT_EQUAL_INT16(-2, res.bias[AX_Y]);
}

/* ================== Zamanlama ================== */

/* Sonuç tam PD_CALIB_SAMPLES'inci toplanan örnekte gelir, bir önce değil */
static void test_done_exactly_after_settle_plus_samples(void)
{
    imu_raw_t r = still(10, 10, 10);
    calibration_start(NULL, 0);
    TEST_ASSERT_EQUAL(CAL_SETTLING, feed_const(&r, SETTLE, 0));
    TEST_ASSERT_EQUAL(CAL_COLLECTING, calibration_feed(&r, SETTLE));
    TEST_ASSERT_EQUAL(CAL_COLLECTING, feed_const(&r, PD_CALIB_SAMPLES - 2, SETTLE + 1));
    TEST_ASSERT_EQUAL(CAL_DONE_OK, calibration_feed(&r, TOTAL - 1));
}

/* Bekleme süresindeki sert hareket (buton bırakma) sonucu etkilemez */
static void test_motion_during_settle_is_ignored(void)
{
    imu_raw_t shake = still(20000, -15000, 9000);
    shake.accel[AX_X] = 32767; /* doymuş bile olsa */
    imu_raw_t r = still(-34, 12, 7);
    calibration_start(NULL, 0);
    TEST_ASSERT_EQUAL(CAL_SETTLING, feed_const(&shake, SETTLE, 0));
    TEST_ASSERT_EQUAL(CAL_DONE_OK, feed_const(&r, PD_CALIB_SAMPLES, SETTLE));
    cal_result_t res;
    calibration_get(&res);
    TEST_ASSERT_EQUAL_INT16(-34, res.bias[AX_X]);
}

/* Bekleme örnek sayısıyla değil zamanla ölçülür: atlanan tick'ler beklemeyi uzatmaz */
static void test_settle_uses_time_not_sample_count(void)
{
    imu_raw_t r = still(5, 5, 5);
    calibration_start(NULL, 0);
    TEST_ASSERT_EQUAL(CAL_SETTLING, calibration_feed(&r, 1));
    TEST_ASSERT_EQUAL(CAL_SETTLING, calibration_feed(&r, SETTLE - 1));
    TEST_ASSERT_EQUAL(CAL_COLLECTING, calibration_feed(&r, SETTLE));
    cal_result_t res;
    calibration_get(&res);
    TEST_ASSERT_EQUAL_UINT16(1, res.n_samples);
}

/* Tick sayacı bekleme sırasında başa dönerse (~248 gün) bekleme yine doğru süre */
static void test_settle_survives_tick_wraparound(void)
{
    imu_raw_t r = still(5, 5, 5);
    pd_tick_t t0 = UINT32_MAX - 10;
    calibration_start(NULL, t0);
    TEST_ASSERT_EQUAL(CAL_SETTLING, feed_const(&r, SETTLE, t0)); /* 0'ı geçer */
    TEST_ASSERT_EQUAL(CAL_DONE_OK, feed_const(&r, PD_CALIB_SAMPLES, t0 + SETTLE));
}

/* ================== FAIL ================== */

/* Yol haritası 6.4: hareketli sinyalde FAIL, toplamanın bitmesi beklenmez */
static void test_rotation_during_collect_fails_early(void)
{
    static imu_raw_t buf[TOTAL];
    signals_t s;
    sig_begin(&s, buf, TOTAL, 10, 3);
    sig_pulse(&s, SETTLE + 50, 40, 'g', AX_Y, 30.0); /* 30 °/s yavaş bilek dönüşü */
    sig_end(&s);

    calibration_start(NULL, 0);
    TEST_ASSERT_EQUAL(CAL_DONE_FAIL, feed_buf(buf, TOTAL, 0));
    cal_result_t res;
    calibration_get(&res);
    TEST_ASSERT_EQUAL(CAL_FAIL_MOVED, res.fail);
    TEST_ASSERT_LESS_THAN_UINT16(90, res.n_samples); /* darbe 50. örnekte başlar, 90'a varmadan durur */
}

/* Sınır: max - min == PD_CALIB_MAX_SPREAD_LSB geçer, bir fazlası FAIL. Her eksen ayrı. */
static void test_spread_boundary_per_axis(void)
{
    for (int axis = 0; axis < 3; axis++) {
        for (int extra = 0; extra <= 1; extra++) {
            imu_raw_t lo = still(0, 0, 0), hi = still(0, 0, 0);
            hi.gyro[axis] = (int16_t)(PD_CALIB_MAX_SPREAD_LSB + extra);
            calibration_start(NULL, 0);
            feed_const(&lo, SETTLE + 1, 0);
            cal_status_t st = calibration_feed(&hi, SETTLE + 1);
            if (extra == 0) {
                TEST_ASSERT_EQUAL(CAL_DONE_OK, feed_const(&lo, PD_CALIB_SAMPLES - 2, SETTLE + 2));
            } else {
                TEST_ASSERT_EQUAL(CAL_DONE_FAIL, st);
                cal_result_t res;
                calibration_get(&res);
                TEST_ASSERT_EQUAL(CAL_FAIL_MOVED, res.fail);
            }
        }
    }
}

/* Yavaş kayma da (her örnekte +1 LSB) toplamda yayılımı aşınca FAIL olur */
static void test_slow_drift_is_detected(void)
{
    calibration_start(NULL, 0);
    imu_raw_t r = still(0, 0, 0);
    feed_const(&r, SETTLE, 0);
    cal_status_t st = CAL_COLLECTING;
    int i;
    for (i = 0; i < PD_CALIB_SAMPLES && st == CAL_COLLECTING; i++) {
        r.gyro[AX_Z] = (int16_t)i;
        st = calibration_feed(&r, (pd_tick_t)(SETTLE + i));
    }
    TEST_ASSERT_EQUAL(CAL_DONE_FAIL, st);
    TEST_ASSERT_EQUAL_INT(PD_CALIB_MAX_SPREAD_LSB + 2, i); /* 0..131: 132. örnekte */
}

/* Doymuş örnek (ivme ya da jiroskop, iki uç) -> FAIL_SATURATED */
static void test_saturated_sample_fails(void)
{
    const int16_t vals[2] = {32767, -32768};
    for (int part = 0; part < 2; part++) {
        for (int axis = 0; axis < 3; axis++) {
            for (int v = 0; v < 2; v++) {
                imu_raw_t ok = still(0, 0, 0), bad = still(0, 0, 0);
                if (part == 0) {
                    bad.accel[axis] = vals[v];
                } else {
                    bad.gyro[axis] = vals[v];
                }
                calibration_start(NULL, 0);
                feed_const(&ok, SETTLE + 10, 0);
                TEST_ASSERT_EQUAL(CAL_DONE_FAIL, calibration_feed(&bad, SETTLE + 10));
                cal_result_t res;
                calibration_get(&res);
                TEST_ASSERT_EQUAL(CAL_FAIL_SATURATED, res.fail);
                TEST_ASSERT_EQUAL_UINT16(10, res.n_samples); /* doymuş örnek toplanmaz */
            }
        }
    }
}

/* |bias| sınırı: tam PD_GYRO_BIAS_LIMIT_LSB geçer, bir fazlası FAIL_RANGE (iki işaret) */
static void test_bias_range_boundary(void)
{
    const int16_t lim = PD_GYRO_BIAS_LIMIT_LSB;
    const int16_t cases[4] = {lim, (int16_t)-lim, (int16_t)(lim + 1), (int16_t)(-lim - 1)};
    for (int c = 0; c < 4; c++) {
        imu_raw_t r = still(0, cases[c], 0);
        calibration_start(NULL, 0);
        cal_status_t st = feed_const(&r, TOTAL, 0);
        cal_result_t res;
        calibration_get(&res);
        if (c < 2) {
            TEST_ASSERT_EQUAL(CAL_DONE_OK, st);
        } else {
            TEST_ASSERT_EQUAL(CAL_DONE_FAIL, st);
            TEST_ASSERT_EQUAL(CAL_FAIL_RANGE, res.fail);
        }
        TEST_ASSERT_EQUAL_INT16(cases[c], res.bias[AX_Y]); /* CAL satırı ölçülen değeri gösterir */
    }
}

/* En büyük doymamış değerlerde toplam taşmaz, ortalama doğru */
static void test_extreme_values_no_overflow(void)
{
    imu_raw_t r = still(32766, -32766, 0);
    calibration_start(NULL, 0);
    TEST_ASSERT_EQUAL(CAL_DONE_FAIL, feed_const(&r, TOTAL, 0));
    cal_result_t res;
    calibration_get(&res);
    TEST_ASSERT_EQUAL(CAL_FAIL_RANGE, res.fail);
    TEST_ASSERT_EQUAL_INT16(32766, res.bias[AX_X]);
    TEST_ASSERT_EQUAL_INT16(-32766, res.bias[AX_Y]);
}

/* FAIL'de rapor edilen bias, o ana kadar toplananların ortalaması */
static void test_fail_reports_mean_so_far(void)
{
    imu_raw_t r = still(40, -20, 0), jump = still(40 + PD_CALIB_MAX_SPREAD_LSB + 60, -20, 0);
    calibration_start(NULL, 0);
    feed_const(&r, SETTLE + 9, 0);
    TEST_ASSERT_EQUAL(CAL_DONE_FAIL, calibration_feed(&jump, SETTLE + 9));
    cal_result_t res;
    calibration_get(&res);
    TEST_ASSERT_EQUAL_UINT16(10, res.n_samples);
    TEST_ASSERT_EQUAL_INT16((9 * 40 + 40 + PD_CALIB_MAX_SPREAD_LSB + 60 + 5) / 10, res.bias[AX_X]);
    TEST_ASSERT_EQUAL_INT16(-20, res.bias[AX_Y]);

    /* Hiç örnek toplanmadan doyma -> bias 0 */
    imu_raw_t sat = still(0, 0, 0);
    sat.gyro[AX_X] = 32767;
    calibration_start(NULL, 0);
    feed_const(&r, SETTLE, 0);
    TEST_ASSERT_EQUAL(CAL_DONE_FAIL, calibration_feed(&sat, SETTLE));
    calibration_get(&res);
    TEST_ASSERT_EQUAL_UINT16(0, res.n_samples);
    TEST_ASSERT_EQUAL_INT16(0, res.bias[AX_X]);
}

/* ================== Ölçek ve yeniden başlatma ================== */

/* accel_scale başlatırken verilen kalibrasyondan korunur; NULL ise 1024 */
static void test_accel_scale_preserved(void)
{
    calib_t cur = {.gyro_bias = {999, 999, 999}, .accel_scale = {1000, 1030, 1050}};
    imu_raw_t r = still(-34, 12, 7);
    calibration_start(&cur, 0);
    TEST_ASSERT_EQUAL(CAL_DONE_OK, feed_const(&r, TOTAL, 0));
    cal_result_t res;
    calibration_get(&res);
    TEST_ASSERT_EQUAL_INT16(1000, res.calib.accel_scale[AX_X]);
    TEST_ASSERT_EQUAL_INT16(1030, res.calib.accel_scale[AX_Y]);
    TEST_ASSERT_EQUAL_INT16(1050, res.calib.accel_scale[AX_Z]);
    TEST_ASSERT_EQUAL_INT16(-34, res.calib.gyro_bias[AX_X]); /* eski bias değil */

    calibration_start(NULL, 0);
    feed_const(&r, TOTAL, 0);
    calibration_get(&res);
    for (int k = 0; k < 3; k++) {
        TEST_ASSERT_EQUAL_INT16(PD_SCALE_Q10_ONE, res.calib.accel_scale[k]);
    }
}

/* Geçersiz ölçekle başlatılırsa sonuç da geçersiz: calib_is_valid reddeder */
static void test_invalid_scale_gives_range_fail(void)
{
    calib_t cur = {.gyro_bias = {0, 0, 0}, .accel_scale = {PD_SCALE_Q10_ONE, 500, PD_SCALE_Q10_ONE}};
    imu_raw_t r = still(0, 0, 0);
    calibration_start(&cur, 0);
    TEST_ASSERT_EQUAL(CAL_DONE_FAIL, feed_const(&r, TOTAL, 0));
    cal_result_t res;
    calibration_get(&res);
    TEST_ASSERT_EQUAL(CAL_FAIL_RANGE, res.fail);
}

/* Bittikten sonra gelen örnekler sonucu değiştirmez */
static void test_done_is_sticky(void)
{
    imu_raw_t r = still(-34, 12, 7), other = still(30000, 30000, 30000);
    calibration_start(NULL, 0);
    feed_const(&r, TOTAL, 0);
    TEST_ASSERT_EQUAL(CAL_DONE_OK, feed_const(&other, 50, TOTAL));
    cal_result_t res;
    calibration_get(&res);
    TEST_ASSERT_EQUAL_INT16(-34, res.bias[AX_X]);
    TEST_ASSERT_EQUAL_UINT16(PD_CALIB_SAMPLES, res.n_samples);

    imu_raw_t moving = still(0, 0, 0), big = still(500, 0, 0);
    calibration_start(NULL, 0);
    feed_const(&moving, SETTLE + 3, 0);
    calibration_feed(&big, SETTLE + 3);
    TEST_ASSERT_EQUAL(CAL_DONE_FAIL, feed_const(&moving, 300, SETTLE + 4));
}

/* Yarım kalan ya da başarısız kalibrasyondan sonra yeniden başlatma temiz başlar */
static void test_restart_forgets_previous_run(void)
{
    imu_raw_t a = still(500, 500, 500), b = still(-34, 12, 7), bad = still(800, 0, 0);
    calibration_start(NULL, 0);
    feed_const(&a, SETTLE + 50, 0); /* yarıda bırak */
    calibration_start(NULL, 1000);
    TEST_ASSERT_EQUAL(CAL_DONE_OK, feed_const(&b, TOTAL, 1000));
    cal_result_t res;
    calibration_get(&res);
    TEST_ASSERT_EQUAL_INT16(-34, res.bias[AX_X]);

    calibration_start(NULL, 0); /* önce FAIL */
    feed_const(&b, SETTLE + 1, 0);
    calibration_feed(&bad, SETTLE + 1);
    calibration_start(NULL, 5000); /* sonra temiz deneme */
    TEST_ASSERT_EQUAL(CAL_DONE_OK, feed_const(&b, TOTAL, 5000));
    calibration_get(&res);
    TEST_ASSERT_EQUAL(CAL_FAIL_NONE, res.fail);
}

/* Bulunan bias imu_convert'e verilince hareketsiz örnek 0 °/s'ye yakın çıkar (öneri: kalıntı < 1 °/s) */
static void test_bias_applied_by_imu_convert_gives_near_zero(void)
{
    static imu_raw_t buf[TOTAL];
    const int16_t bias[3] = {-120, 45, 300};
    make_still_signal(buf, TOTAL, 10, 11, bias);
    calibration_start(NULL, 0);
    TEST_ASSERT_EQUAL(CAL_DONE_OK, feed_buf(buf, TOTAL, 0));
    cal_result_t res;
    calibration_get(&res);

    int32_t sum[3] = {0, 0, 0};
    for (int i = SETTLE; i < TOTAL; i++) {
        imu_sample_t s;
        imu_convert(&buf[i], &res.calib, &s);
        for (int k = 0; k < 3; k++) {
            sum[k] += s.w[k];
        }
    }
    for (int k = 0; k < 3; k++) {
        /* ortalama kalıntı 0.1 dps cinsinden; 1 °/s = 10 */
        TEST_ASSERT_INT32_WITHIN(10, 0, sum[k] / PD_CALIB_SAMPLES);
    }
}

int main(void)
{
    UNITY_BEGIN();
    RUN_TEST(test_idle_ignores_samples);
    RUN_TEST(test_constant_input_gives_exact_bias);
    RUN_TEST(test_noisy_still_signal_gives_bias_within_1lsb);
    RUN_TEST(test_five_runs_repeat);
    RUN_TEST(test_mean_rounds_to_nearest_symmetrically);
    RUN_TEST(test_done_exactly_after_settle_plus_samples);
    RUN_TEST(test_motion_during_settle_is_ignored);
    RUN_TEST(test_settle_uses_time_not_sample_count);
    RUN_TEST(test_settle_survives_tick_wraparound);
    RUN_TEST(test_rotation_during_collect_fails_early);
    RUN_TEST(test_spread_boundary_per_axis);
    RUN_TEST(test_slow_drift_is_detected);
    RUN_TEST(test_saturated_sample_fails);
    RUN_TEST(test_bias_range_boundary);
    RUN_TEST(test_extreme_values_no_overflow);
    RUN_TEST(test_fail_reports_mean_so_far);
    RUN_TEST(test_accel_scale_preserved);
    RUN_TEST(test_invalid_scale_gives_range_fail);
    RUN_TEST(test_done_is_sticky);
    RUN_TEST(test_restart_forgets_previous_run);
    RUN_TEST(test_bias_applied_by_imu_convert_gives_near_zero);
    return UNITY_END();
}

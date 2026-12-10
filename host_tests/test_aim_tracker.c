#include <math.h>
#include <stdlib.h>

#include "aim_tracker.h"
#include "app_config.h"
#include "gesture_detector.h"
#include "gravity_filter.h"
#include "imu_convert.h"
#include "sensitivity.h"
#include "signals.h"
#include "unity.h"

void setUp(void)
{
    aim_set_free(false);
    aim_reset();
}
void tearDown(void) {}

/* Masada düz duran el: Z = +1 g, dönüş yok */
static imu_sample_t smp(int32_t ax, int32_t ay, int32_t az, int32_t wx, int32_t wy, int32_t wz)
{
    imu_sample_t s = {.a = {ax, ay, az}, .w = {wx, wy, wz}, .saturated = false};
    return s;
}

static const imu_sample_t FLAT = {.a = {0, 0, 1000}, .w = {0, 0, 0}, .saturated = false};

/* İvme düzeltmesi kapalı kalsın diye |a| = 2 g (el hızlanıyor gibi): yalnızca jiroskop sınanır */
static imu_sample_t gyro_only(int32_t wx, int32_t wy, int32_t wz)
{
    return smp(0, 0, 2000, wx, wy, wz);
}

static aim_t feed(imu_sample_t s, int n, bool window_open)
{
    aim_t a = {0, 0, false};
    for (int i = 0; i < n; i++) {
        aim_update(&s, window_open, &a);
    }
    return a;
}

static void assert_in_range(const aim_t *a)
{
    TEST_ASSERT_TRUE(a->yaw >= PD_AIM_YAW_MIN_DDEG && a->yaw <= PD_AIM_YAW_MAX_DDEG);
    TEST_ASSERT_TRUE(a->pitch >= PD_AIM_PITCH_MIN_DDEG && a->pitch <= PD_AIM_PITCH_MAX_DDEG);
}

/* ================== Sıfır noktası ================== */

static void test_still_hand_stays_at_zero(void)
{
    aim_t a;
    for (int i = 0; i < 2000; i++) {
        aim_update(&FLAT, false, &a);
        TEST_ASSERT_EQUAL_INT16(0, a.yaw);
        TEST_ASSERT_EQUAL_INT16(0, a.pitch);
        TEST_ASSERT_FALSE(a.frozen);
    }
}

/* D5: RUN'a girişte bilek nereye bakıyorsa orası 0,0 (eğik dururken de) */
static void test_zero_point_is_first_sample_even_when_tilted(void)
{
    aim_t a = feed(smp(500, 0, 866, 0, 0, 0), 1000, false); /* 30° yukarı bakıyor */
    TEST_ASSERT_EQUAL_INT16(0, a.yaw);
    TEST_ASSERT_EQUAL_INT16(0, a.pitch);
}

/*
 * C1: pitch sıfır noktası ilk GEÇERLİ örnekte alınır (|a| 1 g ± PD_AIM_ACC_GATE_MG içinde ve
 * doymamış). RUN'a girerken el hareket ediyorsa o örneklerin ivme açısı sıfır noktası olmaz.
 */

/* |a| ≈ 1.5 g, X'e 500 mg doğrusal ivme: ivme açısı ~19.5° ama el hızlanıyor (kapı dışı) */
static imu_sample_t moving(int32_t wz)
{
    return smp(500, 0, 1414, 0, 0, wz);
}

static void test_pitch_ref_waits_for_valid_sample(void)
{
    aim_t a;
    /* Hareketli başlangıç: pitch 0 kalır, yaw jiroskopla eskisi gibi toplanır */
    for (int i = 0; i < 20; i++) {
        const imu_sample_t s = moving(-300);
        aim_update(&s, false, &a);
        TEST_ASSERT_EQUAL_INT16(0, a.pitch);
        TEST_ASSERT_FALSE(a.frozen);
    }
    TEST_ASSERT_EQUAL_INT16(30, a.yaw); /* 30 °/s x 0.1 s = 3.0° */

    /* El durdu, düz: sıfır noktası buradan alınır, pitch 0'da kalır (eski davranış: ~ -19.5°) */
    for (int i = 0; i < 3 * PD_SAMPLE_HZ; i++) {
        aim_update(&FLAT, false, &a);
        TEST_ASSERT_EQUAL_INT16(0, a.pitch);
    }
    TEST_ASSERT_EQUAL_INT16(30, a.yaw);
}

/* Doymuş ilk örnek (ivme açısı 30° gösterse de) sıfır noktası olmaz */
static void test_pitch_ref_skips_saturated_first_sample(void)
{
    imu_sample_t sat = smp(500, 0, 866, 0, 0, 0); /* |a| = 1 g, açı 30°, ama doymuş */
    sat.saturated = true;
    aim_t a = feed(sat, 3, false);
    TEST_ASSERT_TRUE(a.frozen);
    TEST_ASSERT_EQUAL_INT16(0, a.pitch);

    a = feed(FLAT, PD_AIM_CALM_TICKS, false);
    TEST_ASSERT_FALSE(a.frozen);
    a = feed(FLAT, 3 * PD_SAMPLE_HZ, false);
    TEST_ASSERT_EQUAL_INT16(0, a.pitch); /* eski davranış: ~ -30° */
}

/* Kapının hemen dışı (|a| = 1 g + kapı + 50 mg) referans vermez; ilk geçerli eğik örnek verir */
static void test_pitch_ref_from_first_valid_tilted_sample(void)
{
    const int32_t out_mg = 1000 + PD_AIM_ACC_GATE_MG + 50; /* kapı dışı, Z ekseninde */
    aim_t a = feed(smp(0, 0, out_mg, 0, 0, 0), 50, false);
    TEST_ASSERT_EQUAL_INT16(0, a.pitch);

    /* 30° yukarı eğik ve durgun: burası sıfır noktası */
    a = feed(smp(500, 0, 866, 0, 0, 0), 3 * PD_SAMPLE_HZ, false);
    TEST_ASSERT_EQUAL_INT16(0, a.pitch);

    /* Düzleşince pitch ≈ -30° (referans eğik örnekten alındı) */
    a = feed(FLAT, 3 * PD_SAMPLE_HZ, false);
    TEST_ASSERT_INT16_WITHIN(5, -300, a.pitch);
}

/* Referanstan hemen sonra donma: geriye bakış referans öncesi örneğe düşse de pitch 0 */
static void test_freeze_right_after_pitch_ref_holds_zero(void)
{
    feed(moving(0), 10, false);
    aim_t a = feed(smp(500, 0, 866, 0, 0, 0), 1, false); /* ilk geçerli örnek: 30° */
    TEST_ASSERT_EQUAL_INT16(0, a.pitch);
    a = feed(smp(500, 0, 866, 0, 0, 0), 1, true);
    TEST_ASSERT_TRUE(a.frozen);
    TEST_ASSERT_EQUAL_INT16(0, a.pitch);
}

static void test_reset_sets_new_zero_point(void)
{
    aim_t a = feed(gyro_only(0, 0, -300), PD_SAMPLE_HZ, false);
    TEST_ASSERT_EQUAL_INT16(300, a.yaw);

    aim_reset();
    a = feed(FLAT, 1, false);
    TEST_ASSERT_EQUAL_INT16(0, a.yaw);
    TEST_ASSERT_EQUAL_INT16(0, a.pitch);
}

/* ================== Yaw ================== */

/* Sağa dönüş w_z negatif (sağ el kuralı) -> yaw +. 30 °/s x 1 s = 30.0° */
static void test_yaw_right_turn_is_positive_and_exact(void)
{
    aim_t a = feed(gyro_only(0, 0, -300), PD_SAMPLE_HZ, false);
    TEST_ASSERT_EQUAL_INT16(300, a.yaw);
    TEST_ASSERT_EQUAL_INT16(0, a.pitch);
}

static void test_yaw_left_turn_is_negative(void)
{
    aim_t a = feed(gyro_only(0, 0, 300), PD_SAMPLE_HZ, false);
    TEST_ASSERT_EQUAL_INT16(-300, a.yaw);
}

/* Ölü bölge: 1.9 °/s bias kalıntısı 10 s'de hiç kayma yapmaz; 2.0 °/s sayılır */
static void test_deadzone_boundary(void)
{
    aim_t a = feed(gyro_only(0, 0, -(PD_AIM_DEADZONE_W - 1)), 10 * PD_SAMPLE_HZ, false);
    TEST_ASSERT_EQUAL_INT16(0, a.yaw);

    aim_reset();
    a = feed(gyro_only(0, 0, -PD_AIM_DEADZONE_W), PD_SAMPLE_HZ, false);
    TEST_ASSERT_EQUAL_INT16(PD_AIM_DEADZONE_W, a.yaw); /* 2 °/s x 1 s = 2.0° */
}

/* Protokol: +179.9°'yi geçince -180.0°'ye sarar, tam 180° = -1800 */
static void test_yaw_wraps_into_half_open_range(void)
{
    const imu_sample_t s = gyro_only(0, 0, -1000); /* 100 °/s sağa */
    aim_t a;
    for (int i = 1; i <= 400; i++) {
        aim_update(&s, false, &a);
        assert_in_range(&a);
        if (i == 359) {
            TEST_ASSERT_EQUAL_INT16(1795, a.yaw); /* 179.5° */
        }
        if (i == 360) {
            TEST_ASSERT_EQUAL_INT16(PD_AIM_YAW_MIN_DDEG, a.yaw); /* 180.0° -> -180.0° */
        }
    }
    TEST_ASSERT_EQUAL_INT16(-1600, a.yaw); /* 200° = -160° */
}

static void test_yaw_wraps_going_left(void)
{
    aim_t a = feed(gyro_only(0, 0, 1000), 400, false); /* 200° sola */
    assert_in_range(&a);
    TEST_ASSERT_EQUAL_INT16(1600, a.yaw); /* -200° = +160° */
}

/* ================== Pitch ================== */

/* Yukarı bakış w_y negatif -> pitch +. 30 °/s x 0.1 s = 3.0° */
static void test_pitch_up_from_gyro_is_positive(void)
{
    feed(FLAT, 1, false); /* pitch sıfır noktası (gyro_only kapı dışı: referans vermez) */
    aim_t a = feed(gyro_only(0, -300, 0), PD_SAMPLE_HZ / 10, false);
    TEST_ASSERT_EQUAL_INT16(30, a.pitch);
    TEST_ASSERT_EQUAL_INT16(0, a.yaw);
}

/* İvme düzeltmesi: düz başla, 45° yukarı eğik dur -> ~3 s sonra pitch ≈ +45° */
static void test_pitch_follows_accel_tilt_both_ways(void)
{
    feed(FLAT, 1, false);
    aim_t a = feed(smp(7071, 0, 7071, 0, 0, 0), 3 * PD_SAMPLE_HZ, false); /* |a| ≫ 1 g: kapı kapalı */
    TEST_ASSERT_EQUAL_INT16(0, a.pitch); /* hızlanan el ivmeden açı üretmez */

    a = feed(smp(707, 0, 707, 0, 0, 0), 3 * PD_SAMPLE_HZ, false);
    TEST_ASSERT_INT16_WITHIN(5, 450, a.pitch);

    a = feed(smp(-707, 0, 707, 0, 0, 0), 3 * PD_SAMPLE_HZ, false);
    TEST_ASSERT_INT16_WITHIN(5, -450, a.pitch);

    a = feed(smp(985, 0, 174, 0, 0, 0), 3 * PD_SAMPLE_HZ, false);
    TEST_ASSERT_INT16_WITHIN(5, 800, a.pitch);
}

/* Tümleyen filtre: 5 °/s jiroskop hatası (ölü bölgenin üstünde) 10 s'de birikmez */
static void test_pitch_gyro_drift_is_bounded_by_accel(void)
{
    aim_t a = feed(smp(0, 0, 1000, 0, -50, 0), 10 * PD_SAMPLE_HZ, false);
    TEST_ASSERT_INT16_WITHIN(20, 0, a.pitch); /* kararlı durum hatası ≈ 5 °/s x 0.32 s ≈ 1.6° */
}

static void test_pitch_is_clamped(void)
{
    aim_t a;
    feed(FLAT, 1, false); /* pitch sıfır noktası */
    const imu_sample_t s = gyro_only(0, -1400, 0); /* 140 °/s yukarı (donma eşiğinin altında) */
    for (int i = 0; i < 5 * PD_SAMPLE_HZ; i++) {
        aim_update(&s, false, &a);
        assert_in_range(&a);
    }
    TEST_ASSERT_EQUAL_INT16(PD_AIM_PITCH_MAX_DDEG, a.pitch);

    a = feed(gyro_only(0, 1400, 0), 10 * PD_SAMPLE_HZ, false);
    TEST_ASSERT_EQUAL_INT16(PD_AIM_PITCH_MIN_DDEG, a.pitch);
}

/* ================== Dondurma ================== */

/* Pencere açılınca nişan PD_AIM_LOOKBACK_TICKS önceki değere sabitlenir */
static void test_window_freezes_with_lookback(void)
{
    const imu_sample_t s = gyro_only(0, 0, -500); /* 50 °/s sağa: yavaş nişan alma */
    aim_t a = feed(s, 100, false);
    TEST_ASSERT_EQUAL_INT16(250, a.yaw);

    const int16_t expected = (int16_t)((100 - PD_AIM_LOOKBACK_TICKS) * 500 / PD_SAMPLE_HZ);
    for (int i = 0; i < PD_WINDOW_SAMPLES; i++) {
        aim_update(&s, true, &a);
        TEST_ASSERT_TRUE(a.frozen);
        TEST_ASSERT_EQUAL_INT16(expected, a.yaw);
    }

    /* Pencere kapandı, el yavaş: PD_AIM_CALM_TICKS sonra çözülür, donma anındaki yerden devam */
    for (int i = 1; i <= PD_AIM_CALM_TICKS; i++) {
        aim_update(&s, false, &a);
        TEST_ASSERT_EQUAL_INT16(expected, a.yaw);
        TEST_ASSERT_EQUAL(i < PD_AIM_CALM_TICKS, a.frozen);
    }
    a = feed(s, PD_SAMPLE_HZ, false);
    TEST_ASSERT_FALSE(a.frozen);
    TEST_ASSERT_EQUAL_INT16(expected + 500, a.yaw); /* +50° */
}

/* Hızlı silkme: donar, jiroskop toplanmaz, sonra aynı yönde çözülür */
static void test_fast_flick_does_not_move_aim(void)
{
    feed(FLAT, 50, false);
    aim_t a;
    bool was_frozen = false;
    for (int i = 0; i < 12; i++) {
        imu_sample_t s = smp(0, 0, 1000, 0, 4000, 300);
        aim_update(&s, false, &a);
        was_frozen |= a.frozen;
        TEST_ASSERT_EQUAL_INT16(0, a.pitch);
        TEST_ASSERT_EQUAL_INT16(0, a.yaw);
    }
    for (int i = 0; i < 12; i++) {
        imu_sample_t s = smp(0, 0, 1000, 0, -4000, -300);
        aim_update(&s, false, &a);
        TEST_ASSERT_EQUAL_INT16(0, a.pitch);
    }
    TEST_ASSERT_TRUE(was_frozen);
    a = feed(FLAT, PD_AIM_CALM_TICKS, false);
    TEST_ASSERT_FALSE(a.frozen);
    TEST_ASSERT_EQUAL_INT16(0, a.pitch);
    TEST_ASSERT_EQUAL_INT16(0, a.yaw);
}

/* Eşik: |w| toplamı tam PD_AIM_FREEZE_W donmaz, bir fazlası donar */
static void test_freeze_threshold_boundary(void)
{
    aim_t a = feed(gyro_only(0, 0, -PD_AIM_FREEZE_W), 1, false);
    TEST_ASSERT_FALSE(a.frozen);
    a = feed(gyro_only(1, 0, -PD_AIM_FREEZE_W), 1, false);
    TEST_ASSERT_TRUE(a.frozen);
}

/* Sakinlik art arda olmalı: araya giren tek hızlı örnek sayacı sıfırlar */
static void test_calm_streak_must_be_unbroken(void)
{
    const imu_sample_t fast = gyro_only(0, 0, 3000);
    aim_t a = feed(fast, 1, false);
    TEST_ASSERT_TRUE(a.frozen);

    a = feed(FLAT, PD_AIM_CALM_TICKS - 1, false);
    TEST_ASSERT_TRUE(a.frozen);
    a = feed(fast, 1, false);
    a = feed(FLAT, PD_AIM_CALM_TICKS - 1, false);
    TEST_ASSERT_TRUE(a.frozen);
    a = feed(FLAT, 1, false);
    TEST_ASSERT_FALSE(a.frozen);
}

static void test_saturated_sample_freezes(void)
{
    imu_sample_t s = FLAT;
    s.saturated = true;
    aim_t a = feed(s, 1, false);
    TEST_ASSERT_TRUE(a.frozen);
}

/* Reset'ten hemen sonra donma: geçmiş tek örnek, tutulan değer sıfır noktası */
static void test_freeze_right_after_reset_holds_zero(void)
{
    aim_t a = feed(gyro_only(0, 0, -300), 1, false);
    TEST_ASSERT_EQUAL_INT16(1, a.yaw); /* 300 / 200 = 1.5 -> 1 (sıfıra doğru keser) */
    a = feed(gyro_only(0, 0, -300), 1, true);
    TEST_ASSERT_TRUE(a.frozen);
    TEST_ASSERT_EQUAL_INT16(1, a.yaw);
}

/* ================== atan2 yaklaşımı ================== */

static void test_atan2_accuracy(void)
{
    for (int d10 = 0; d10 <= 900; d10 += 5) {
        const double rad = d10 / 10.0 * 3.14159265358979 / 180.0;
        const int32_t y = (int32_t)lround(10000.0 * sin(rad));
        const int32_t x = (int32_t)lround(10000.0 * cos(rad));
        TEST_ASSERT_INT32_WITHIN(3, d10, aim_atan2_ddeg(y, x));
        TEST_ASSERT_INT32_WITHIN(3, -d10, aim_atan2_ddeg(-y, x));
    }
    TEST_ASSERT_EQUAL_INT32(0, aim_atan2_ddeg(0, 0));
    TEST_ASSERT_EQUAL_INT32(900, aim_atan2_ddeg(1000, 0));
    TEST_ASSERT_EQUAL_INT32(-900, aim_atan2_ddeg(-1000, 0));
    TEST_ASSERT_EQUAL_INT32(450, aim_atan2_ddeg(8000, 8000)); /* büyük değerlerde taşma yok */
}

/* ================== Uçtan uca: gerçek sampling sırası ================== */

/*
 * signals.c'nin üç hareketi, sampling_task'taki sırayla (imu_convert -> gravity -> aim ->
 * detector). Hareketin sonunda nişan hareket öncesindeki yerinde olmalı (±1°).
 */
static void run_gesture_keeps_aim(gesture_t g)
{
    enum { N = 3 * SIG_HZ };
    static imu_raw_t buf[N];
    signals_t sig;
    sig_begin(&sig, buf, N, 10, 7);
    sig_gesture(&sig, SIG_HZ, g, 120);
    sig_end(&sig);

    thresholds_t th;
    sensitivity_apply(SENS_MED, &th);
    detector_init(&th);
    gravity_reset();
    aim_reset();

    aim_t a = {0, 0, false};
    aim_t before = a;
    bool frozen_seen = false;
    bool accepted = false;
    for (int i = 0; i < N; i++) {
        imu_sample_t s;
        motion_t m;
        gesture_result_t r;
        imu_convert(&buf[i], NULL, &s);
        gravity_update(&s, detector_wants_freeze(), &m);
        aim_update(&s, detector_wants_freeze(), &a);
        if (detector_update(&m, s.saturated, (pd_tick_t)i, &r) && r.gesture == g) {
            accepted = true;
        }
        if (i == SIG_HZ - 1) {
            before = a;
        }
        frozen_seen |= a.frozen;
        assert_in_range(&a);
    }
    TEST_ASSERT_TRUE_MESSAGE(accepted, "hareket tanınmadı (sinyal ya da zincir bozuk)");
    TEST_ASSERT_TRUE_MESSAGE(frozen_seen, "hareket sırasında nişan donmadı");
    TEST_ASSERT_FALSE(a.frozen);
    TEST_ASSERT_INT16_WITHIN(10, before.yaw, a.yaw);
    TEST_ASSERT_INT16_WITHIN(10, before.pitch, a.pitch);
}

static void test_web_gesture_keeps_aim(void) { run_gesture_keeps_aim(GESTURE_WEB); }
static void test_ice_gesture_keeps_aim(void) { run_gesture_keeps_aim(GESTURE_ICE); }
static void test_fire_gesture_keeps_aim(void) { run_gesture_keeps_aim(GESTURE_FIRE); }

/* ================== Kesme modu (AIMMODE,FREE) ================== */

/* FREE iken hızlı dönüş (|w| > PD_AIM_FREEZE_W) nişanı dondurmaz, hareketi takip eder */
static void test_free_mode_does_not_freeze_on_fast_rotation(void)
{
    aim_set_free(true);
    TEST_ASSERT_TRUE(aim_is_free());

    /* 400 °/s sağa (> 150 °/s donma eşiği), 0.1 s -> +40.0° (400) */
    const imu_sample_t fast = gyro_only(0, 0, -4000);
    aim_t a = {0, 0, false};
    for (int i = 0; i < PD_SAMPLE_HZ / 10; i++) {
        aim_update(&fast, false, &a);
        TEST_ASSERT_FALSE(a.frozen);
    }
    TEST_ASSERT_EQUAL_INT16(400, a.yaw);
}

/* FREE iken window_open = true nişanı dondurmaz */
static void test_free_mode_does_not_freeze_on_window_open(void)
{
    aim_set_free(true);
    const imu_sample_t s = gyro_only(0, 0, -500); /* 50 °/s sağa */
    aim_t a = feed(s, 20, true);                  /* 0.1 s -> +5.0° (50) */
    TEST_ASSERT_FALSE(a.frozen);
    TEST_ASSERT_EQUAL_INT16(50, a.yaw);
}

/* FREE iken doymuş örnek nişanı dondurmaz ve normal toplanır */
static void test_free_mode_does_not_freeze_on_saturated_and_integrates(void)
{
    aim_set_free(true);
    feed(FLAT, 1, false); /* pitch sıfır noktası alınsın */

    imu_sample_t sat = gyro_only(0, -3000, -4000); /* 300 °/s yukarı, 400 °/s sağa */
    sat.saturated = true;
    aim_t a = {0, 0, false};
    for (int i = 0; i < 10; i++) { /* 50 ms -> yaw +20.0° (200), pitch +15.0° (150) */
        aim_update(&sat, true, &a);
        TEST_ASSERT_FALSE(a.frozen);
    }
    TEST_ASSERT_EQUAL_INT16(200, a.yaw);
    TEST_ASSERT_EQUAL_INT16(150, a.pitch);
}

/* HOLD'da donukken FREE'ye geçilince hemen çözülür (normal çözülme ile aynı yol: s_held'den devam) */
static void test_switching_to_free_while_frozen_unfreezes_immediately(void)
{
    const imu_sample_t slow = gyro_only(0, 0, -500); /* 50 °/s sağa */
    aim_t a = feed(slow, 100, false);
    TEST_ASSERT_EQUAL_INT16(250, a.yaw);

    const int16_t expected = (int16_t)((100 - PD_AIM_LOOKBACK_TICKS) * 500 / PD_SAMPLE_HZ);
    aim_update(&slow, true, &a);
    TEST_ASSERT_TRUE(a.frozen);
    TEST_ASSERT_EQUAL_INT16(expected, a.yaw);

    /* Donukken FREE'ye geç: sakinlik beklemeden bir sonraki örnekte hemen çözülü ve devam eder */
    aim_set_free(true);
    a = feed(gyro_only(0, 0, -4000), 10, true); /* 50 ms x 400 °/s = +20.0° (200) */
    TEST_ASSERT_FALSE(a.frozen);
    TEST_ASSERT_EQUAL_INT16(expected + 200, a.yaw);
}

/* aim_reset() free ayarını DEĞİŞTİRMEZ (kalibrasyon sonrası RUN'a dönüşte mod korunur) */
static void test_aim_reset_preserves_free_mode(void)
{
    aim_set_free(true);
    aim_reset();
    TEST_ASSERT_TRUE(aim_is_free());

    aim_t a = feed(gyro_only(0, 0, -4000), 10, true);
    TEST_ASSERT_FALSE(a.frozen);
    TEST_ASSERT_EQUAL_INT16(200, a.yaw);
}

/* FREE'den HOLD'a dönünce eski dondurma davranışı geri gelir */
static void test_hold_mode_after_free_restores_freezing(void)
{
    aim_set_free(true);
    aim_t a = feed(gyro_only(0, 0, -4000), 10, false);
    TEST_ASSERT_FALSE(a.frozen);

    aim_set_free(false);
    TEST_ASSERT_FALSE(aim_is_free());
    a = feed(gyro_only(0, 0, -4000), 1, false);
    TEST_ASSERT_TRUE(a.frozen);
}

int main(void)
{
    UNITY_BEGIN();
    RUN_TEST(test_still_hand_stays_at_zero);
    RUN_TEST(test_zero_point_is_first_sample_even_when_tilted);
    RUN_TEST(test_pitch_ref_waits_for_valid_sample);
    RUN_TEST(test_pitch_ref_skips_saturated_first_sample);
    RUN_TEST(test_pitch_ref_from_first_valid_tilted_sample);
    RUN_TEST(test_freeze_right_after_pitch_ref_holds_zero);
    RUN_TEST(test_reset_sets_new_zero_point);
    RUN_TEST(test_yaw_right_turn_is_positive_and_exact);
    RUN_TEST(test_yaw_left_turn_is_negative);
    RUN_TEST(test_deadzone_boundary);
    RUN_TEST(test_yaw_wraps_into_half_open_range);
    RUN_TEST(test_yaw_wraps_going_left);
    RUN_TEST(test_pitch_up_from_gyro_is_positive);
    RUN_TEST(test_pitch_follows_accel_tilt_both_ways);
    RUN_TEST(test_pitch_gyro_drift_is_bounded_by_accel);
    RUN_TEST(test_pitch_is_clamped);
    RUN_TEST(test_window_freezes_with_lookback);
    RUN_TEST(test_fast_flick_does_not_move_aim);
    RUN_TEST(test_freeze_threshold_boundary);
    RUN_TEST(test_calm_streak_must_be_unbroken);
    RUN_TEST(test_saturated_sample_freezes);
    RUN_TEST(test_freeze_right_after_reset_holds_zero);
    RUN_TEST(test_atan2_accuracy);
    RUN_TEST(test_web_gesture_keeps_aim);
    RUN_TEST(test_ice_gesture_keeps_aim);
    RUN_TEST(test_fire_gesture_keeps_aim);
    /* kesme modu */
    RUN_TEST(test_free_mode_does_not_freeze_on_fast_rotation);
    RUN_TEST(test_free_mode_does_not_freeze_on_window_open);
    RUN_TEST(test_free_mode_does_not_freeze_on_saturated_and_integrates);
    RUN_TEST(test_switching_to_free_while_frozen_unfreezes_immediately);
    RUN_TEST(test_aim_reset_preserves_free_mode);
    RUN_TEST(test_hold_mode_after_free_restores_freezing);
    return UNITY_END();
}

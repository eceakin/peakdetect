#include <stdbool.h>
#include <stdint.h>

#include "app_config.h"
#include "feedback_player.h"
#include "unity.h"

void setUp(void) { feedback_reset(); }
void tearDown(void) {}

typedef struct {
    uint8_t led_mask;
    uint16_t tone_hz;
    pd_tick_t ticks;
} expected_step_t;

/*
 * Bir deseni başlangıç anından sonuna kadar tick-by-tick doğrular:
 *   - play çağrılan tick'te ilk adım hemen gelir (gecikme = 0 tick),
 *   - her adım tam beklenen tick sayısı boyunca aynı çıkışı verir,
 *   - changed bayrağı yalnızca (led_mask, tone_hz) değişince true olur,
 *   - toplam süre biter bitmez çıkış (0, 0) olur ve sonraki tick'lerde (0, 0, changed=false) kalır.
 */
static void assert_pattern_exact(pattern_id_t pat, pd_tick_t start_tick,
                                 const expected_step_t *steps, size_t n_steps,
                                 pd_tick_t expected_total_ticks)
{
    feedback_reset();
    feedback_play(pat, start_tick);

    pd_tick_t elapsed = 0;
    uint8_t prev_led = FB_LED_NONE;
    uint16_t prev_hz = 0;

    for (size_t s = 0; s < n_steps; s++) {
        for (pd_tick_t k = 0; k < steps[s].ticks; k++) {
            fb_output_t out;
            feedback_update((pd_tick_t)(start_tick + elapsed), &out);

            bool expect_changed = (steps[s].led_mask != prev_led) || (steps[s].tone_hz != prev_hz);
            TEST_ASSERT_EQUAL_UINT8(steps[s].led_mask, out.led_mask);
            TEST_ASSERT_EQUAL_UINT16(steps[s].tone_hz, out.tone_hz);
            TEST_ASSERT_EQUAL(expect_changed, out.changed);

            prev_led = out.led_mask;
            prev_hz = out.tone_hz;
            elapsed++;
        }
    }

    TEST_ASSERT_EQUAL_UINT32(expected_total_ticks, elapsed);

    /* Bitim tick'i: tam burada sönük/sessiz olmalı */
    fb_output_t end_out;
    feedback_update((pd_tick_t)(start_tick + elapsed), &end_out);
    TEST_ASSERT_EQUAL_UINT8(FB_LED_NONE, end_out.led_mask);
    TEST_ASSERT_EQUAL_UINT16(0, end_out.tone_hz);
    TEST_ASSERT_EQUAL((prev_led != FB_LED_NONE || prev_hz != 0), end_out.changed);

    /* Sonraki tick'lerde sönük/sessiz ve changed = false kalmalı */
    for (pd_tick_t extra = 1; extra <= 5; extra++) {
        fb_output_t idle_out;
        feedback_update((pd_tick_t)(start_tick + elapsed + extra), &idle_out);
        TEST_ASSERT_EQUAL_UINT8(FB_LED_NONE, idle_out.led_mask);
        TEST_ASSERT_EQUAL_UINT16(0, idle_out.tone_hz);
        TEST_ASSERT_FALSE(idle_out.changed);
    }
}

/* ================== Büyü desenleri (öneri Bölüm 9) ================== */

static void test_pattern_web_exact(void)
{
    const expected_step_t steps[] = {
        { FB_LED_WEB, PD_FB_WEB_HZ, PD_FB_WEB_TONE_TICKS }, /* 80 ms = 16 tick */
        { FB_LED_WEB, 0,            PD_ABILITY_LED_TICKS - PD_FB_WEB_TONE_TICKS }, /* 220 ms = 44 tick */
    };
    assert_pattern_exact(PAT_WEB, 10, steps, 2, PD_ABILITY_LED_TICKS);
}

static void test_pattern_ice_exact(void)
{
    const expected_step_t steps[] = {
        { FB_LED_ICE, PD_FB_ICE_HZ_1, PD_FB_ICE_STEP_TICKS }, /* 100 ms = 20 tick */
        { FB_LED_ICE, PD_FB_ICE_HZ_2, PD_FB_ICE_STEP_TICKS }, /* 100 ms = 20 tick */
        { FB_LED_ICE, 0,              PD_ABILITY_LED_TICKS - 2 * PD_FB_ICE_STEP_TICKS }, /* 100 ms = 20 tick */
    };
    assert_pattern_exact(PAT_ICE, 20, steps, 3, PD_ABILITY_LED_TICKS);
}

static void test_pattern_fire_exact(void)
{
    const expected_step_t steps[] = {
        { FB_LED_FIRE, PD_FB_FIRE_HZ_1, PD_FB_FIRE_STEP_TICKS }, /* 75 ms = 15 tick */
        { FB_LED_FIRE, PD_FB_FIRE_HZ_2, PD_FB_FIRE_STEP_TICKS }, /* 75 ms = 15 tick */
        { FB_LED_FIRE, PD_FB_FIRE_HZ_3, PD_FB_FIRE_STEP_TICKS }, /* 75 ms = 15 tick */
        { FB_LED_FIRE, PD_FB_FIRE_HZ_4, PD_FB_FIRE_STEP_TICKS }, /* 75 ms = 15 tick */
    };
    assert_pattern_exact(PAT_FIRE, 30, steps, 4, PD_ABILITY_LED_TICKS);
}

/* ================== Hassasiyet desenleri ================== */

static void test_pattern_sens_low_exact(void)
{
    const expected_step_t steps[] = {
        { FB_LED_NONE, PD_FB_SENS_HZ, PD_FB_SENS_BEEP_TICKS }, /* 60 ms = 12 tick */
    };
    assert_pattern_exact(PAT_SENS_LOW, 0, steps, 1, PD_FB_SENS_BEEP_TICKS);
}

static void test_pattern_sens_med_exact(void)
{
    const expected_step_t steps[] = {
        { FB_LED_NONE, PD_FB_SENS_HZ, PD_FB_SENS_BEEP_TICKS },
        { FB_LED_NONE, 0,             PD_FB_SENS_BEEP_TICKS },
        { FB_LED_NONE, PD_FB_SENS_HZ, PD_FB_SENS_BEEP_TICKS },
    };
    assert_pattern_exact(PAT_SENS_MED, 5, steps, 3, 3 * PD_FB_SENS_BEEP_TICKS);
}

static void test_pattern_sens_high_exact(void)
{
    const expected_step_t steps[] = {
        { FB_LED_NONE, PD_FB_SENS_HZ, PD_FB_SENS_BEEP_TICKS },
        { FB_LED_NONE, 0,             PD_FB_SENS_BEEP_TICKS },
        { FB_LED_NONE, PD_FB_SENS_HZ, PD_FB_SENS_BEEP_TICKS },
        { FB_LED_NONE, 0,             PD_FB_SENS_BEEP_TICKS },
        { FB_LED_NONE, PD_FB_SENS_HZ, PD_FB_SENS_BEEP_TICKS },
    };
    assert_pattern_exact(PAT_SENS_HIGH, 10, steps, 5, 5 * PD_FB_SENS_BEEP_TICKS);
}

/* ================== Kalibrasyon desenleri ================== */

static void test_pattern_cal_start_exact(void)
{
    const expected_step_t steps[] = {
        { FB_LED_ICE, PD_FB_CAL_START_HZ, PD_FB_CAL_START_TICKS }, /* 200 ms = 40 tick */
    };
    assert_pattern_exact(PAT_CAL_START, 0, steps, 1, PD_FB_CAL_START_TICKS);
}

static void test_pattern_cal_ok_exact(void)
{
    const expected_step_t steps[] = {
        { FB_LED_WEB, PD_FB_CAL_OK_HZ_1, PD_FB_CAL_OK_STEP_TICKS },
        { FB_LED_WEB, PD_FB_CAL_OK_HZ_2, PD_FB_CAL_OK_STEP_TICKS },
        { FB_LED_WEB, 0,                 PD_ABILITY_LED_TICKS - 2 * PD_FB_CAL_OK_STEP_TICKS },
    };
    assert_pattern_exact(PAT_CAL_OK, 100, steps, 3, PD_ABILITY_LED_TICKS);
}

static void test_pattern_cal_fail_exact(void)
{
    const expected_step_t steps[] = {
        { FB_LED_FIRE, PD_FB_CAL_FAIL_HZ, PD_FB_CAL_FAIL_STEP_TICKS },
        { FB_LED_FIRE, 0,                 PD_FB_CAL_FAIL_STEP_TICKS },
        { FB_LED_FIRE, PD_FB_CAL_FAIL_HZ, PD_FB_CAL_FAIL_STEP_TICKS },
    };
    assert_pattern_exact(PAT_CAL_FAIL, 50, steps, 3, PD_ABILITY_LED_TICKS);
}

/* ================== Açılış ve hata desenleri ================== */

static void test_pattern_boot_exact(void)
{
    const expected_step_t steps[] = {
        { FB_LED_WEB,  PD_FB_BOOT_HZ, PD_FB_BOOT_STEP_TICKS },
        { FB_LED_ICE,  0,             PD_FB_BOOT_STEP_TICKS },
        { FB_LED_FIRE, 0,             PD_FB_BOOT_STEP_TICKS },
    };
    assert_pattern_exact(PAT_BOOT, 0, steps, 3, 3 * PD_FB_BOOT_STEP_TICKS);
}

static void test_pattern_fault_exact(void)
{
    const expected_step_t steps[] = {
        { FB_LED_FAULT, PD_FB_FAULT_HZ, PD_FB_FAULT_STEP_TICKS },
        { FB_LED_FAULT, 0,              PD_FB_FAULT_STEP_TICKS },
        { FB_LED_FAULT, PD_FB_FAULT_HZ, PD_FB_FAULT_STEP_TICKS },
        { FB_LED_FAULT, 0,              PD_FB_FAULT_STEP_TICKS },
        { FB_LED_FAULT, PD_FB_FAULT_HZ, PD_FB_FAULT_STEP_TICKS },
        { FB_LED_FAULT, 0,              PD_FB_FAULT_LED_TICKS - 5 * PD_FB_FAULT_STEP_TICKS },
    };
    assert_pattern_exact(PAT_FAULT, 7, steps, 6, PD_FB_FAULT_LED_TICKS);
}

/* ================== Sıfır gecikme (aynı tick'te tepki) ================== */

static void test_immediate_output_on_play_tick(void)
{
    fb_output_t out;
    feedback_update(100, &out);
    TEST_ASSERT_EQUAL_UINT8(FB_LED_NONE, out.led_mask);
    TEST_ASSERT_EQUAL_UINT16(0, out.tone_hz);
    TEST_ASSERT_FALSE(out.changed);

    feedback_play(PAT_FIRE, 100);
    feedback_update(100, &out);
    TEST_ASSERT_EQUAL_UINT8(FB_LED_FIRE, out.led_mask);
    TEST_ASSERT_EQUAL_UINT16(PD_FB_FIRE_HZ_1, out.tone_hz);
    TEST_ASSERT_TRUE(out.changed);
}

/* ================== Öncelik ve kesme kuralları ================== */

static void test_priority_higher_preempts_lower(void)
{
    /* Öncelik zinciri: BOOT < SENS_* < ability < CAL_* < FAULT */
    const pattern_id_t chain[] = {
        PAT_BOOT,
        PAT_SENS_LOW,
        PAT_WEB,
        PAT_CAL_START,
        PAT_FAULT,
    };
    const uint8_t expect_led[] = {
        FB_LED_WEB,
        FB_LED_NONE,
        FB_LED_WEB,
        FB_LED_ICE,
        FB_LED_FAULT,
    };
    const uint16_t expect_hz[] = {
        PD_FB_BOOT_HZ,
        PD_FB_SENS_HZ,
        PD_FB_WEB_HZ,
        PD_FB_CAL_START_HZ,
        PD_FB_FAULT_HZ,
    };

    pd_tick_t t = 0;
    for (size_t i = 0; i < sizeof(chain) / sizeof(chain[0]); i++) {
        feedback_play(chain[i], t);
        fb_output_t out;
        feedback_update(t, &out);
        TEST_ASSERT_EQUAL_UINT8(expect_led[i], out.led_mask);
        TEST_ASSERT_EQUAL_UINT16(expect_hz[i], out.tone_hz);
        TEST_ASSERT_TRUE(out.changed);
        t += 2; /* desen henüz bitmeden bir üst öncelikli gelsin */
    }
}

static void test_priority_lower_ignored_and_not_queued(void)
{
    fb_output_t out;

    /* FAULT çalarken daha düşük tüm seviyeler yok sayılmalı */
    feedback_play(PAT_FAULT, 10);
    feedback_update(10, &out);
    TEST_ASSERT_EQUAL_UINT8(FB_LED_FAULT, out.led_mask);
    TEST_ASSERT_EQUAL_UINT16(PD_FB_FAULT_HZ, out.tone_hz);

    feedback_play(PAT_CAL_OK, 12);
    feedback_play(PAT_WEB, 13);
    feedback_play(PAT_SENS_HIGH, 14);
    feedback_play(PAT_BOOT, 15);

    /* Hâlâ FAULT ilk adımında olmalı (10 + 16 = 26'ya kadar) */
    feedback_update(15, &out);
    TEST_ASSERT_EQUAL_UINT8(FB_LED_FAULT, out.led_mask);
    TEST_ASSERT_EQUAL_UINT16(PD_FB_FAULT_HZ, out.tone_hz);
    TEST_ASSERT_FALSE(out.changed);

    /* FAULT bittiğinde kuyruktan başka desen başlamamalı */
    feedback_update(10 + PD_FB_FAULT_LED_TICKS, &out);
    TEST_ASSERT_EQUAL_UINT8(FB_LED_NONE, out.led_mask);
    TEST_ASSERT_EQUAL_UINT16(0, out.tone_hz);
    TEST_ASSERT_TRUE(out.changed);

    feedback_update(10 + PD_FB_FAULT_LED_TICKS + 1, &out);
    TEST_ASSERT_EQUAL_UINT8(FB_LED_NONE, out.led_mask);
    TEST_ASSERT_EQUAL_UINT16(0, out.tone_hz);
    TEST_ASSERT_FALSE(out.changed);
}

static void test_priority_equal_preempts_and_restarts(void)
{
    fb_output_t out;

    /* 1) Farklı desen, aynı öncelik: ICE, WEB'i keser ve baştan başlar */
    feedback_play(PAT_WEB, 0);
    feedback_update(0, &out);
    TEST_ASSERT_EQUAL_UINT8(FB_LED_WEB, out.led_mask);

    feedback_play(PAT_ICE, 10);
    feedback_update(10, &out);
    TEST_ASSERT_EQUAL_UINT8(FB_LED_ICE, out.led_mask);
    TEST_ASSERT_EQUAL_UINT16(PD_FB_ICE_HZ_1, out.tone_hz);
    TEST_ASSERT_TRUE(out.changed);

    /* ICE 10. tick'te başladığı için 10 + 60 = 70'te biter (69'da hâlâ aktif) */
    feedback_update(10 + PD_ABILITY_LED_TICKS - 1, &out);
    TEST_ASSERT_EQUAL_UINT8(FB_LED_ICE, out.led_mask);
    TEST_ASSERT_EQUAL_UINT16(0, out.tone_hz);
    feedback_update(10 + PD_ABILITY_LED_TICKS, &out);
    TEST_ASSERT_EQUAL_UINT8(FB_LED_NONE, out.led_mask);

    /* 2) Aynı desen kendini baştan başlatır: WEB ikinci adımdayken tekrar WEB */
    feedback_play(PAT_WEB, 100);
    feedback_update(100 + PD_FB_WEB_TONE_TICKS, &out); /* sessiz LED adımına geç */
    TEST_ASSERT_EQUAL_UINT8(FB_LED_WEB, out.led_mask);
    TEST_ASSERT_EQUAL_UINT16(0, out.tone_hz);

    feedback_play(PAT_WEB, 130);
    feedback_update(130, &out);
    TEST_ASSERT_EQUAL_UINT8(FB_LED_WEB, out.led_mask);
    TEST_ASSERT_EQUAL_UINT16(PD_FB_WEB_HZ, out.tone_hz);
    TEST_ASSERT_TRUE(out.changed);

    /* 130 + 60 = 190'da biter */
    feedback_update(130 + PD_ABILITY_LED_TICKS - 1, &out);
    TEST_ASSERT_EQUAL_UINT8(FB_LED_WEB, out.led_mask);
    feedback_update(130 + PD_ABILITY_LED_TICKS, &out);
    TEST_ASSERT_EQUAL_UINT8(FB_LED_NONE, out.led_mask);
}

static void test_pat_none_stops_current_pattern(void)
{
    fb_output_t out;
    feedback_play(PAT_FAULT, 0);
    feedback_update(0, &out);
    TEST_ASSERT_EQUAL_UINT8(FB_LED_FAULT, out.led_mask);
    TEST_ASSERT_EQUAL_UINT16(PD_FB_FAULT_HZ, out.tone_hz);

    /* En yüksek öncelikli FAULT bile PAT_NONE ile durdurulur */
    feedback_play(PAT_NONE, 5);
    feedback_update(5, &out);
    TEST_ASSERT_EQUAL_UINT8(FB_LED_NONE, out.led_mask);
    TEST_ASSERT_EQUAL_UINT16(0, out.tone_hz);
    TEST_ASSERT_TRUE(out.changed);

    /* Zaten durmuşken tekrar PAT_NONE -> changed = false */
    feedback_play(PAT_NONE, 6);
    feedback_update(6, &out);
    TEST_ASSERT_EQUAL_UINT8(FB_LED_NONE, out.led_mask);
    TEST_ASSERT_EQUAL_UINT16(0, out.tone_hz);
    TEST_ASSERT_FALSE(out.changed);
}

static void test_expired_high_priority_allows_low_priority_before_update(void)
{
    fb_output_t out;
    feedback_play(PAT_FAULT, 0);
    feedback_update(0, &out);
    TEST_ASSERT_EQUAL_UINT8(FB_LED_FAULT, out.led_mask);

    /* FAULT'un süresi doldu ama update henüz çağrılmadı; BOOT yine de başlayabilmeli */
    pd_tick_t after_fault = PD_FB_FAULT_LED_TICKS;
    feedback_play(PAT_BOOT, after_fault);
    feedback_update(after_fault, &out);
    TEST_ASSERT_EQUAL_UINT8(FB_LED_WEB, out.led_mask);
    TEST_ASSERT_EQUAL_UINT16(PD_FB_BOOT_HZ, out.tone_hz);
    TEST_ASSERT_TRUE(out.changed);
}

static void test_invalid_pattern_id_ignored(void)
{
    fb_output_t out;
    feedback_play(PAT_COUNT, 0);
    feedback_play((pattern_id_t)99, 0);
    feedback_update(0, &out);
    TEST_ASSERT_EQUAL_UINT8(FB_LED_NONE, out.led_mask);
    TEST_ASSERT_EQUAL_UINT16(0, out.tone_hz);
    TEST_ASSERT_FALSE(out.changed);
}

/* ================== changed bayrağı ve NULL güvenliği ================== */

static void test_changed_flag_only_on_actual_transition(void)
{
    fb_output_t out;

    /* Reset sonrası boşta: changed = false */
    feedback_update(0, &out);
    TEST_ASSERT_FALSE(out.changed);

    /* Aynı çıkışa sahip ilk adımda yeniden başlatma: çıkış değişmediği için changed = false */
    feedback_play(PAT_WEB, 10);
    feedback_update(10, &out);
    TEST_ASSERT_TRUE(out.changed);

    feedback_play(PAT_WEB, 12);
    feedback_update(12, &out);
    TEST_ASSERT_EQUAL_UINT8(FB_LED_WEB, out.led_mask);
    TEST_ASSERT_EQUAL_UINT16(PD_FB_WEB_HZ, out.tone_hz);
    TEST_ASSERT_FALSE(out.changed);

    /* NULL out ile çağrı çökmemeli ve iç durumu güncellemeli */
    feedback_update(12 + PD_FB_WEB_TONE_TICKS, NULL);
    /* Bir sonraki tick'te çıkış artık (FB_LED_WEB, 0) olarak biliniyor -> changed = false */
    feedback_update(12 + PD_FB_WEB_TONE_TICKS + 1, &out);
    TEST_ASSERT_EQUAL_UINT8(FB_LED_WEB, out.led_mask);
    TEST_ASSERT_EQUAL_UINT16(0, out.tone_hz);
    TEST_ASSERT_FALSE(out.changed);
}

/* ================== Kaçırılan tick'ler ================== */

static void test_missed_ticks_jump_to_correct_step_without_stretching(void)
{
    fb_output_t out;
    /* FIRE: 4 adım x 15 tick (0..14, 15..29, 30..44, 45..59), bitiş = 60 */
    feedback_play(PAT_FIRE, 100);
    feedback_update(100, &out);
    TEST_ASSERT_EQUAL_UINT16(PD_FB_FIRE_HZ_1, out.tone_hz);

    /* 2. adımı tamamen atla, 3. adımın ortasına (elapsed = 35) zıpla */
    feedback_update(135, &out);
    TEST_ASSERT_EQUAL_UINT8(FB_LED_FIRE, out.led_mask);
    TEST_ASSERT_EQUAL_UINT16(PD_FB_FIRE_HZ_3, out.tone_hz);
    TEST_ASSERT_TRUE(out.changed);

    /* 4. adımın son tick'ine (elapsed = 59) zıpla */
    feedback_update(159, &out);
    TEST_ASSERT_EQUAL_UINT8(FB_LED_FIRE, out.led_mask);
    TEST_ASSERT_EQUAL_UINT16(PD_FB_FIRE_HZ_4, out.tone_hz);
    TEST_ASSERT_TRUE(out.changed);

    /* Tam elapsed = 60'ta biter, uzama yok */
    feedback_update(160, &out);
    TEST_ASSERT_EQUAL_UINT8(FB_LED_NONE, out.led_mask);
    TEST_ASSERT_EQUAL_UINT16(0, out.tone_hz);
    TEST_ASSERT_TRUE(out.changed);

    /* Tüm deseni aşan büyük atlama da temiz biter */
    feedback_play(PAT_ICE, 200);
    feedback_update(200, &out);
    TEST_ASSERT_EQUAL_UINT8(FB_LED_ICE, out.led_mask);
    feedback_update(500, &out);
    TEST_ASSERT_EQUAL_UINT8(FB_LED_NONE, out.led_mask);
    TEST_ASSERT_EQUAL_UINT16(0, out.tone_hz);
    TEST_ASSERT_TRUE(out.changed);
}

/* ================== Tick sayacı başa dönmesi (wraparound) ================== */

static void test_tick_wraparound_exact_steps(void)
{
    /* ICE (60 tick): UINT32_MAX - 10'da başlasın, 0'ı geçerek tüm adımları tamamlasın */
    const expected_step_t steps[] = {
        { FB_LED_ICE, PD_FB_ICE_HZ_1, PD_FB_ICE_STEP_TICKS },
        { FB_LED_ICE, PD_FB_ICE_HZ_2, PD_FB_ICE_STEP_TICKS },
        { FB_LED_ICE, 0,              PD_ABILITY_LED_TICKS - 2 * PD_FB_ICE_STEP_TICKS },
    };
    pd_tick_t start = (pd_tick_t)(UINT32_MAX - 10u);
    assert_pattern_exact(PAT_ICE, start, steps, 3, PD_ABILITY_LED_TICKS);
}

/* ================== feedback_reset temiz başlangıç ================== */

static void test_reset_clears_active_pattern_and_prev_output(void)
{
    fb_output_t out;
    feedback_play(PAT_FIRE, 0);
    feedback_update(0, &out);
    TEST_ASSERT_EQUAL_UINT8(FB_LED_FIRE, out.led_mask);
    TEST_ASSERT_EQUAL_UINT16(PD_FB_FIRE_HZ_1, out.tone_hz);

    feedback_reset();

    /* Reset sonrası aktif desen yok ve önceki çıkış (0, 0) sayıldığı için changed = false */
    feedback_update(1, &out);
    TEST_ASSERT_EQUAL_UINT8(FB_LED_NONE, out.led_mask);
    TEST_ASSERT_EQUAL_UINT16(0, out.tone_hz);
    TEST_ASSERT_FALSE(out.changed);
}

/* ================== Akım bütçesi: aynı anda en fazla 1 büyü LED'i ================== */

static void test_at_most_one_ability_led_on_across_all_patterns(void)
{
    for (int p = PAT_NONE + 1; p < PAT_COUNT; p++) {
        feedback_reset();
        feedback_play((pattern_id_t)p, 0);

        for (pd_tick_t t = 0; t <= 200; t++) {
            fb_output_t out;
            feedback_update(t, &out);

            uint8_t ability_bits = (uint8_t)(out.led_mask & FB_LED_ABILITY_MASK);
            /* İkili bit sayımı: en fazla 1 bit 1 olmalı -> (x & (x - 1)) == 0 */
            TEST_ASSERT_EQUAL_UINT8(0, (uint8_t)(ability_bits & (uint8_t)(ability_bits - 1u)));
        }
    }
}

int main(void)
{
    UNITY_BEGIN();
    RUN_TEST(test_pattern_web_exact);
    RUN_TEST(test_pattern_ice_exact);
    RUN_TEST(test_pattern_fire_exact);
    RUN_TEST(test_pattern_sens_low_exact);
    RUN_TEST(test_pattern_sens_med_exact);
    RUN_TEST(test_pattern_sens_high_exact);
    RUN_TEST(test_pattern_cal_start_exact);
    RUN_TEST(test_pattern_cal_ok_exact);
    RUN_TEST(test_pattern_cal_fail_exact);
    RUN_TEST(test_pattern_boot_exact);
    RUN_TEST(test_pattern_fault_exact);
    RUN_TEST(test_immediate_output_on_play_tick);
    RUN_TEST(test_priority_higher_preempts_lower);
    RUN_TEST(test_priority_lower_ignored_and_not_queued);
    RUN_TEST(test_priority_equal_preempts_and_restarts);
    RUN_TEST(test_pat_none_stops_current_pattern);
    RUN_TEST(test_expired_high_priority_allows_low_priority_before_update);
    RUN_TEST(test_invalid_pattern_id_ignored);
    RUN_TEST(test_changed_flag_only_on_actual_transition);
    RUN_TEST(test_missed_ticks_jump_to_correct_step_without_stretching);
    RUN_TEST(test_tick_wraparound_exact_steps);
    RUN_TEST(test_reset_clears_active_pattern_and_prev_output);
    RUN_TEST(test_at_most_one_ability_led_on_across_all_patterns);
    return UNITY_END();
}

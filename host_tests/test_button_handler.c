#include <stdbool.h>
#include <stdint.h>

#include "app_config.h"
#include "button_handler.h"
#include "unity.h"

void setUp(void) { button_reset(); }
void tearDown(void) {}

typedef struct {
    int short_cnt;
    int long_cnt;
    int boot_cnt;
} event_counts_t;

static void tally(event_counts_t *c, button_event_t ev)
{
    if (ev == BTN_SHORT) {
        c->short_cnt++;
    } else if (ev == BTN_LONG) {
        c->long_cnt++;
    } else if (ev == BTN_HELD_AT_BOOT) {
        c->boot_cnt++;
    }
}

/* n tick boyunca sabit seviye besler, *t'yi ilerletir ve olayları sayar */
static void feed_const(bool pressed, int n, pd_tick_t *t, event_counts_t *c)
{
    for (int i = 0; i < n; i++) {
        button_event_t ev = button_update(pressed, (*t)++);
        if (c != NULL) {
            tally(c, ev);
        }
    }
}

/* Açılışı "bırakılmış" olarak kararlı hale getirir; hiç olay çıkmadığını doğrular */
static void settle_released_at_boot(pd_tick_t *t)
{
    for (int i = 0; i < PD_DEBOUNCE_SAMPLES; i++) {
        TEST_ASSERT_EQUAL_INT(BTN_NONE, button_update(false, (*t)++));
    }
}

/* ================== Zıplamalı sinyal -> tek SHORT ================== */

static void test_bouncy_press_and_release_single_short(void)
{
    pd_tick_t t = 0;
    event_counts_t c = {0};
    settle_released_at_boot(&t);

    /* Basma kenarında karışık zıplamalar, ardından kararlı basış */
    const bool press_seq[] = {
        true, false, true, true, false, true, false, false,
        true, true, true, true, true, true, /* PD_DEBOUNCE_SAMPLES = 6 kararlı basılı */
        true, true,
    };
    for (size_t i = 0; i < sizeof(press_seq) / sizeof(press_seq[0]); i++) {
        tally(&c, button_update(press_seq[i], t++));
    }
    TEST_ASSERT_EQUAL_INT(0, c.short_cnt);
    TEST_ASSERT_EQUAL_INT(0, c.long_cnt);
    TEST_ASSERT_EQUAL_INT(0, c.boot_cnt);

    /* Bırakma kenarında karışık zıplamalar, ardından kararlı bırakma */
    const bool release_seq[] = {
        false, true, false, false, true, false,
        false, false, false, false, false, /* 6. ardışık false -> tam burada BTN_SHORT */
    };
    for (size_t i = 0; i < sizeof(release_seq) / sizeof(release_seq[0]); i++) {
        button_event_t ev = button_update(release_seq[i], t++);
        if (i + 1 == sizeof(release_seq) / sizeof(release_seq[0])) {
            TEST_ASSERT_EQUAL_INT(BTN_SHORT, ev);
        } else {
            TEST_ASSERT_EQUAL_INT(BTN_NONE, ev);
        }
        tally(&c, ev);
    }

    /* Sonrasında bırakılmış kalınca başka olay yok */
    feed_const(false, 20, &t, &c);
    TEST_ASSERT_EQUAL_INT(1, c.short_cnt);
    TEST_ASSERT_EQUAL_INT(0, c.long_cnt);
    TEST_ASSERT_EQUAL_INT(0, c.boot_cnt);
}

/* ================== 50 kısa basış -> tam 50 SHORT ================== */

static void test_fifty_short_presses(void)
{
    pd_tick_t t = 0;
    event_counts_t c = {0};
    settle_released_at_boot(&t);

    for (int k = 0; k < 50; k++) {
        /* Basma zıplaması */
        tally(&c, button_update(true, t++));
        tally(&c, button_update(false, t++));
        /* Kararlı basılı (kısa süre: 10 tick = 50 ms) */
        feed_const(true, PD_DEBOUNCE_SAMPLES + 10, &t, &c);
        /* Bırakma zıplaması */
        tally(&c, button_update(false, t++));
        tally(&c, button_update(true, t++));
        /* Kararlı bırakılmış */
        feed_const(false, PD_DEBOUNCE_SAMPLES + 10, &t, &c);
    }

    TEST_ASSERT_EQUAL_INT(50, c.short_cnt);
    TEST_ASSERT_EQUAL_INT(0, c.long_cnt);
    TEST_ASSERT_EQUAL_INT(0, c.boot_cnt);
}

/* ================== 10 uzun basış -> tam 10 LONG ================== */

static void test_ten_long_presses(void)
{
    pd_tick_t t = 0;
    event_counts_t c = {0};
    settle_released_at_boot(&t);

    for (int k = 0; k < 10; k++) {
        /* Basma zıplaması */
        tally(&c, button_update(true, t++));
        tally(&c, button_update(false, t++));
        /* Kararlı basılı: LONG süresini aşacak kadar tut */
        feed_const(true, PD_DEBOUNCE_SAMPLES + PD_LONG_PRESS_TICKS + 25, &t, &c);
        /* Bırakma zıplaması ve kararlı bırakma */
        tally(&c, button_update(false, t++));
        tally(&c, button_update(true, t++));
        feed_const(false, PD_DEBOUNCE_SAMPLES + 15, &t, &c);
    }

    TEST_ASSERT_EQUAL_INT(0, c.short_cnt);
    TEST_ASSERT_EQUAL_INT(10, c.long_cnt);
    TEST_ASSERT_EQUAL_INT(0, c.boot_cnt);
}

/* ================== LONG tam zamanlama ================== */

static void test_long_press_exact_timing_and_no_short_on_release(void)
{
    pd_tick_t t = 100;
    settle_released_at_boot(&t);

    /* PD_DEBOUNCE_SAMPLES örnekle kararlı basışa geç */
    for (int i = 0; i < PD_DEBOUNCE_SAMPLES; i++) {
        TEST_ASSERT_EQUAL_INT(BTN_NONE, button_update(true, t++));
    }
    /* Son çağrıda (t - 1) kararlı basış başladı */

    /* PD_LONG_PRESS_TICKS - 1 tick boyunca LONG gelmemeli */
    for (int i = 1; i < PD_LONG_PRESS_TICKS; i++) {
        TEST_ASSERT_EQUAL_INT(BTN_NONE, button_update(true, t++));
    }

    /* Tam PD_LONG_PRESS_TICKS anında BTN_LONG gelmeli */
    TEST_ASSERT_EQUAL_INT(BTN_LONG, button_update(true, t++));

    /* Basılı tutmaya devam edince ikinci kez LONG gelmemeli */
    for (int i = 0; i < PD_LONG_PRESS_TICKS + 50; i++) {
        TEST_ASSERT_EQUAL_INT(BTN_NONE, button_update(true, t++));
    }

    /* Bırakınca SHORT gelmemeli */
    for (int i = 0; i < PD_DEBOUNCE_SAMPLES + 10; i++) {
        TEST_ASSERT_EQUAL_INT(BTN_NONE, button_update(false, t++));
    }
}

/* ================== Debounce sınırı ================== */

static void test_debounce_boundary_press(void)
{
    pd_tick_t t = 0;
    event_counts_t c = {0};
    settle_released_at_boot(&t);

    /* PD_DEBOUNCE_SAMPLES - 1 örneklik basış: kabul edilmez, olay yok */
    feed_const(true, PD_DEBOUNCE_SAMPLES - 1, &t, &c);
    feed_const(false, PD_DEBOUNCE_SAMPLES + 5, &t, &c);
    TEST_ASSERT_EQUAL_INT(0, c.short_cnt);
    TEST_ASSERT_EQUAL_INT(0, c.long_cnt);
    TEST_ASSERT_EQUAL_INT(0, c.boot_cnt);

    /* Tam PD_DEBOUNCE_SAMPLES örneklik basış: kabul edilir, bırakınca 1 SHORT */
    feed_const(true, PD_DEBOUNCE_SAMPLES, &t, &c);
    TEST_ASSERT_EQUAL_INT(0, c.short_cnt);
    feed_const(false, PD_DEBOUNCE_SAMPLES - 1, &t, &c);
    TEST_ASSERT_EQUAL_INT(0, c.short_cnt);
    TEST_ASSERT_EQUAL_INT(BTN_SHORT, button_update(false, t++));
}

static void test_debounce_boundary_release_glitch_does_not_cancel_long(void)
{
    pd_tick_t t = 0;
    settle_released_at_boot(&t);

    /* Kararlı basılıya geç */
    for (int i = 0; i < PD_DEBOUNCE_SAMPLES; i++) {
        TEST_ASSERT_EQUAL_INT(BTN_NONE, button_update(true, t++));
    }

    /* Ortada PD_DEBOUNCE_SAMPLES - 1 örneklik kısa kopma (zıplama): bırakma sayılmamalı */
    for (int i = 0; i < 50; i++) {
        TEST_ASSERT_EQUAL_INT(BTN_NONE, button_update(true, t++));
    }
    for (int i = 0; i < PD_DEBOUNCE_SAMPLES - 1; i++) {
        TEST_ASSERT_EQUAL_INT(BTN_NONE, button_update(false, t++));
    }
    /* Kalan tick'lerde basılı devam: tam PD_LONG_PRESS_TICKS anında LONG gelir */
    int remaining = PD_LONG_PRESS_TICKS - 50 - (PD_DEBOUNCE_SAMPLES - 1);
    for (int i = 1; i < remaining; i++) {
        TEST_ASSERT_EQUAL_INT(BTN_NONE, button_update(true, t++));
    }
    TEST_ASSERT_EQUAL_INT(BTN_LONG, button_update(true, t++));
}

/* ================== Açılışta basılı / bırakılmış ================== */

static void test_held_at_boot_suppresses_long_and_short(void)
{
    pd_tick_t t = 0;

    /* İlk PD_DEBOUNCE_SAMPLES - 1 örnekte henüz olay yok */
    for (int i = 0; i < PD_DEBOUNCE_SAMPLES - 1; i++) {
        TEST_ASSERT_EQUAL_INT(BTN_NONE, button_update(true, t++));
    }
    /* PD_DEBOUNCE_SAMPLES. örnekte tam bir kez BTN_HELD_AT_BOOT */
    TEST_ASSERT_EQUAL_INT(BTN_HELD_AT_BOOT, button_update(true, t++));

    /* Uzun süre basılı tutulsa da BTN_LONG üretmemeli */
    for (int i = 0; i < PD_LONG_PRESS_TICKS * 2; i++) {
        TEST_ASSERT_EQUAL_INT(BTN_NONE, button_update(true, t++));
    }

    /* Bırakılınca BTN_SHORT üretmemeli */
    for (int i = 0; i < PD_DEBOUNCE_SAMPLES + 10; i++) {
        TEST_ASSERT_EQUAL_INT(BTN_NONE, button_update(false, t++));
    }

    /* Sonraki normal basış artık normal BTN_SHORT üretmeli */
    event_counts_t c = {0};
    feed_const(true, PD_DEBOUNCE_SAMPLES + 5, &t, &c);
    feed_const(false, PD_DEBOUNCE_SAMPLES + 5, &t, &c);
    TEST_ASSERT_EQUAL_INT(1, c.short_cnt);
    TEST_ASSERT_EQUAL_INT(0, c.long_cnt);
    TEST_ASSERT_EQUAL_INT(0, c.boot_cnt);
}

static void test_released_at_boot_never_fires_held_at_boot(void)
{
    pd_tick_t t = 0;
    event_counts_t c = {0};

    /* Açılışta kısa bir basılı parazit, ardından kararlı bırakılmış */
    feed_const(true, PD_DEBOUNCE_SAMPLES - 1, &t, &c);
    feed_const(false, PD_DEBOUNCE_SAMPLES + 5, &t, &c);
    TEST_ASSERT_EQUAL_INT(0, c.boot_cnt);
    TEST_ASSERT_EQUAL_INT(0, c.short_cnt);
    TEST_ASSERT_EQUAL_INT(0, c.long_cnt);

    /* Sonrasında normal basış -> SHORT, HELD_AT_BOOT değil */
    feed_const(true, PD_DEBOUNCE_SAMPLES + 2, &t, &c);
    feed_const(false, PD_DEBOUNCE_SAMPLES, &t, &c);
    TEST_ASSERT_EQUAL_INT(1, c.short_cnt);
    TEST_ASSERT_EQUAL_INT(0, c.boot_cnt);
}

/* ================== Tick sayacı başa dönerken LONG ================== */

static void test_long_press_across_tick_wraparound(void)
{
    /* Basış kararlı hale geldiğinde sayaç UINT32_MAX'a 50 tick kala olsun */
    pd_tick_t t = (pd_tick_t)(UINT32_MAX - 50u - (pd_tick_t)(2 * PD_DEBOUNCE_SAMPLES) + 1u);
    settle_released_at_boot(&t);

    for (int i = 0; i < PD_DEBOUNCE_SAMPLES; i++) {
        TEST_ASSERT_EQUAL_INT(BTN_NONE, button_update(true, t++));
    }
    /* Şu an t == UINT32_MAX - 49; press_start == UINT32_MAX - 50 */

    for (int i = 1; i < PD_LONG_PRESS_TICKS; i++) {
        TEST_ASSERT_EQUAL_INT(BTN_NONE, button_update(true, t++));
    }
    /* Sayaç 0'ı geçti; tam PD_LONG_PRESS_TICKS farkında BTN_LONG */
    TEST_ASSERT_EQUAL_INT(BTN_LONG, button_update(true, t++));

    /* Bırakınca SHORT yok */
    for (int i = 0; i < PD_DEBOUNCE_SAMPLES + 5; i++) {
        TEST_ASSERT_EQUAL_INT(BTN_NONE, button_update(false, t++));
    }
}

/* ================== button_reset sonrası temiz başlangıç ================== */

static void test_reset_clears_state(void)
{
    pd_tick_t t = 0;
    settle_released_at_boot(&t);

    /* Basışın ortasındayken sıfırla */
    for (int i = 0; i < PD_DEBOUNCE_SAMPLES + 20; i++) {
        TEST_ASSERT_EQUAL_INT(BTN_NONE, button_update(true, t++));
    }

    button_reset();

    /* Sıfırlama sonrası bırakılmış gelirse önceki basıştan SHORT çıkmamalı */
    for (int i = 0; i < PD_DEBOUNCE_SAMPLES + 10; i++) {
        TEST_ASSERT_EQUAL_INT(BTN_NONE, button_update(false, t++));
    }

    /* Tekrar sıfırla ve bu kez basılı başla -> BTN_HELD_AT_BOOT gelmeli */
    button_reset();
    for (int i = 0; i < PD_DEBOUNCE_SAMPLES - 1; i++) {
        TEST_ASSERT_EQUAL_INT(BTN_NONE, button_update(true, t++));
    }
    TEST_ASSERT_EQUAL_INT(BTN_HELD_AT_BOOT, button_update(true, t++));
}

/* ================== 1 s sınırında bırakma (SHORT vs LONG) ================== */

static void test_short_press_just_below_long_threshold(void)
{
    pd_tick_t t = 0;
    settle_released_at_boot(&t);

    /* 1) Bırakma tam PD_LONG_PRESS_TICKS - 1 anında tamamlansın -> yalnızca SHORT */
    for (int i = 0; i < PD_DEBOUNCE_SAMPLES; i++) {
        TEST_ASSERT_EQUAL_INT(BTN_NONE, button_update(true, t++));
    }
    int hold_before_release = PD_LONG_PRESS_TICKS - 1 - PD_DEBOUNCE_SAMPLES;
    for (int i = 0; i < hold_before_release; i++) {
        TEST_ASSERT_EQUAL_INT(BTN_NONE, button_update(true, t++));
    }
    for (int i = 0; i < PD_DEBOUNCE_SAMPLES - 1; i++) {
        TEST_ASSERT_EQUAL_INT(BTN_NONE, button_update(false, t++));
    }
    TEST_ASSERT_EQUAL_INT(BTN_SHORT, button_update(false, t++));
    for (int i = 0; i < 20; i++) {
        TEST_ASSERT_EQUAL_INT(BTN_NONE, button_update(false, t++));
    }

    /* 2) Bırakma tam PD_LONG_PRESS_TICKS anında tamamlansın -> yalnızca SHORT, LONG yok */
    for (int i = 0; i < PD_DEBOUNCE_SAMPLES; i++) {
        TEST_ASSERT_EQUAL_INT(BTN_NONE, button_update(true, t++));
    }
    int hold_exact = PD_LONG_PRESS_TICKS - PD_DEBOUNCE_SAMPLES;
    for (int i = 0; i < hold_exact; i++) {
        TEST_ASSERT_EQUAL_INT(BTN_NONE, button_update(true, t++));
    }
    for (int i = 0; i < PD_DEBOUNCE_SAMPLES - 1; i++) {
        TEST_ASSERT_EQUAL_INT(BTN_NONE, button_update(false, t++));
    }
    TEST_ASSERT_EQUAL_INT(BTN_SHORT, button_update(false, t++));
    for (int i = 0; i < 20; i++) {
        TEST_ASSERT_EQUAL_INT(BTN_NONE, button_update(false, t++));
    }
}

static void test_release_debounce_crossing_long_threshold_single_event(void)
{
    pd_tick_t t = 0;
    event_counts_t c = {0};
    settle_released_at_boot(&t);

    /* Kararlı basılıya geç */
    feed_const(true, PD_DEBOUNCE_SAMPLES, &t, &c);
    /* PD_LONG_PRESS_TICKS - 2 tick basılı tut, sonra bırakmaya başla:
     * bırakma debounce'u (6 tick) 1 s eşiğini geçer -> tam 1 LONG, 0 SHORT */
    feed_const(true, PD_LONG_PRESS_TICKS - 2, &t, &c);
    TEST_ASSERT_EQUAL_INT(0, c.long_cnt);
    TEST_ASSERT_EQUAL_INT(0, c.short_cnt);

    feed_const(false, PD_DEBOUNCE_SAMPLES + 20, &t, &c);
    TEST_ASSERT_EQUAL_INT(1, c.long_cnt);
    TEST_ASSERT_EQUAL_INT(0, c.short_cnt);
    TEST_ASSERT_EQUAL_INT(0, c.boot_cnt);
}

/* ================== Açılışta zıplamalı basılı + bastırma sırasında kopma ================== */

static void test_held_at_boot_with_bounce_and_release_glitch(void)
{
    pd_tick_t t = 0;
    event_counts_t c = {0};

    /* Açılışta kısa bırakılmış parazit, ardından kararlı basılı -> 1 HELD_AT_BOOT */
    feed_const(false, PD_DEBOUNCE_SAMPLES - 1, &t, &c);
    TEST_ASSERT_EQUAL_INT(0, c.boot_cnt);
    feed_const(true, PD_DEBOUNCE_SAMPLES - 1, &t, &c);
    TEST_ASSERT_EQUAL_INT(0, c.boot_cnt);
    TEST_ASSERT_EQUAL_INT(BTN_HELD_AT_BOOT, button_update(true, t++));

    /* Bastırma aktifken kısa bırakma zıplaması bastırmayı bozmamalı */
    feed_const(false, PD_DEBOUNCE_SAMPLES - 1, &t, &c);
    feed_const(true, PD_LONG_PRESS_TICKS + 20, &t, &c);
    TEST_ASSERT_EQUAL_INT(0, c.long_cnt);
    TEST_ASSERT_EQUAL_INT(0, c.short_cnt);

    /* Gerçek bırakma SHORT üretmez */
    feed_const(false, PD_DEBOUNCE_SAMPLES + 5, &t, &c);
    TEST_ASSERT_EQUAL_INT(0, c.short_cnt);
    TEST_ASSERT_EQUAL_INT(0, c.long_cnt);

    /* Sonrasında normal uzun basış -> tam 1 LONG */
    feed_const(true, PD_DEBOUNCE_SAMPLES + PD_LONG_PRESS_TICKS + 5, &t, &c);
    feed_const(false, PD_DEBOUNCE_SAMPLES + 5, &t, &c);
    TEST_ASSERT_EQUAL_INT(1, c.long_cnt);
    TEST_ASSERT_EQUAL_INT(0, c.short_cnt);
    TEST_ASSERT_EQUAL_INT(0, c.boot_cnt);
}

/* ================== Arada boşluk olmadan ardışık iki kısa basış ================== */

static void test_back_to_back_short_presses_no_idle_gap(void)
{
    pd_tick_t t = 0;
    event_counts_t c = {0};
    settle_released_at_boot(&t);

    /* 1. basış ve bırakma (tam 6 false'ta SHORT) */
    feed_const(true, PD_DEBOUNCE_SAMPLES, &t, &c);
    feed_const(false, PD_DEBOUNCE_SAMPLES, &t, &c);
    TEST_ASSERT_EQUAL_INT(1, c.short_cnt);

    /* Arada hiç ekstra false olmadan hemen 2. basış ve bırakma */
    feed_const(true, PD_DEBOUNCE_SAMPLES, &t, &c);
    feed_const(false, PD_DEBOUNCE_SAMPLES, &t, &c);
    TEST_ASSERT_EQUAL_INT(2, c.short_cnt);

    /* Sonrasında fazladan olay yok */
    feed_const(false, 20, &t, &c);
    TEST_ASSERT_EQUAL_INT(2, c.short_cnt);
    TEST_ASSERT_EQUAL_INT(0, c.long_cnt);
    TEST_ASSERT_EQUAL_INT(0, c.boot_cnt);
}

int main(void)
{
    UNITY_BEGIN();
    RUN_TEST(test_bouncy_press_and_release_single_short);
    RUN_TEST(test_fifty_short_presses);
    RUN_TEST(test_ten_long_presses);
    RUN_TEST(test_long_press_exact_timing_and_no_short_on_release);
    RUN_TEST(test_debounce_boundary_press);
    RUN_TEST(test_debounce_boundary_release_glitch_does_not_cancel_long);
    RUN_TEST(test_held_at_boot_suppresses_long_and_short);
    RUN_TEST(test_released_at_boot_never_fires_held_at_boot);
    RUN_TEST(test_long_press_across_tick_wraparound);
    RUN_TEST(test_reset_clears_state);
    RUN_TEST(test_short_press_just_below_long_threshold);
    RUN_TEST(test_release_debounce_crossing_long_threshold_single_event);
    RUN_TEST(test_held_at_boot_with_bounce_and_release_glitch);
    RUN_TEST(test_back_to_back_short_presses_no_idle_gap);
    return UNITY_END();
}

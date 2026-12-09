/*
 * feedback_player.c - LED ve buzzer desen oynatıcısı (yol haritası 6.2)
 */
#include "feedback_player.h"

#include <stddef.h>

#include "app_config.h"

/* Kalan LED sürelerinin negatif olmaması için derleme zamanı kontrolleri */
#if PD_ABILITY_LED_TICKS < PD_FB_WEB_TONE_TICKS
#error "feedback_player: PD_ABILITY_LED_TICKS, PD_FB_WEB_TONE_TICKS'ten küçük olamaz"
#endif
#if PD_ABILITY_LED_TICKS < (2 * PD_FB_ICE_STEP_TICKS)
#error "feedback_player: PD_ABILITY_LED_TICKS, 2 * PD_FB_ICE_STEP_TICKS'ten küçük olamaz"
#endif
#if PD_ABILITY_LED_TICKS != (4 * PD_FB_FIRE_STEP_TICKS)
#error "feedback_player: 4 * PD_FB_FIRE_STEP_TICKS, PD_ABILITY_LED_TICKS'e eşit olmalı"
#endif
#if PD_ABILITY_LED_TICKS < (2 * PD_FB_CAL_OK_STEP_TICKS)
#error "feedback_player: PD_ABILITY_LED_TICKS, 2 * PD_FB_CAL_OK_STEP_TICKS'ten küçük olamaz"
#endif
#if PD_FB_FAULT_LED_TICKS < (5 * PD_FB_FAULT_STEP_TICKS)
#error "feedback_player: PD_FB_FAULT_LED_TICKS, 5 * PD_FB_FAULT_STEP_TICKS'ten küçük olamaz"
#endif

/* Öncelik seviyeleri (yüksek sayı = yüksek öncelik) */
enum {
    PRIO_NONE    = 0,
    PRIO_BOOT    = 1,
    PRIO_SENS    = 2,
    PRIO_ABILITY = 3,
    PRIO_CAL     = 4,
    PRIO_FAULT   = 5,
};

typedef struct {
    uint8_t led_mask;        /* bit maskesi, FB_LED_* */
    uint16_t tone_hz;        /* Hz, 0 = sessiz */
    uint16_t duration_ticks; /* tick (1 tick = 5 ms) */
} fb_step_t;

typedef struct {
    uint8_t priority;        /* PRIO_* */
    uint8_t step_count;      /* adet */
    const fb_step_t *steps;  /* adım dizisi */
} fb_pattern_t;

#define ARRAY_LEN(a) ((uint8_t)(sizeof(a) / sizeof((a)[0])))

/* ---------------- Desen adım tabloları ---------------- */

/* WEB: yeşil LED 300 ms; tek 2 kHz ötüş 80 ms (öneri Bölüm 9) */
static const fb_step_t s_steps_web[] = {
    { FB_LED_WEB, PD_FB_WEB_HZ, PD_FB_WEB_TONE_TICKS },
    { FB_LED_WEB, 0,            PD_ABILITY_LED_TICKS - PD_FB_WEB_TONE_TICKS },
};

/* ICE: mavi LED 300 ms; yükselen 1.2 kHz -> 2.4 kHz, 2 x 100 ms (öneri Bölüm 9) */
static const fb_step_t s_steps_ice[] = {
    { FB_LED_ICE, PD_FB_ICE_HZ_1, PD_FB_ICE_STEP_TICKS },
    { FB_LED_ICE, PD_FB_ICE_HZ_2, PD_FB_ICE_STEP_TICKS },
    { FB_LED_ICE, 0,              PD_ABILITY_LED_TICKS - (2 * PD_FB_ICE_STEP_TICKS) },
};

/* FIRE: kırmızı LED 300 ms; düşen 4 basamak 1.5 -> 1.2 -> 1.0 -> 0.5 kHz, 4 x 75 ms (öneri Bölüm 9) */
static const fb_step_t s_steps_fire[] = {
    { FB_LED_FIRE, PD_FB_FIRE_HZ_1, PD_FB_FIRE_STEP_TICKS },
    { FB_LED_FIRE, PD_FB_FIRE_HZ_2, PD_FB_FIRE_STEP_TICKS },
    { FB_LED_FIRE, PD_FB_FIRE_HZ_3, PD_FB_FIRE_STEP_TICKS },
    { FB_LED_FIRE, PD_FB_FIRE_HZ_4, PD_FB_FIRE_STEP_TICKS },
};

/* SENS_LOW: 1 kısa 1 kHz bip (60 ms), LED yok */
static const fb_step_t s_steps_sens_low[] = {
    { FB_LED_NONE, PD_FB_SENS_HZ, PD_FB_SENS_BEEP_TICKS },
};

/* SENS_MED: 2 kısa 1 kHz bip (60 ms bip, 60 ms ara), LED yok */
static const fb_step_t s_steps_sens_med[] = {
    { FB_LED_NONE, PD_FB_SENS_HZ, PD_FB_SENS_BEEP_TICKS },
    { FB_LED_NONE, 0,             PD_FB_SENS_BEEP_TICKS },
    { FB_LED_NONE, PD_FB_SENS_HZ, PD_FB_SENS_BEEP_TICKS },
};

/* SENS_HIGH: 3 kısa 1 kHz bip (60 ms bip, 60 ms ara), LED yok */
static const fb_step_t s_steps_sens_high[] = {
    { FB_LED_NONE, PD_FB_SENS_HZ, PD_FB_SENS_BEEP_TICKS },
    { FB_LED_NONE, 0,             PD_FB_SENS_BEEP_TICKS },
    { FB_LED_NONE, PD_FB_SENS_HZ, PD_FB_SENS_BEEP_TICKS },
    { FB_LED_NONE, 0,             PD_FB_SENS_BEEP_TICKS },
    { FB_LED_NONE, PD_FB_SENS_HZ, PD_FB_SENS_BEEP_TICKS },
};

/* CAL_START: 500 Hz 200 ms tek uzun bip, mavi LED bip boyunca */
static const fb_step_t s_steps_cal_start[] = {
    { FB_LED_ICE, PD_FB_CAL_START_HZ, PD_FB_CAL_START_TICKS },
};

/* CAL_OK: 1 kHz -> 2 kHz iki kısa bip (2 x 80 ms), yeşil LED 300 ms */
static const fb_step_t s_steps_cal_ok[] = {
    { FB_LED_WEB, PD_FB_CAL_OK_HZ_1, PD_FB_CAL_OK_STEP_TICKS },
    { FB_LED_WEB, PD_FB_CAL_OK_HZ_2, PD_FB_CAL_OK_STEP_TICKS },
    { FB_LED_WEB, 0,                 PD_ABILITY_LED_TICKS - (2 * PD_FB_CAL_OK_STEP_TICKS) },
};

/* CAL_FAIL: iki pes 500 Hz bip (100 ms, ara 100 ms), kırmızı LED 300 ms */
static const fb_step_t s_steps_cal_fail[] = {
    { FB_LED_FIRE, PD_FB_CAL_FAIL_HZ, PD_FB_CAL_FAIL_STEP_TICKS },
    { FB_LED_FIRE, 0,                 PD_FB_CAL_FAIL_STEP_TICKS },
    { FB_LED_FIRE, PD_FB_CAL_FAIL_HZ, PD_FB_CAL_FAIL_STEP_TICKS },
};

/*
 * BOOT: sırayla üç büyü LED'i (3 x 50 ms = 150 ms lamba testi) + ilk adımda 1.5 kHz 50 ms bip.
 * Sıralı yakma, öneri akım bütçesindeki "aynı anda tek büyü LED'i" kuralını açılışta da korur.
 */
static const fb_step_t s_steps_boot[] = {
    { FB_LED_WEB,  PD_FB_BOOT_HZ, PD_FB_BOOT_STEP_TICKS },
    { FB_LED_ICE,  0,             PD_FB_BOOT_STEP_TICKS },
    { FB_LED_FIRE, 0,             PD_FB_BOOT_STEP_TICKS },
};

/* FAULT: sarı LED 500 ms + üç pes 500 Hz bip (80 ms bip, 80 ms ara) */
static const fb_step_t s_steps_fault[] = {
    { FB_LED_FAULT, PD_FB_FAULT_HZ, PD_FB_FAULT_STEP_TICKS },
    { FB_LED_FAULT, 0,              PD_FB_FAULT_STEP_TICKS },
    { FB_LED_FAULT, PD_FB_FAULT_HZ, PD_FB_FAULT_STEP_TICKS },
    { FB_LED_FAULT, 0,              PD_FB_FAULT_STEP_TICKS },
    { FB_LED_FAULT, PD_FB_FAULT_HZ, PD_FB_FAULT_STEP_TICKS },
    { FB_LED_FAULT, 0,              PD_FB_FAULT_LED_TICKS - (5 * PD_FB_FAULT_STEP_TICKS) },
};

/* pattern_id_t ile indekslenen desen tablosu */
static const fb_pattern_t s_patterns[PAT_COUNT] = {
    [PAT_NONE]      = { PRIO_NONE,    0,                           NULL },
    [PAT_WEB]       = { PRIO_ABILITY, ARRAY_LEN(s_steps_web),      s_steps_web },
    [PAT_ICE]       = { PRIO_ABILITY, ARRAY_LEN(s_steps_ice),      s_steps_ice },
    [PAT_FIRE]      = { PRIO_ABILITY, ARRAY_LEN(s_steps_fire),     s_steps_fire },
    [PAT_SENS_LOW]  = { PRIO_SENS,    ARRAY_LEN(s_steps_sens_low), s_steps_sens_low },
    [PAT_SENS_MED]  = { PRIO_SENS,    ARRAY_LEN(s_steps_sens_med), s_steps_sens_med },
    [PAT_SENS_HIGH] = { PRIO_SENS,    ARRAY_LEN(s_steps_sens_high), s_steps_sens_high },
    [PAT_CAL_START] = { PRIO_CAL,     ARRAY_LEN(s_steps_cal_start), s_steps_cal_start },
    [PAT_CAL_OK]    = { PRIO_CAL,     ARRAY_LEN(s_steps_cal_ok),   s_steps_cal_ok },
    [PAT_CAL_FAIL]  = { PRIO_CAL,     ARRAY_LEN(s_steps_cal_fail), s_steps_cal_fail },
    [PAT_BOOT]      = { PRIO_BOOT,    ARRAY_LEN(s_steps_boot),     s_steps_boot },
    [PAT_FAULT]     = { PRIO_FAULT,   ARRAY_LEN(s_steps_fault),    s_steps_fault },
};

/* ---------------- Modül durumu ---------------- */

static pattern_id_t s_active;  /* şu an oynayan desen (PAT_NONE = boşta) */
static pd_tick_t s_start_tick; /* aktif desenin başladığı an, tick */
static uint8_t s_prev_led;     /* son feedback_update çağrısındaki LED maskesi */
static uint16_t s_prev_hz;     /* son feedback_update çağrısındaki frekans, Hz */

static pd_tick_t pattern_total_ticks(pattern_id_t p)
{
    const fb_pattern_t *pat = &s_patterns[p];
    pd_tick_t total = 0;
    for (uint8_t i = 0; i < pat->step_count; i++) {
        total += pat->steps[i].duration_ticks;
    }
    return total;
}

void feedback_reset(void)
{
    s_active = PAT_NONE;
    s_start_tick = 0;
    s_prev_led = FB_LED_NONE;
    s_prev_hz = 0;
}

void feedback_play(pattern_id_t p, pd_tick_t now)
{
    if (p == PAT_NONE) {
        s_active = PAT_NONE;
        return;
    }

    if ((unsigned)p >= (unsigned)PAT_COUNT) {
        return;
    }

    /* Önceki desen süresi dolduysa (update henüz çağrılmadıysa) boşta say */
    if (s_active != PAT_NONE) {
        pd_tick_t elapsed = (pd_tick_t)(now - s_start_tick);
        if (elapsed >= pattern_total_ticks(s_active)) {
            s_active = PAT_NONE;
        }
    }

    /* Boştaysa ya da yeni desen >= mevcut öncelikliyse başlat / kes */
    if (s_active == PAT_NONE || s_patterns[p].priority >= s_patterns[s_active].priority) {
        s_active = p;
        s_start_tick = now;
    }
}

void feedback_update(pd_tick_t now, fb_output_t *out)
{
    uint8_t led = FB_LED_NONE;
    uint16_t hz = 0;

    if (s_active != PAT_NONE) {
        const fb_pattern_t *pat = &s_patterns[s_active];
        pd_tick_t elapsed = (pd_tick_t)(now - s_start_tick);
        pd_tick_t acc = 0;
        bool found = false;

        for (uint8_t i = 0; i < pat->step_count; i++) {
            acc += pat->steps[i].duration_ticks;
            if (elapsed < acc) {
                led = pat->steps[i].led_mask;
                hz = pat->steps[i].tone_hz;
                found = true;
                break;
            }
        }

        if (!found) {
            s_active = PAT_NONE;
            led = FB_LED_NONE;
            hz = 0;
        }
    }

    bool changed = (led != s_prev_led) || (hz != s_prev_hz);
    s_prev_led = led;
    s_prev_hz = hz;

    if (out != NULL) {
        out->led_mask = led;
        out->tone_hz = hz;
        out->changed = changed;
    }
}

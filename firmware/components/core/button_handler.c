/*
 * button_handler.c - buton debounce ve kısa/uzun/açılış basışı (yol haritası 6.1)
 */
#include "button_handler.h"

#include <stdint.h>

#include "app_config.h"

static bool s_boot_resolved;  /* ilk kararlı seviye belirlendi mi */
static bool s_stable_pressed; /* son kabul edilen kararlı seviye (true = basılı) */
static bool s_cand_level;     /* açılışta sayılan aday seviye */
static uint8_t s_cand_count;  /* ardışık aynı örnek sayacı, adet */
static pd_tick_t s_press_start; /* kararlı basışın başladığı an, tick */
static bool s_long_fired;     /* bu basış için BTN_LONG zaten üretildi mi */
static bool s_suppressed;     /* açılış basışı: bırakılana kadar SHORT/LONG bastırılır */

void button_reset(void)
{
    s_boot_resolved = false;
    s_stable_pressed = false;
    s_cand_level = false;
    s_cand_count = 0;
    s_press_start = 0;
    s_long_fired = false;
    s_suppressed = false;
}

button_event_t button_update(bool pressed, pd_tick_t now)
{
    /* 1) Açılış aşaması: ilk kararlı seviyeyi belirle */
    if (!s_boot_resolved) {
        if (s_cand_count == 0 || pressed != s_cand_level) {
            s_cand_level = pressed;
            s_cand_count = 1;
        } else {
            s_cand_count++;
        }

        if (s_cand_count < PD_DEBOUNCE_SAMPLES) {
            return BTN_NONE;
        }

        s_boot_resolved = true;
        s_stable_pressed = s_cand_level;
        s_cand_count = 0;
        if (s_stable_pressed) {
            s_suppressed = true;
            return BTN_HELD_AT_BOOT;
        }
        return BTN_NONE;
    }

    /* 2) Normal çalışma: mevcut kararlı seviyeden farklı örnekleri say */
    if (pressed == s_stable_pressed) {
        s_cand_count = 0;
    } else {
        s_cand_count++;
        if (s_cand_count >= PD_DEBOUNCE_SAMPLES) {
            s_cand_count = 0;
            if (pressed) {
                /* Bırakılmış -> kararlı basılı */
                s_stable_pressed = true;
                s_press_start = now;
                s_long_fired = false;
                s_suppressed = false;
                return BTN_NONE;
            } else {
                /* Basılı -> kararlı bırakılmış */
                bool was_suppressed = s_suppressed;
                bool was_long = s_long_fired;
                s_stable_pressed = false;
                s_suppressed = false;
                s_long_fired = false;
                if (!was_suppressed && !was_long) {
                    return BTN_SHORT;
                }
                return BTN_NONE;
            }
        }
    }

    /* 3) Hâlâ kararlı basılıysa uzun basış süresini kontrol et */
    if (s_stable_pressed && !s_suppressed && !s_long_fired) {
        if ((pd_tick_t)(now - s_press_start) >= (pd_tick_t)PD_LONG_PRESS_TICKS) {
            s_long_fired = true;
            return BTN_LONG;
        }
    }

    return BTN_NONE;
}

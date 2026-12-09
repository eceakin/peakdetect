/*
 * svc_feedback.c - LED ve buzzer geri bildirim servisi (bkz. svc_feedback.h)
 *
 * Örnekleme yolunda çalışır: bekleme yok, yazdırma yok.
 */
#include "svc_feedback.h"

#include "buzzer.h"
#include "feedback_player.h"
#include "led.h"

esp_err_t svc_feedback_init(void)
{
    led_init();
    const esp_err_t err = buzzer_init();
    if (err != ESP_OK) {
        return err;
    }
    feedback_reset();
    return ESP_OK;
}

void svc_feedback_play(pattern_id_t pattern, pd_tick_t now)
{
    feedback_play(pattern, now);
}

void svc_feedback_tick(pd_tick_t now)
{
    fb_output_t out;
    feedback_update(now, &out);
    if (!out.changed) {
        return; /* çıkış değişmediyse sürücülere hiç yazılmaz */
    }

    led_set(LED_WEB,  (out.led_mask & FB_LED_WEB)   != 0u);
    led_set(LED_ICE,  (out.led_mask & FB_LED_ICE)   != 0u);
    led_set(LED_FIRE, (out.led_mask & FB_LED_FIRE)  != 0u);
    led_set(LED_ERR,  (out.led_mask & FB_LED_FAULT) != 0u);

    if (out.tone_hz == 0u) {
        buzzer_stop();
    } else {
        (void)buzzer_tone(out.tone_hz);
    }
}

/*
 * svc_feedback.h - LED ve buzzer geri bildirim servisi (yol haritası 6.2)
 *
 * Desen tabloları, öncelik ve zamanlama tamamen core/feedback_player'dadır.
 * Bu servis yalnızca:
 *   - led ve buzzer sürücülerini kurar,
 *   - core'un ürettiği mantıksal LED maskesini (FB_LED_*) led_set() ile donanım LED'lerine
 *     (FB_LED_WEB -> LED_WEB yeşil, ICE -> LED_ICE mavi, FIRE -> LED_FIRE kırmızı,
 *     FAULT -> LED_ERR sarı) ve tone_hz'i buzzer_tone() / buzzer_stop()'a yazar.
 *   - Çıkışın değişmediği tick'lerde sürücülere hiç dokunmaz.
 */
#ifndef SVC_FEEDBACK_H
#define SVC_FEEDBACK_H

#include "esp_err.h"

#include "pd_types.h"

/* LED ve buzzer sürücülerini başlatır (sönük ve sessiz), core feedback_player'ı sıfırlar.
 * Hata: buzzer_init() hatası aynen döner. */
esp_err_t svc_feedback_init(void);

/* Yeni desen oynatma isteği gönderir (öncelik ve kesme kuralları core'dadır).
 * pattern: desen kimliği (PAT_NONE aktif deseni durdurur).
 * now:     güncel zaman, tick (1 tick = 5 ms). */
void svc_feedback_play(pattern_id_t pattern, pd_tick_t now);

/* Her 5 ms tick'te (200 Hz) çağrılır; yalnızca çıkış değiştiyse LED ve buzzer sürücülerine yazar.
 * now: güncel zaman, tick (1 tick = 5 ms). */
void svc_feedback_tick(pd_tick_t now);

#endif /* SVC_FEEDBACK_H */

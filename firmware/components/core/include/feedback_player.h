/*
 * feedback_player.h - LED ve buzzer desen oynatıcısı (yol haritası 6.2)
 *
 * Saf mantık modülüdür: donanıma ve saate dokunmaz, zaman `now` (tick) olarak gelir.
 * Core pin bilmez; LED çıkışı mantıksal bit maskesidir (FB_LED_*). Bit maskesini
 * GPIO pinlerine ve frekansı LEDC sürücüsüne çevirmek ince servis katmanının işidir.
 *
 * Öncelik sırası (yüksekten düşüğe):
 *   FAULT > CAL_* > büyü (WEB / ICE / FIRE) > SENS_* > BOOT
 *
 * Kesme kuralları:
 *   - Çalan desenle aynı ya da daha yüksek öncelikli istek eskisini keser ve baştan başlar.
 *   - Daha düşük öncelikli istek yok sayılır (kuyruk yoktur).
 *   - PAT_NONE oynatma isteği çalan deseni hemen durdurur.
 *   - Desen bittiğinde çıkış sönük/sessiz olur (led_mask = 0, tone_hz = 0).
 *
 * Durum modül içinde static tutulur; testler arasında feedback_reset() çağrılır.
 */
#ifndef FEEDBACK_PLAYER_H
#define FEEDBACK_PLAYER_H

#include <stdbool.h>
#include <stdint.h>

#include "pd_types.h"

/* Mantıksal LED bit maskeleri (pin karşılıkları servis/sürücü katmanındadır) */
#define FB_LED_NONE  0x00u      /* tüm LED'ler sönük */
#define FB_LED_WEB   (1u << 0)  /* yeşil LED (Web Shot) */
#define FB_LED_ICE   (1u << 1)  /* mavi LED (Ice Shield) */
#define FB_LED_FIRE  (1u << 2)  /* kırmızı LED (Fireball) */
#define FB_LED_FAULT (1u << 3)  /* sarı LED (hata uyarısı) */

/* Büyü LED'lerinin ortak maskesi (aynı anda en fazla biri yanık olur) */
#define FB_LED_ABILITY_MASK (FB_LED_WEB | FB_LED_ICE | FB_LED_FIRE)

/* Her 5 ms tick'te servis katmanına verilen hedef çıkış */
typedef struct {
    uint8_t led_mask;  /* bit maskesi, FB_LED_* (0 = tümü sönük) */
    uint16_t tone_hz;  /* Hz, 0 = buzzer sessiz */
    bool changed;      /* önceki feedback_update çağrısından beri çıkış değişti mi */
} fb_output_t;

/* Modül durumunu sıfırlar: aktif desen yok, önceki çıkış sönük/sessiz. */
void feedback_reset(void);

/*
 * Yeni bir desen çalma isteği gönderir.
 * p:   desen kimliği (PAT_NONE çalan deseni durdurur; geçersiz değerler yok sayılır).
 * now: isteğin yapıldığı zaman, tick (1 tick = 5 ms; işaretsiz sarma güvenlidir).
 *
 * Aynı tick içinde çağrılan feedback_update() ilk adımı hemen döndürür.
 */
void feedback_play(pattern_id_t p, pd_tick_t now);

/*
 * Her 5 ms tick'te bir çağrılır; o anki LED maskesini ve buzzer frekansını hesaplar.
 * now: güncel zaman, tick (kaçıran tick'ler deseni uzatmaz, doğru adıma atlar).
 * out: hedef çıkış ve değişim bayrağı (NULL ise yalnızca iç durum güncellenir).
 */
void feedback_update(pd_tick_t now, fb_output_t *out);

#endif /* FEEDBACK_PLAYER_H */

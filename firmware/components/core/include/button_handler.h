/*
 * button_handler.h - buton debounce ve kısa/uzun/açılış basışı algılama (yol haritası 6.1)
 *
 * Saf mantık modülüdür: donanıma ve saate dokunmaz, zaman `now` (tick) olarak gelir.
 * Girdi `pressed` aktif-yüksek mantıksal basış durumudur (true = basılı); GPIO4'ün
 * aktif-düşük pin seviyesinden çevrilmesi ince servis katmanının işidir.
 *
 * Kurallar:
 *   - Debounce: bir seviye PD_DEBOUNCE_SAMPLES (6 x 5 ms = 30 ms) ardışık örnek
 *     aynı kalınca kararlı kabul edilir. Daha kısa zıplamalar olay üretmez.
 *   - BTN_HELD_AT_BOOT: button_reset() sonrası ilk kararlı seviye "basılı" ise
 *     bir kez üretilir. O basışın sürdürülmesi BTN_LONG, bırakılması BTN_SHORT üretmez.
 *     İlk kararlı seviye "bırakılmış" ise bu olay hiç üretilmez.
 *   - BTN_LONG: kararlı basış süresi PD_LONG_PRESS_TICKS'e (1 s) ulaşınca, buton
 *     hâlâ basılıyken bir kez üretilir. Sonraki bırakma BTN_SHORT üretmez.
 *   - BTN_SHORT: kararlı basış PD_LONG_PRESS_TICKS'ten önce bırakılırsa, bırakma
 *     kararlı hale geldiği anda bir kez üretilir.
 *
 * Durum modül içinde static tutulur; testler arasında button_reset() çağrılır.
 */
#ifndef BUTTON_HANDLER_H
#define BUTTON_HANDLER_H

#include <stdbool.h>

#include "pd_types.h"

/* Modül durumunu sıfırlar (açılış seviyesi henüz belirlenmemiş duruma döner). */
void button_reset(void);

/*
 * Her 5 ms tick'te bir çağrılır.
 * pressed: bu tick'te buton basılı mı (true = basılı, aktif-düşük çevirme çağıranın işi).
 * now:     güncel zaman, tick (1 tick = 5 ms; işaretsiz sarma güvenlidir).
 * Dönüş:   bu tick'te üretilen olay, yoksa BTN_NONE.
 */
button_event_t button_update(bool pressed, pd_tick_t now);

#endif /* BUTTON_HANDLER_H */

/*
 * svc_button.h - Buton servisi: drivers/button -> core/button_handler ince katmanı (yol haritası 6.1)
 *
 * Karar veren mantık (debounce, kısa/uzun/açılış basışı) tamamen core/button_handler'dadır.
 * Bu servis yalnızca:
 *   - button_init(false) ile ürün kipini kurar (5.7 D4: ISR yalnızca kenar bayrağı kaldırır),
 *   - her 5 ms tick'te kenar bayrağını temizleyip sayar, pin seviyesini core'a aktarır.
 *
 * Aktif-düşük çevirme (PD_BUTTON_PRESSED_LEVEL = 0) yalnızca drivers/button.c'deki
 * button_is_pressed() içinde yapılır; bu servis ve core mantıksal seviye (true = basılı) görür.
 *
 * svc_button_init(), buton kesmesinin bağlanacağı çekirdeğe sabitlenmiş görevden çağrılmalıdır
 * (ürün firmware'inde sampling_task, çekirdek 1).
 */
#ifndef SVC_BUTTON_H
#define SVC_BUTTON_H

#include <stdint.h>

#include "esp_err.h"

#include "pd_types.h"

/* Buton sürücüsünü ürün kipinde (kenar kaydı kapalı) kurar, core durumunu ve sayacı sıfırlar.
 * Hata: button_init() hatası aynen döner. */
esp_err_t svc_button_init(void);

/* Her 5 ms tick'te (200 Hz) çağrılır.
 * ISR kenar bayrağını okuyup temizler, button_is_pressed() ile mantıksal basış durumunu
 * button_update()'e verir ve üretilen olayı (BTN_NONE / SHORT / LONG / HELD_AT_BOOT) döndürür.
 * now: güncel zaman, tick (1 tick = 5 ms). */
button_event_t svc_button_poll(pd_tick_t now);

/* Açılıştan (svc_button_init'ten) beri ISR'nin kenar bayrağını kaldırdığı tick sayısı (adet).
 * İleride STAT / teşhis için; aynı 5 ms tick içinde birden fazla zıplama tek bayrak sayılır. */
uint32_t svc_button_edge_events(void);

#endif /* SVC_BUTTON_H */

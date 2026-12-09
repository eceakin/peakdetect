/*
 * svc_button.c - Buton servisi (bkz. svc_button.h)
 *
 * Örnekleme yolunda çalışır: bekleme yok, yazdırma yok.
 */
#include "svc_button.h"

#include <stdbool.h>

#include "button.h"
#include "button_handler.h"

static uint32_t s_edge_events; /* ISR kenar bayrağının kalktığı tick sayısı, adet */

esp_err_t svc_button_init(void)
{
    /* Ürün kipi (record_edges = false): ISR yalnızca bayrak kaldırır (5.7 D4 kararı) */
    const esp_err_t err = button_init(false);
    if (err != ESP_OK) {
        return err;
    }
    button_reset();
    s_edge_events = 0;
    return ESP_OK;
}

button_event_t svc_button_poll(pd_tick_t now)
{
    if (button_take_edge_flag()) {
        s_edge_events++;
    }
    /* Aktif-düşük çevirme drivers/button.c (button_is_pressed) içinde tek yerde yapılır;
     * burada doğrudan mantıksal seviye (true = basılı) core'a verilir. */
    const bool pressed = button_is_pressed();
    return button_update(pressed, now);
}

uint32_t svc_button_edge_events(void)
{
    return s_edge_events;
}

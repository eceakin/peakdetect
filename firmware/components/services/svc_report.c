/*
 * svc_report.c - Protokol satırlarını UART'a gönderen ince servis katmanı (bkz. svc_report.h)
 *
 * Örnekleme yolunda çalışır: bekleme yok, yazdırma yok.
 */
#include "svc_report.h"

#include <stddef.h>

#include "app_config.h"
#include "uart_link.h"

static uint32_t s_dropped; /* uart_link_write_line'ın reddettiği satır sayısı, adet */

void svc_report_reset(void)
{
    s_dropped = 0;
}

uint8_t svc_report_send(const report_out_t *out)
{
    if (out == NULL) {
        return 0;
    }
    uint8_t n = out->n;
    if (n > PD_REPORT_MAX_LINES) {
        n = PD_REPORT_MAX_LINES;
    }

    uint8_t sent = 0;
    for (uint8_t i = 0; i < n; i++) {
        if (uart_link_write_line(out->line[i], out->len[i])) {
            sent++;
        } else {
            s_dropped++;
        }
    }
    return sent;
}

uint32_t svc_report_dropped(void)
{
    return s_dropped;
}

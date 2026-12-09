/*
 * svc_report.h - Protokol satırlarını UART'a gönderen ince servis katmanı
 *
 * Hangi satırın ne zaman ve hangi sırayla gideceğine core/event_reporter karar verir.
 * Bu servis yalnızca report_out_t içindeki hazır satırları sırayla uart_link'e yazar ve
 * TX tamponu dolu olduğu ya da sürücü hazır olmadığı için yazılamayan satırları sayar.
 */
#ifndef SVC_REPORT_H
#define SVC_REPORT_H

#include <stdint.h>

#include "event_reporter.h"

/* Yazılamayan satır sayacını sıfırlar. */
void svc_report_reset(void);

/* out içindeki satırları sırayla (beklemeden) uart_link'e yazar.
 * Yazılamayan her satır için iç sayaç artar.
 * out NULL ise bir şey yapmaz ve 0 döner.
 * Dönüş: başarıyla yazılan satır sayısı (adet). */
uint8_t svc_report_send(const report_out_t *out);

/* Açılıştan (ya da svc_report_reset'ten) beri yazılamayan satır sayısı (adet). */
uint32_t svc_report_dropped(void);

#endif /* SVC_REPORT_H */

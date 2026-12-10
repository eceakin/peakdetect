/*
 * event_reporter.h - hangi UART satırı ne zaman gider (yol haritası 6.5, docs/protocol.md Sürüm 2)
 *
 * Satırları frame_codec biçimlendirir; bu modül yalnızca KARAR verir:
 *   - hangi modda hangi satır türüne izin var,
 *   - AIM'in 50 Hz takvimi,
 *   - aynı tick'te önce AIM sonra EVT sırası.
 * Çıktı report_out_t içindeki hazır satırlardır; ince servis katmanı her birini sırayla
 * uart_link'e yazar. Modül donanıma ve saate dokunmaz, zaman `now` (tick) olarak gelir.
 *
 * Mod kuralları (protocol.md "Port iki moddan birinde çalışır"):
 *
 *   satır  | BOOT/SELFTEST | RUN | CALIBRATE | FAULT | LOG
 *   -------+---------------+-----+-----------+-------+-----
 *   BOOT   |      ✓        |  ✓  |     ✓     |   ✓   |  ✓   (LOG'da da: "önce tek bir BOOT")
 *   EVT    |      -        |  ✓  |     -     |   -   |  -
 *   AIM    |      -        |  ✓  |     -     |   -   |  -
 *   CFG    |      ✓        |  ✓  |     ✓     |   ✓   |  -
 *   CAL    |      ✓        |  ✓  |     ✓     |   ✓   |  -
 *   ERR    |      ✓        |  ✓  |     ✓     |   ✓   |  -   (LOG'da ikili akış bozulmasın)
 *   STAT   |      ✓        |  ✓  |     ✓     |   ✓   |  -   (ayrıca yalnızca stat_enabled ise)
 *   AIMMODE|      ✓        |  ✓  |     ✓     |   ✓   |  -   (onay satırı; LOG'da yok)
 *
 * AIM takvimi:
 *   - RUN'a her girişte (reporter_set_mode ile geçiş) ilk RUN tick'inde hemen bir AIM gider;
 *     BOOT ya da CAL'dan sonra alıcı nişanı bilinmiyor saydığı için beklemeden yeni değer verilir.
 *   - Sonra her PD_AIM_PERIOD_TICKS tick'te bir. Faz RUN'a giriş anına göredir ve `now` ile
 *     hesaplanır: kaçırılan bir tick takvimi kaydırmaz.
 *   - EVT tick'i takvim dışındaysa ayrıca AIM gönderilmez: nişan hareket penceresi boyunca donuk
 *     olduğundan EVT'den önceki son AIM zaten o değeri taşır (aim_tracker).
 *
 * Durum modül içinde static tutulur; testler arasında reporter_reset() çağrılır.
 */
#ifndef EVENT_REPORTER_H
#define EVENT_REPORTER_H

#include <stdbool.h>
#include <stdint.h>

#include "aim_tracker.h"
#include "app_config.h"
#include "pd_types.h"

/* Bir çağrının ürettiği satırlar, gönderilecek sırayla */
typedef struct {
    char line[PD_REPORT_MAX_LINES][PD_LINE_MAX + 1]; /* NUL ile biter, '\n' dahil */
    uint8_t len[PD_REPORT_MAX_LINES];                /* byte, '\n' dahil, NUL hariç */
    uint8_t n;                                       /* satır sayısı (0 = gönderilecek bir şey yok) */
} report_out_t;

/* Durumu sıfırlar: mod MODE_BOOT, sayaçlar 0. stat_enabled: debug derlemesinde true. */
void reporter_reset(bool stat_enabled);

/* Mod değişince çağrılır. RUN'a GEÇİŞTE AIM takvimi `now`dan yeniden başlar;
 * zaten RUN'dayken RUN verilirse takvim değişmez. */
void reporter_set_mode(sys_mode_t mode, pd_tick_t now);

sys_mode_t reporter_mode(void);

/*
 * Her tick'te bir çağrılır (RUN dışında da çağrılabilir; o zaman çıktı boştur).
 * aim: bu tick'in nişanı (NULL ise AIM gönderilmez).
 * evt: bu tick'te kabul edilen hareket (NULL ya da gesture == GESTURE_NONE ise EVT yok).
 * Sıra: önce AIM, sonra EVT.
 */
void reporter_tick(pd_tick_t now, const aim_t *aim, const gesture_result_t *evt, report_out_t *out);

/* Seyrek satırlar. Mod izin vermiyorsa out->n = 0. */
void reporter_boot(const char *fw, const char *reset, int imu_id, report_out_t *out);
void reporter_cfg(sensitivity_t level, report_out_t *out);
void reporter_cal(bool ok, const int16_t bias[3], report_out_t *out);
void reporter_err(fault_t fault, report_out_t *out);
void reporter_stat(uint32_t loop_max_us, uint32_t overruns, uint32_t i2c_errors, report_out_t *out);
void reporter_aimmode(bool free, report_out_t *out);

/* Biçimlendirilemediği için atılan satır sayısı (frame_codec -1 döndürdü: aralık dışı
 * AIM, geçersiz hassasiyet vb.). Bir hata belirtisidir; STAT/test için. */
uint32_t reporter_dropped(void);

#endif /* EVENT_REPORTER_H */

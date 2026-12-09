/*
 * button_reg - Adım 5.7 bring-up
 *
 * Register seviyesindeki button sürücüsünü (firmware/components/drivers/button.c, GPIO4) kartta
 * dener ve kontak zıplamasını ölçer:
 *   1. uart_link'i kurar, tek BOOT satırı gönderir (imu_id yer tutucu 0, 5.2/5.3 gibi).
 *   2. Görevi çekirdek 1'e (APP CPU, öneri Bölüm 13 GPIO interrupt satırı) kurar; button_init bu
 *      görevden çağrılır, kesme de çekirdek 1'e bağlanır.
 *   3. Register'ları okur, "# REG ..." satırlarıyla yazar, sonunda "# REG CHECK=OK/FAIL". Ardından
 *      "# BTN LEVEL=..." : buton bırakılmışken 1 olmalı (açılışta RDE=1 pull-down açıktır; 1
 *      okunuyorsa RTCIO pull-up'ı gerçekten çekiyor demektir, kartta harici pull-up yok).
 *   4. Her POLL_MS'de tamponu boşaltır. İlk kenar bir grup açar; son kenardan GROUP_QUIET_US
 *      (200 ms) boyunca yeni kenar gelmezse grup kapanır ve iki satır yazılır:
 *        "# BTN <n> <P|R|T> EDGES=<k> SPAN_US=<ilk-son kenar arası µs>"
 *        "# BTN MAX_US=<en uzun zıplama> LT30=<0|1> DROP=<tampon taşması> TOTAL=<toplam kenar>"
 *      Tür, gruptan önceki ve sonraki kararlı seviyeden çıkar: P = basış (bırakılmış -> basılı),
 *      R = bırakma, T = aynı seviyeye döndü (200 ms'den kısa basış ya da gürültü). T grubunun süresi
 *      basılı tutma süresini de içerir, bu yüzden zıplama istatistiğine (MAX_US, BOUNCE_SEEN)
 *      girmez.
 *   5. Her SUMMARY_GROUPS (20) grupta açılıştan beri toplam özet:
 *        "# BTN CHECK BOUNCE_SEEN=<0|1> MAX_SPAN_US=<µs> UNDER_30MS=<0|1|NA>"
 *        "# BTN SUM GROUPS=<n> PR=<P+R grup> TAPS=<T grup> DROP=<..>"
 *      BOUNCE_SEEN = en az bir P/R grubunda EDGES > 1 (basış + bırakma döngüsünde sayaç 2'den fazla
 *      arttı). UNDER_30MS = en uzun P/R zıplaması PD_DEBOUNCE_SAMPLES × PD_TICK_MS (30 ms) altında.
 *
 * Bitti kriteri (görev 2026-12-09_bringup-button_reg bölüm 1): 20 basışta en az birinde sayaç
 * 2'den fazla artıyor; en uzun zıplama süresi raporlanıyor ve 30 ms'nin altında olup olmadığı
 * yazılıyor.
 *
 * "#" önekli satırlar docs/protocol.md'de yoktur (bringup/README.md 5.7 istisnası). Biçimlendirme
 * yalnızca bu dosyadadır, porta yalnızca uart_link yazar (beklemez). printf yok. Bu bir bring-up
 * programıdır, örnekleme yolu değildir: tüketici görevde vTaskDelay serbesttir; ISR beklemez.
 */
#include <inttypes.h>
#include <stdarg.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>

#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "esp_err.h"
#include "esp_timer.h"

#include "app_config.h"
#include "board_pins.h"
#include "button.h"
#include "frame_codec.h"
#include "sysinfo.h"
#include "uart_link.h"

/* Bu bring-up'a özel sabitler */
#define BOOT_IMU_ID_PLACEHOLDER 0     /* WHO_AM_I yerine (5.2/5.3 ile aynı) */
#define BTN_TASK_STACK 4096           /* byte, vsnprintf için yeterli */
#define BTN_TASK_PRIO 5               /* uart_link'i besleyen tek görev; zaman kritik değil */
#define BTN_TASK_CORE 1               /* APP CPU: öneri Bölüm 13, INT_ENA = APP CPU */
#define POLL_MS 10                    /* ms, tampon boşaltma aralığı */
#define READ_CHUNK 16                 /* kenar, bir button_read_edges çağrısında en fazla */
#define GROUP_QUIET_MS 200            /* ms, son kenardan bu kadar sessizlik grubu kapatır */
#define GROUP_QUIET_US ((int64_t)GROUP_QUIET_MS * 1000) /* µs */
#define SUMMARY_GROUPS 20             /* grup, özet aralığı */
#define INIT_FAIL_RETRY_MS 1000       /* ms, init hatasında hata satırı tekrarı */
/* µs, ürün debounce süresi: PD_DEBOUNCE_SAMPLES × PD_TICK_MS (6 × 5 ms = 30 ms) */
#define DEBOUNCE_US ((uint32_t)PD_DEBOUNCE_SAMPLES * PD_TICK_MS * 1000u)

/* Döküm satırları için alan çözümü (ESP32 TRM; gpio_reg.h, io_mux_reg.h, rtc_io_reg.h ile aynı konumlar) */
#define MUX_MCU_SEL_SHIFT 12 /* IO_MUX bit 14:12 */
#define MUX_MCU_SEL_MASK 0x7u
#define MUX_FUN_IE_BIT 9
#define MUX_FUN_PU_BIT 8
#define MUX_FUN_PD_BIT 7
#define PAD_RDE_BIT 28 /* RTC_IO_TOUCH_PAD0_REG */
#define PAD_RUE_BIT 27
#define PAD_XPD_BIT 20
#define PAD_MUX_SEL_BIT 19
#define PIN_INT_ENA_SHIFT 13 /* GPIO_PIN4_REG bit 17:13 */
#define PIN_INT_ENA_MASK 0x1Fu
#define PIN_INT_TYPE_SHIFT 7 /* GPIO_PIN4_REG bit 9:7 */
#define PIN_INT_TYPE_MASK 0x7u

/* Açık grup ve toplam istatistik */
typedef struct {
    bool open;        /* grup açık mı */
    int64_t first_us; /* gruptaki ilk kenar, esp_timer µs */
    int64_t last_us;  /* gruptaki son kenar, esp_timer µs */
    uint32_t edges;   /* gruptaki kenar (tampondan okunan) */
    uint32_t drop0;   /* grup açıldığında button_dropped_count() */
} group_t;

typedef struct {
    uint32_t groups;      /* kapanan grup */
    uint32_t pr_groups;   /* P ya da R grubu */
    uint32_t taps;        /* T grubu */
    uint32_t max_span_us; /* en uzun P/R zıplaması, µs */
    bool bounce_seen;     /* bir P/R grubunda EDGES > 1 */
} totals_t;

/* Biçimlendirilmiş satırı uart_link ile yazar. Sığmayan ya da biçimlenemeyen satır atlanır
 * (yazdıracak başka yer yok); uart_link kendi atılan sayacını tutar. */
static void emit(const char *fmt, ...) __attribute__((format(printf, 1, 2)));

static void emit(const char *fmt, ...)
{
    char line[PD_LINE_MAX + 1];
    va_list ap;
    va_start(ap, fmt);
    const int n = vsnprintf(line, sizeof line, fmt, ap);
    va_end(ap);
    if (n > 0 && (size_t)n <= PD_LINE_MAX) {
        (void)uart_link_write_line(line, (size_t)n);
    }
}

static inline uint32_t bit_of(uint32_t reg, int bit)
{
    return (reg >> bit) & 1u;
}

static void dump_regs(void)
{
    button_regs_t r;
    button_read_regs(&r);

    emit("# REG IO_MUX_GPIO%d=0x%08" PRIX32 " MCU_SEL=%" PRIu32 " IE=%" PRIu32 " PU=%" PRIu32
         " PD=%" PRIu32 "\n",
         PD_PIN_BUTTON, r.io_mux, (r.io_mux >> MUX_MCU_SEL_SHIFT) & MUX_MCU_SEL_MASK,
         bit_of(r.io_mux, MUX_FUN_IE_BIT), bit_of(r.io_mux, MUX_FUN_PU_BIT),
         bit_of(r.io_mux, MUX_FUN_PD_BIT));
    emit("# REG RTC_TOUCH_PAD0=0x%08" PRIX32 " RUE=%" PRIu32 " RDE=%" PRIu32 " MUX=%" PRIu32
         " XPD=%" PRIu32 "\n",
         r.rtcio_pad, bit_of(r.rtcio_pad, PAD_RUE_BIT), bit_of(r.rtcio_pad, PAD_RDE_BIT),
         bit_of(r.rtcio_pad, PAD_MUX_SEL_BIT), bit_of(r.rtcio_pad, PAD_XPD_BIT));
    emit("# REG GPIO_PIN%d=0x%08" PRIX32 " INT_TYPE=%" PRIu32 " INT_ENA=0x%02" PRIX32 " CORE=%d\n",
         PD_PIN_BUTTON, r.gpio_pin, (r.gpio_pin >> PIN_INT_TYPE_SHIFT) & PIN_INT_TYPE_MASK,
         (r.gpio_pin >> PIN_INT_ENA_SHIFT) & PIN_INT_ENA_MASK, r.core);
    emit("# REG GPIO_ENABLE=0x%08" PRIX32 " b%d=%" PRIu32 "\n", r.gpio_enable, PD_PIN_BUTTON,
         bit_of(r.gpio_enable, PD_PIN_BUTTON));
    emit("# REG GPIO_IN=0x%08" PRIX32 " b%d=%" PRIu32 "\n", r.gpio_in, PD_PIN_BUTTON,
         bit_of(r.gpio_in, PD_PIN_BUTTON));
    emit("# REG CHECK=%s\n", button_reg_check(&r) ? "OK" : "FAIL");
}

/* Grubu kapatır, satırları yazar, toplamları günceller */
static void close_group(group_t *g, totals_t *t, bool *pressed_before)
{
    const bool pressed_after = button_is_pressed();
    const uint32_t span_us = (uint32_t)(g->last_us - g->first_us);
    const uint32_t drops = button_dropped_count() - g->drop0;

    char kind;
    if (!*pressed_before && pressed_after) {
        kind = 'P';
    } else if (*pressed_before && !pressed_after) {
        kind = 'R';
    } else {
        kind = 'T';
    }

    t->groups++;
    if (kind == 'T') {
        t->taps++;
    } else {
        t->pr_groups++;
        /* Tampon taştıysa kenar sayısı ve son kenar zamanı eksik olabilir; DROP satırda görünür */
        const uint32_t edges = g->edges + drops;
        if (edges > 1u) {
            t->bounce_seen = true;
        }
        if (span_us > t->max_span_us) {
            t->max_span_us = span_us;
        }
    }

    emit("# BTN %" PRIu32 " %c EDGES=%" PRIu32 " SPAN_US=%" PRIu32 "\n", t->groups, kind,
         g->edges + drops, span_us);
    emit("# BTN MAX_US=%" PRIu32 " LT30=%d DROP=%" PRIu32 " TOTAL=%" PRIu32 "\n", t->max_span_us,
         (t->max_span_us < DEBOUNCE_US) ? 1 : 0, drops, button_edge_count());

    if (t->groups % SUMMARY_GROUPS == 0u) {
        const char *under = (t->pr_groups == 0u) ? "NA" : ((t->max_span_us < DEBOUNCE_US) ? "1" : "0");
        emit("# BTN CHECK BOUNCE_SEEN=%d MAX_SPAN_US=%" PRIu32 " UNDER_30MS=%s\n",
             t->bounce_seen ? 1 : 0, t->max_span_us, under);
        emit("# BTN SUM GROUPS=%" PRIu32 " PR=%" PRIu32 " TAPS=%" PRIu32 " DROP=%" PRIu32 "\n",
             t->groups, t->pr_groups, t->taps, button_dropped_count());
    }

    *pressed_before = pressed_after;
    g->open = false;
}

static void button_task(void *arg)
{
    (void)arg;

    const esp_err_t err = button_init(true);
    emit("# BTN INIT %s\n", esp_err_to_name(err));
    if (err != ESP_OK) {
        for (;;) {
            vTaskDelay(pdMS_TO_TICKS(INIT_FAIL_RETRY_MS));
            emit("# BTN INIT %s\n", esp_err_to_name(err));
        }
    }
    emit("# BTN CFG PIN=%d PRESSED=%d CORE=%d BUF=%d QUIET_MS=%d TICK_HZ=%d\n", PD_PIN_BUTTON,
         PD_BUTTON_PRESSED_LEVEL, xPortGetCoreID(), PD_BUTTON_EDGE_BUF_LEN, GROUP_QUIET_MS,
         (int)configTICK_RATE_HZ);
    dump_regs();

    bool pressed = button_is_pressed();
    emit("# BTN LEVEL=%d %s\n", pressed ? PD_BUTTON_PRESSED_LEVEL : !PD_BUTTON_PRESSED_LEVEL,
         pressed ? "PRESSED" : "RELEASED");

    group_t g = {0};
    totals_t t = {0};
    button_edge_t buf[READ_CHUNK];

    for (;;) {
        vTaskDelay(pdMS_TO_TICKS(POLL_MS));

        /* Önce zaman, sonra tampon: ISR ile görev aynı çekirdekte, bu yüzden now'dan önceki her
         * kenar boşaltmada tampondadır; sessizlik kararı yeni bir kenarı kaçırmaz. */
        const int64_t now_us = esp_timer_get_time();
        size_t n;
        while ((n = button_read_edges(buf, READ_CHUNK)) > 0) {
            for (size_t i = 0; i < n; i++) {
                if (!g.open) {
                    g.open = true;
                    g.first_us = buf[i].t_us;
                    g.edges = 0;
                    g.drop0 = button_dropped_count();
                }
                g.last_us = buf[i].t_us;
                g.edges++;
            }
        }

        if (g.open && (now_us - g.last_us) >= GROUP_QUIET_US) {
            close_group(&g, &t, &pressed);
        }
    }
}

void app_main(void)
{
    ESP_ERROR_CHECK(uart_link_init());

    char line[PD_LINE_MAX + 1];
    const int n = line_boot(line, sizeof line, sysinfo_fw_version(), sysinfo_reset_name(),
                            BOOT_IMU_ID_PLACEHOLDER);
    if (n < 0) {
        /* Geçerli girdilerle olmamalı; printf yok: panik, sonraki BOOT satırı PANIC taşır */
        abort();
    }
    (void)uart_link_write_line(line, (size_t)n);

    const BaseType_t ok = xTaskCreatePinnedToCore(button_task, "btn", BTN_TASK_STACK, NULL,
                                                  BTN_TASK_PRIO, NULL, BTN_TASK_CORE);
    if (ok != pdPASS) {
        abort();
    }
    /* app_main döner; ana görev silinir, ölçüm button_task'ta sürer */
}

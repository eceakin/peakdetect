/*
 * tick_reg - Adım 5.6 bring-up
 *
 * Register seviyesindeki timebase sürücüsünü (firmware/components/drivers/timebase.c, TG0 Timer 0)
 * kartta dener:
 *   1. uart_link'i kurar, tek BOOT satırı gönderir (imu_id yer tutucu 0, 5.2/5.3 gibi).
 *   2. Ölçüm görevini çekirdek 1'e, yüksek öncelikle kurar (ürün firmware'indeki sampling_task gibi);
 *      timebase_init bu görevden çağrılır, kesme de çekirdek 1'e bağlanır.
 *   3. timebase_start'tan hemen sonra register'ları okur ve "# REG ..." satırlarıyla yazar,
 *      sonunda "# REG CHECK=OK/FAIL".
 *   4. Görev ulTaskNotifyTake ile bekler. Dönen değer > 1 ise fazlası "kaçan" sayacına eklenir;
 *      PD_LOOP_TIMEOUT_MS içinde bildirim gelmezse "TO" sayacı artar. Her uyanışta
 *      esp_timer_get_time() okunur, bir önceki uyanıştan geçen süre (µs) en kısa/en uzun'a girer.
 *   5. Her ~1 s (esp_timer ile): "# TICK <s> N=<bildirim> MIN=<µs> MAX=<µs> MISS=<kaçan>".
 *      Her ~10 s: "# TICK SUM N=<toplam> T_US=<esp_timer süresi> MISS=<..> TO=<..>" ve
 *      "# TICK CHECK=OK/FAIL MIN=<µs> MAX=<µs>".
 *
 * Pencereler bir bildirim anında başlar ve süresi dolduktan sonraki ilk bildirimde kapanır; bu
 * yüzden 10 s'lik pencerede N = 2000 ya da (uyanma gecikmesi farkıyla) 2001 olur: kabul 2000 ± 1.
 * esp_timer da APB'den (aynı kristal) sayar: bu ölçüm periyodun kararlılığını ve kaçan tik
 * olmadığını kanıtlar; mutlak frekansı GPIO23'teki 100 Hz kare dalga (mantık analizörü) kanıtlar.
 *
 * Bitti kriteri: her 10 s özetinde N = 2000 ± 1, MISS = 0, TO = 0, MIN ≥ 4800 µs, MAX ≤ 5200 µs
 * ("# TICK CHECK=OK"); GPIO23'te 100 Hz kare dalga.
 *
 * "#" önekli satırlar docs/protocol.md'de yoktur (bringup/README.md 5.6 istisnası). Biçimlendirme
 * yalnızca bu dosyadadır, porta yalnızca uart_link yazar (beklemez). printf yok. Ölçüm döngüsünde
 * vTaskDelay yok: görev yalnızca tik bildirimini bekler.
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
#include "frame_codec.h"
#include "sysinfo.h"
#include "timebase.h"
#include "uart_link.h"

/* Bu bring-up'a özel sabitler */
#define BOOT_IMU_ID_PLACEHOLDER 0                  /* WHO_AM_I yerine (5.2/5.3 ile aynı) */
#define TICK_TASK_STACK 4096                       /* byte, vsnprintf için yeterli */
#define TICK_TASK_PRIO (configMAX_PRIORITIES - 5)  /* 20: esp_timer (22) ve IPC'nin altında */
#define TICK_TASK_CORE 1                           /* ürün firmware'inde sampling_task'ın çekirdeği */
#define REPORT_PERIOD_US 1000000                   /* µs, saniyelik satır */
#define SUMMARY_PERIODS 10                         /* saniyelik satır sayısı, özet aralığı (10 s) */
#define SUMMARY_PERIOD_US (REPORT_PERIOD_US * SUMMARY_PERIODS) /* µs, 10 s */
#define EXPECTED_TICKS (PD_SAMPLE_HZ * SUMMARY_PERIODS)       /* 2000 */
#define EXPECTED_TICKS_TOL 1                       /* ± bildirim, pencere kenarı */
/* µs, alarm periyodu: sayım × bölen / APB MHz (bölen değişse de doğru kalır), 5000 */
#define ALARM_PERIOD_US (PD_TIMEBASE_ALARM_COUNT * PD_TIMEBASE_DIVIDER / PD_APB_CLK_MHZ)
#define JITTER_OK_US 200                           /* µs, aralık ALARM_PERIOD_US ± bu kadar */
#define INTERVAL_MIN_OK_US (ALARM_PERIOD_US - JITTER_OK_US) /* 4800 */
#define INTERVAL_MAX_OK_US (ALARM_PERIOD_US + JITTER_OK_US) /* 5200 */
#define INIT_FAIL_RETRY_MS 1000                    /* ms, init hatasında hata satırı tekrarı */

/* T0CONFIG alan çözümü (yalnızca döküm satırı için; ESP32 TRM Timer Group) */
#define CFG_EN_BIT 31
#define CFG_INCREASE_BIT 30
#define CFG_AUTORELOAD_BIT 29
#define CFG_DIVIDER_SHIFT 13
#define CFG_DIVIDER_MASK 0xFFFFu
#define CFG_LEVEL_INT_BIT 11
#define CFG_ALARM_EN_BIT 10
#define INT_ENA_T0_BIT 0
#define DPORT_TG0_CLK_BIT 13

/* Aralık istatistiği (µs) */
typedef struct {
    uint32_t n;       /* bildirim sayısı (ulTaskNotifyTake dönüşlerinin toplamı) */
    uint32_t missed;  /* kaçan bildirim: bir uyanışta 1'den fazla olanların fazlası */
    uint32_t min_us;  /* en kısa uyanış aralığı, µs */
    uint32_t max_us;  /* en uzun uyanış aralığı, µs */
    int64_t start_us; /* pencere başı, esp_timer µs */
} tick_stats_t;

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

static void stats_reset(tick_stats_t *s, int64_t now_us)
{
    s->n = 0;
    s->missed = 0;
    s->min_us = UINT32_MAX;
    s->max_us = 0;
    s->start_us = now_us;
}

static void stats_add(tick_stats_t *s, uint32_t notified, uint32_t dt_us)
{
    s->n += notified;
    s->missed += notified - 1u;
    if (dt_us < s->min_us) {
        s->min_us = dt_us;
    }
    if (dt_us > s->max_us) {
        s->max_us = dt_us;
    }
}

/* timebase_start'tan hemen sonra okunan register'ları yazar (ilk alarmdan, 5 ms, önce okunur) */
static void dump_regs(const timebase_regs_t *r)
{
    const uint32_t c = r->t0config;
    emit("# REG TG0_CLK=%" PRIu32 " WAS_ON=%d PERIP_CLK_EN=0x%08" PRIX32 "\n",
         bit_of(r->perip_clk_en, DPORT_TG0_CLK_BIT), r->clk_was_on ? 1 : 0, r->perip_clk_en);
    emit("# REG T0CONFIG=0x%08" PRIX32 " DIV=%" PRIu32 "\n", c,
         (c >> CFG_DIVIDER_SHIFT) & CFG_DIVIDER_MASK);
    emit("# REG EN=%" PRIu32 " INC=%" PRIu32 " AR=%" PRIu32 " LVL=%" PRIu32 " ALARM_EN=%" PRIu32 "\n",
         bit_of(c, CFG_EN_BIT), bit_of(c, CFG_INCREASE_BIT), bit_of(c, CFG_AUTORELOAD_BIT),
         bit_of(c, CFG_LEVEL_INT_BIT), bit_of(c, CFG_ALARM_EN_BIT));
    emit("# REG T0ALARMLO=0x%08" PRIX32 " (%" PRIu32 ") T0ALARMHI=0x%08" PRIX32 "\n", r->t0alarmlo,
         r->t0alarmlo, r->t0alarmhi);
    emit("# REG INT_ENA=0x%08" PRIX32 " T0=%" PRIu32 "\n", r->int_ena,
         bit_of(r->int_ena, INT_ENA_T0_BIT));
    emit("# REG CHECK=%s\n", timebase_reg_check(r) ? "OK" : "FAIL");
}

static void tick_task(void *arg)
{
    (void)arg;

    const esp_err_t err = timebase_init(xTaskGetCurrentTaskHandle());
    emit("# TB INIT %s\n", esp_err_to_name(err));
    if (err != ESP_OK) {
        for (;;) {
            /* Ölçüm yok; yalnızca hata satırını tekrarla */
            vTaskDelay(pdMS_TO_TICKS(INIT_FAIL_RETRY_MS));
            emit("# TB INIT %s\n", esp_err_to_name(err));
        }
    }
    emit("# TB CFG DIV=%d ALARM_CNT=%d PERIOD_US=%d HZ=%d CORE=%d TICK_HZ=%d\n", PD_TIMEBASE_DIVIDER,
         (int)PD_TIMEBASE_ALARM_COUNT, (int)ALARM_PERIOD_US, PD_SAMPLE_HZ, xPortGetCoreID(), (int)configTICK_RATE_HZ);

    (void)timebase_start();
    timebase_regs_t regs;
    timebase_read_regs(&regs);
    dump_regs(&regs);

    /* Döküm sırasında biriken bildirimleri at; ölçüm bir sonraki tikten başlar */
    (void)ulTaskNotifyTake(pdTRUE, 0);
    const TickType_t timeout = pdMS_TO_TICKS(PD_LOOP_TIMEOUT_MS);
    while (ulTaskNotifyTake(pdTRUE, timeout) == 0) {
        emit("# TICK WAIT TIMEOUT\n");
    }
    int64_t prev_us = esp_timer_get_time();

    tick_stats_t sec;
    tick_stats_t win;
    stats_reset(&sec, prev_us);
    stats_reset(&win, prev_us);
    uint32_t timeouts = 0; /* 10 s pencerede PD_LOOP_TIMEOUT_MS içinde bildirim gelmeyen beklemeler */
    uint32_t sec_index = 0;

    for (;;) {
        const uint32_t got = ulTaskNotifyTake(pdTRUE, timeout);
        const int64_t now_us = esp_timer_get_time();
        if (got == 0) {
            timeouts++;
            continue;
        }
        const uint32_t dt_us = (uint32_t)(now_us - prev_us);
        prev_us = now_us;
        stats_add(&sec, got, dt_us);
        stats_add(&win, got, dt_us);

        if (now_us - sec.start_us >= REPORT_PERIOD_US) {
            sec_index++;
            emit("# TICK %" PRIu32 " N=%" PRIu32 " MIN=%" PRIu32 " MAX=%" PRIu32 " MISS=%" PRIu32 "\n",
                 sec_index, sec.n, sec.min_us, sec.max_us, sec.missed);
            stats_reset(&sec, now_us);
        }

        if (now_us - win.start_us >= SUMMARY_PERIOD_US) {
            const uint32_t span_us = (uint32_t)(now_us - win.start_us);
            const bool n_ok = (win.n + EXPECTED_TICKS_TOL >= EXPECTED_TICKS) &&
                              (win.n <= EXPECTED_TICKS + EXPECTED_TICKS_TOL);
            const bool ok = n_ok && (win.missed == 0) && (timeouts == 0) &&
                            (win.min_us >= INTERVAL_MIN_OK_US) && (win.max_us <= INTERVAL_MAX_OK_US);
            emit("# TICK SUM N=%" PRIu32 " T_US=%" PRIu32 " MISS=%" PRIu32 " TO=%" PRIu32 "\n", win.n,
                 span_us, win.missed, timeouts);
            emit("# TICK CHECK=%s MIN=%" PRIu32 " MAX=%" PRIu32 "\n", ok ? "OK" : "FAIL", win.min_us,
                 win.max_us);
            stats_reset(&win, now_us);
            timeouts = 0;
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

    const BaseType_t ok = xTaskCreatePinnedToCore(tick_task, "tick", TICK_TASK_STACK, NULL,
                                                  TICK_TASK_PRIO, NULL, TICK_TASK_CORE);
    if (ok != pdPASS) {
        abort();
    }
    /* app_main döner; ana görev silinir, ölçüm tick_task'ta sürer */
}

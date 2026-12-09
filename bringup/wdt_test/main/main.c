/*
 * wdt_test - Adım 5.9 bring-up
 *
 * Register seviyesindeki wdt sürücüsünü (firmware/components/drivers/wdt.c, TG0 MWDT) kartta dener:
 *   1. uart_link'i kurar, tek BOOT satırı gönderir (reset sebebiyle; imu_id yer tutucu 0).
 *   2. wdt_init() çağırır; TG0 MWDT ve DPORT register'larını "# REG ..." satırlarıyla yazar ve
 *      "# REG CHECK=OK/FAIL" basar.
 *   3. 5 saniye boyunca 100 ms'de bir wdt_feed() çağırır ve "# WDT FEED n" (1..50) yazar.
 *   4. "# WDT HANG t_us=..." yazar ve beslemeden sonsuz döngüye girer.
 *
 * Bitti kriteri (yol haritası 5.9): HANG'den yaklaşık 500 ms (PD_WDT_TIMEOUT_MS) sonra sistem
 * reset'lenir; yeni BOOT satırında reset sebebi watchdog'u (TASK_WDT) gösterir.
 *
 * "#" önekli satırlar docs/protocol.md'de yoktur (bringup/README.md 5.9 istisnası). Biçimlendirme
 * yalnızca bu dosyadadır, porta yalnızca uart_link yazar (beklemez). printf yok.
 */
#include <inttypes.h>
#include <stdarg.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>

#include "esp_err.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

#include "app_config.h"
#include "frame_codec.h"
#include "sysinfo.h"
#include "uart_link.h"
#include "wdt.h"

/* Bu bring-up'a özel sabitler */
#define BOOT_IMU_ID_PLACEHOLDER 0  /* WHO_AM_I yerine (5.2/5.3 ile aynı) */
#define WDT_FEED_PERIOD_MS 100u    /* ms, besleme aralığı (< PD_WDT_TIMEOUT_MS) */
#define WDT_FEED_DURATION_MS 5000u /* ms, HANG öncesi toplam besleme süresi (5 s) */
#define WDT_FEED_COUNT (WDT_FEED_DURATION_MS / WDT_FEED_PERIOD_MS) /* adet, 50 */
#define INIT_FAIL_RETRY_MS 1000u   /* ms, init hatasında hata satırı tekrarı */

/* Döküm satırları için bit konumları (timer_group_reg.h ve dport_reg.h ile aynı) */
#define DPORT_TG0_CLK_BIT 13
#define WDT_CFG0_EN_BIT 31
#define WDT_CFG0_STG0_SHIFT 29
#define WDT_CFG0_STG0_MASK 0x3u
#define WDT_CFG1_PRESCALE_SHIFT 16
#define WDT_CFG1_PRESCALE_MASK 0xFFFFu
#define WDT_WKEY_UNLOCK_VAL 0x50D83AA1u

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
    wdt_regs_t r;
    wdt_read_regs(&r);

    const uint32_t stg0 = (r.wdtconfig0 >> WDT_CFG0_STG0_SHIFT) & WDT_CFG0_STG0_MASK;
    const uint32_t prescale = (r.wdtconfig1 >> WDT_CFG1_PRESCALE_SHIFT) & WDT_CFG1_PRESCALE_MASK;
    const uint32_t locked = (r.wdtwprotect != WDT_WKEY_UNLOCK_VAL) ? 1u : 0u;

    emit("# REG TG0_CLK=%" PRIu32 " WAS_ON=%u PERIP_CLK_EN=0x%08" PRIX32 "\n",
         bit_of(r.perip_clk_en, DPORT_TG0_CLK_BIT), r.clk_was_on ? 1u : 0u, r.perip_clk_en);
    emit("# REG WDTCONFIG0=0x%08" PRIX32 " EN=%" PRIu32 " STG0=%" PRIu32 "\n", r.wdtconfig0,
         bit_of(r.wdtconfig0, WDT_CFG0_EN_BIT), stg0);
    emit("# REG WDTCONFIG1=0x%08" PRIX32 " PRESCALE=%" PRIu32 "\n", r.wdtconfig1, prescale);
    emit("# REG WDTCONFIG2=0x%08" PRIX32 " HOLD_US=%" PRIu32 "\n", r.wdtconfig2, r.wdtconfig2);
    emit("# REG WDTWPROTECT=0x%08" PRIX32 " LOCKED=%" PRIu32 "\n", r.wdtwprotect, locked);
    emit("# REG CHECK=%s\n", wdt_reg_check(&r) ? "OK" : "FAIL");
}

void app_main(void)
{
    (void)uart_link_init();

    char boot[PD_LINE_MAX + 1];
    const int n = line_boot(boot, sizeof boot, sysinfo_fw_version(), sysinfo_reset_name(),
                            BOOT_IMU_ID_PLACEHOLDER);
    if (n > 0) {
        (void)uart_link_write_line(boot, (size_t)n);
    }

    const esp_err_t err = wdt_init();
    emit("# WDT INIT %s TIMEOUT_MS=%d\n", esp_err_to_name(err), PD_WDT_TIMEOUT_MS);
    if (err != ESP_OK) {
        for (;;) {
            vTaskDelay(pdMS_TO_TICKS(INIT_FAIL_RETRY_MS));
            emit("# WDT INIT %s\n", esp_err_to_name(err));
        }
    }

    dump_regs();

    /* 5 s boyunca 100 ms arayla besle; 50. besleme tam 5.0 s'de sayacı sıfırlar */
    for (uint32_t i = 1u; i <= WDT_FEED_COUNT; i++) {
        vTaskDelay(pdMS_TO_TICKS(WDT_FEED_PERIOD_MS));
        wdt_feed();
        emit("# WDT FEED %" PRIu32 "\n", i);
    }

    /* Son beslemenin hemen ardından HANG satırını gönder ve sonsuz döngüye gir:
     * kesmeler açık kalır (TG1 IWDT tetiklenmez), ~500 ms sonra TG0 MWDT sistemi reset'ler. */
    const int64_t hang_us = esp_timer_get_time();
    emit("# WDT HANG t_us=%" PRId64 "\n", hang_us);

    for (;;) {
    }
}

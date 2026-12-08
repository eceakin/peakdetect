/*
 * led_reg - Adım 5.2 bring-up
 *
 * Register seviyesindeki led sürücüsünü (firmware/components/drivers/led.c) kartta dener:
 *   1. uart_link'i kurar, 5.3'teki gibi tek BOOT satırı gönderir.
 *   2. led_init() çağırır, ilgili register'ları okuyup "# REG ..." satırlarıyla yazdırır.
 *   3. Dört LED'i sırayla yakar (WEB 25 -> ICE 26 -> FIRE 27 -> ERR 2), sürekli döngü; her adımda
 *      "# LED ..." satırı ve o anki GPIO_OUT değeri.
 *
 * Bitti kriteri: dört LED sırayla yanıyor; "# REG GPIO_ENABLE=..." satırında 2, 25, 26, 27. bitler 1.
 *
 * "#" önekli satırlar docs/protocol.md'de yoktur (kullanıcı kararı, görev
 * 2026-12-08_bringup-led_reg bölüm 3 madde 3); biçimlendirme yalnızca bu dosyadadır, porta yine
 * yalnızca uart_link yazar. printf yok. Bu bir bring-up programıdır, örnekleme yolu değildir:
 * vTaskDelay serbesttir.
 */
#include <inttypes.h>
#include <stdarg.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>

#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "esp_err.h"

#include "app_config.h"
#include "frame_codec.h"
#include "led.h"
#include "sysinfo.h"
#include "uart_link.h"

/* Bu bring-up'a özel sabitler */
#define BOOT_IMU_ID_PLACEHOLDER 0 /* WHO_AM_I yerine; 5.5 (imu_raw) gerçek değeri getirir */
#define LED_STEP_MS 500           /* ms, her LED'in yanık kaldığı süre */
#define DUMP_LINE_GAP_MS 10       /* ms, döküm satırları arası; 64 B 115200 baud'da ~5.6 ms */
#define EXPECTED_MCU_SEL 2        /* IO_MUX MCU_SEL: GPIO fonksiyonu (PIN_FUNC_GPIO) */
#define EXPECTED_OUT_SEL 256      /* GPIO_FUNCn_OUT_SEL: SIG_GPIO_OUT_IDX (basit GPIO çıkışı) */
#define MCU_SEL_SHIFT 12          /* IO_MUX_GPIOn_REG bit 14:12 */
#define MCU_SEL_MASK 0x7u
#define OUT_SEL_MASK 0x1FFu       /* GPIO_FUNCn_OUT_SEL_CFG_REG bit 8:0 */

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
    if (n <= 0 || (size_t)n > PD_LINE_MAX) {
        return;
    }
    (void)uart_link_write_line(line, (size_t)n);
}

static inline uint32_t bit_of(uint32_t reg, int pin)
{
    return (reg >> pin) & 1u;
}

/* Döküm: GPIO_ENABLE (LED bitleri artan pin sırasıyla), GPIO_OUT, her LED için IO_MUX ve
 * GPIO_FUNCn_OUT_SEL_CFG, sonunda tek satırlık özet (# REG CHECK=OK / FAIL) */
static void dump_regs(void)
{
    led_regs_t r;
    led_read_regs(&r);

    /* LED pinlerini artan sıraya koy (örnek satırla aynı: b2 b25 b26 b27) */
    int order[LED_COUNT];
    for (int i = 0; i < LED_COUNT; i++) {
        order[i] = i;
    }
    for (int i = 1; i < LED_COUNT; i++) {
        for (int j = i; j > 0 && led_pin((led_id_t)order[j - 1]) > led_pin((led_id_t)order[j]); j--) {
            const int t = order[j];
            order[j] = order[j - 1];
            order[j - 1] = t;
        }
    }

    char bits[PD_LINE_MAX + 1];
    int pos = 0;
    bool ok = true;
    for (int k = 0; k < LED_COUNT; k++) {
        const int pin = led_pin((led_id_t)order[k]);
        const uint32_t b = bit_of(r.gpio_enable, pin);
        ok = ok && (b == 1u);
        const int w = snprintf(bits + pos, sizeof bits - (size_t)pos, " b%d=%" PRIu32, pin, b);
        if (w < 0 || (size_t)w >= sizeof bits - (size_t)pos) {
            break;
        }
        pos += w;
    }
    bits[pos] = '\0';

    emit("# REG GPIO_ENABLE=0x%08" PRIX32 "%s\n", r.gpio_enable, bits);
    vTaskDelay(pdMS_TO_TICKS(DUMP_LINE_GAP_MS));
    emit("# REG GPIO_OUT=0x%08" PRIX32 "\n", r.gpio_out);
    vTaskDelay(pdMS_TO_TICKS(DUMP_LINE_GAP_MS));

    for (int i = 0; i < LED_COUNT; i++) {
        const int pin = led_pin((led_id_t)i);
        const uint32_t mcu_sel = (r.io_mux[i] >> MCU_SEL_SHIFT) & MCU_SEL_MASK;
        const uint32_t out_sel = r.func_out_sel[i] & OUT_SEL_MASK;
        ok = ok && (mcu_sel == EXPECTED_MCU_SEL) && (out_sel == EXPECTED_OUT_SEL);

        emit("# REG IO_MUX_GPIO%d=0x%08" PRIX32 " MCU_SEL=%" PRIu32 "\n", pin, r.io_mux[i], mcu_sel);
        vTaskDelay(pdMS_TO_TICKS(DUMP_LINE_GAP_MS));
        emit("# REG GPIO_FUNC%d_OUT_SEL_CFG=0x%08" PRIX32 " OUT_SEL=%" PRIu32 "\n", pin,
             r.func_out_sel[i], out_sel);
        vTaskDelay(pdMS_TO_TICKS(DUMP_LINE_GAP_MS));
    }

    emit("# REG CHECK=%s\n", ok ? "OK" : "FAIL");
    vTaskDelay(pdMS_TO_TICKS(DUMP_LINE_GAP_MS));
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

    led_init();
    dump_regs();

    for (;;) {
        for (int i = 0; i < LED_COUNT; i++) {
            const led_id_t id = (led_id_t)i;
            led_set(id, true);
            led_regs_t r;
            led_read_regs(&r);
            emit("# LED %s (%d) ON GPIO_OUT=0x%08" PRIX32 "\n", led_name(id), led_pin(id), r.gpio_out);
            vTaskDelay(pdMS_TO_TICKS(LED_STEP_MS));
            led_set(id, false);
        }
    }
}

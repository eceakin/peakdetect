/*
 * i2c_scan - Adım 5.4 bring-up
 *
 * i2c_bus sürücüsünü (firmware/components/drivers/i2c_bus.c) kartta dener:
 *   1. uart_link'i kurar, 5.3'teki gibi tek BOOT satırı gönderir.
 *   2. i2c_bus_init() çağırır; ayarları "# I2C CFG ..." (pinler, hız, gerçek zaman aşımı), sonucu
 *      "# I2C INIT <esp_err adı>" satırıyla yazar.
 *   3. 0x08-0x77 aralığındaki her 7 bit adresi i2c_bus_probe() ile yoklar; ACK veren her adres
 *      için "# I2C FOUND 0x..", NOT_FOUND dışındaki her hata için "# I2C ERR 0x.. <ad>", sonunda
 *      toplam ve "# I2C CHECK=OK|FAIL" (OK: yalnızca PD_MPU_ADDR cevap verdi, hata yok).
 *   4. Taramayı SCAN_PERIOD_MS aralıkla tekrarlar (kablo oynatılarak denenebilir).
 *
 * Bitti kriteri: yalnızca 0x68 cevap veriyor (# I2C CHECK=OK).
 *
 * "#" önekli satırlar docs/protocol.md'de yoktur (kullanıcı kararı, görev
 * 2026-12-08_bringup-i2c_scan; bringup/README.md 5.2/5.4 istisnası). Biçimlendirme yalnızca bu
 * dosyadadır, porta yalnızca uart_link yazar. printf yok. Bu bir bring-up programıdır, örnekleme
 * yolu değildir: vTaskDelay serbesttir.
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
#include "board_pins.h" /* PD_MPU_ADDR: beklenen tek adres */
#include "frame_codec.h"
#include "i2c_bus.h"
#include "sysinfo.h"
#include "uart_link.h"

/* Bu bring-up'a özel sabitler */
#define BOOT_IMU_ID_PLACEHOLDER 0 /* WHO_AM_I yerine; 5.5 (imu_raw) gerçek değeri getirir */
#define SCAN_ADDR_FIRST 0x08      /* 7 bit; 0x00-0x07 I2C'de ayrılmış adresler */
#define SCAN_ADDR_LAST 0x77       /* 7 bit; 0x78-0x7F ayrılmış (10 bit adres vb.) */
#define SCAN_PERIOD_MS 5000       /* ms, iki tarama arası */
#define LINE_GAP_MS 10            /* ms, satırlar arası; 64 B 115200 baud'da ~5.6 ms */

/* Biçimlendirilmiş satırı uart_link ile yazar. Sığmayan ya da biçimlenemeyen satır atlanır
 * (yazdıracak başka yer yok); uart_link kendi atılan sayacını tutar. Ardından kısa bekler, böylece
 * çok cihazlı (beklenmedik) bir veri yolunda TX tamponu dolmaz. */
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
    vTaskDelay(pdMS_TO_TICKS(LINE_GAP_MS));
}

static void scan_once(uint32_t round)
{
    emit("# I2C SCAN %" PRIu32 " 0x%02X-0x%02X\n", round, SCAN_ADDR_FIRST, SCAN_ADDR_LAST);

    int total = 0;
    int errors = 0;
    bool mpu_found = false;
    for (int addr = SCAN_ADDR_FIRST; addr <= SCAN_ADDR_LAST; addr++) {
        const esp_err_t err = i2c_bus_probe((uint8_t)addr);
        if (err == ESP_OK) {
            total++;
            mpu_found = mpu_found || (addr == PD_MPU_ADDR);
            emit("# I2C FOUND 0x%02X\n", addr);
        } else if (err != ESP_ERR_NOT_FOUND) {
            errors++;
            emit("# I2C ERR 0x%02X %s\n", addr, esp_err_to_name(err));
        }
    }

    const bool ok = mpu_found && total == 1 && errors == 0;
    emit("# I2C TOTAL=%d ERR=%d\n", total, errors);
    emit("# I2C CHECK=%s\n", ok ? "OK" : "FAIL");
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

    const esp_err_t init_err = i2c_bus_init();
    emit("# I2C CFG SDA=%d SCL=%d HZ=%d TIMEOUT_MS=%d\n", PD_PIN_I2C_SDA, PD_PIN_I2C_SCL,
         PD_I2C_FREQ_HZ, i2c_bus_timeout_ms());
    emit("# I2C INIT %s\n", esp_err_to_name(init_err));
    if (init_err != ESP_OK) {
        emit("# I2C CHECK=FAIL\n");
        for (;;) {
            vTaskDelay(pdMS_TO_TICKS(SCAN_PERIOD_MS));
        }
    }

    for (uint32_t round = 1;; round++) {
        scan_once(round);
        vTaskDelay(pdMS_TO_TICKS(SCAN_PERIOD_MS));
    }
}

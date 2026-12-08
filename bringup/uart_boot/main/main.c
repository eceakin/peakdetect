/*
 * uart_boot - Adım 5.3 bring-up
 *
 * Açılışta uart_link'i kurar ve frame_codec'in line_boot'u ile tek bir BOOT satırı gönderir:
 *   BOOT,<PD_FW_VERSION>,<reset sebebi>,0x00
 * Sonra RX'i dinler: 'r' gelirse esp_restart() ile yazılım reset'i yapılır; bir sonraki BOOT
 * satırı "SW" yazmalıdır.
 *
 * Bitti kriteri: EN tuşuna basınca yeni bir BOOT satırı geliyor ve reset sebebi doğru
 * (ESP32'de EN çipi baştan başlatır: POWERON). Porta ESP-IDF log satırı düşmüyor.
 *
 * printf yok: porta yalnızca uart_link yazar. Bu bir bring-up programıdır, örnekleme yolu
 * değildir: döngüde vTaskDelay serbesttir.
 */
#include <stdlib.h>

#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "esp_err.h"
#include "esp_system.h"

#include "app_config.h"
#include "frame_codec.h"
#include "sysinfo.h"
#include "uart_link.h"

/* Bu bring-up'a özel sabitler */
#define BOOT_IMU_ID_PLACEHOLDER 0 /* WHO_AM_I yerine; 5.5 (imu_raw) gerçek değeri getirir (D1) */
#define RESTART_CMD 'r'           /* RX'ten gelince esp_restart() */
#define RX_POLL_MS 50             /* ms, RX'e bakma aralığı */

void app_main(void)
{
    ESP_ERROR_CHECK(uart_link_init());

    char line[PD_LINE_MAX + 1];
    const int n = line_boot(line, sizeof line, sysinfo_fw_version(), sysinfo_reset_name(),
                            BOOT_IMU_ID_PLACEHOLDER);
    if (n < 0) {
        /* Geçerli girdilerle olmamalı. Yazdıracak yer yok (printf yok): panik, sonraki BOOT
         * satırı PANIC sebebini taşır. */
        abort();
    }
    (void)uart_link_write_line(line, (size_t)n);

    for (;;) {
        /* RX'te biriken bütün byte'lar her turda boşaltılır ('r' öncesindeki \r, \n ya da
         * gürültü yeniden başlatmayı geciktirmesin, RX tamponu dolmasın) */
        int ch;
        while ((ch = uart_link_read_byte()) >= 0) {
            if (ch == RESTART_CMD) {
                esp_restart();
            }
        }
        vTaskDelay(pdMS_TO_TICKS(RX_POLL_MS));
    }
}

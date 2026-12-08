/*
 * blink_idf - Adım 5.1 bring-up
 *
 * Kart üstü LED'i (PD_PIN_LED_ERR, GPIO2) ESP-IDF'in hazır GPIO sürücüsüyle BLINK_PERIOD_MS
 * aralıkla yakıp söndürür ve her değişimde seri porta bir satır yazar. Yalnızca yükleme
 * zincirini ve kablolamayı kanıtlar; register seviyesindeki led sürücüsü 5.2'de gelir (D2).
 *
 * Bitti kriteri: LED 1 s aralıkla yanıp sönüyor; monitörde satırlar görülüyor.
 * Bu bir bring-up programıdır, örnekleme yolu değildir: vTaskDelay burada serbesttir.
 */
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <inttypes.h>

#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "driver/gpio.h"
#include "esp_bit_defs.h"
#include "esp_err.h"

#include "board_pins.h"

/* Bu bring-up'a özel sabit (D1): LED'in seviye değiştirme aralığı, ms */
#define BLINK_PERIOD_MS 1000

/* LED'in sönük seviyesi: yanık seviyenin tersi (board_pins.h: aktif yüksek) */
#define LED_OFF_LEVEL (!PD_LED_ON_LEVEL)

void app_main(void)
{
    const gpio_config_t cfg = {
        .pin_bit_mask = BIT64(PD_PIN_LED_ERR),
        .mode = GPIO_MODE_OUTPUT,
        .pull_up_en = GPIO_PULLUP_DISABLE,
        .pull_down_en = GPIO_PULLDOWN_DISABLE,
        .intr_type = GPIO_INTR_DISABLE,
    };
    ESP_ERROR_CHECK(gpio_config(&cfg));

    /* Başlangıçta LED sönük */
    bool lit = false;
    ESP_ERROR_CHECK(gpio_set_level(PD_PIN_LED_ERR, LED_OFF_LEVEL));

    printf("blink_idf: GPIO%d, %d ms\n", PD_PIN_LED_ERR, BLINK_PERIOD_MS);

    uint32_t n = 0; /* seviye değişimi sayacı */
    while (true) {
        lit = !lit;
        n++;
        ESP_ERROR_CHECK(gpio_set_level(PD_PIN_LED_ERR, lit ? PD_LED_ON_LEVEL : LED_OFF_LEVEL));
        /* "LED 1" = yanık, "LED 0" = sönük */
        printf("LED %d (n=%" PRIu32 ")\n", (int)lit, n);
        vTaskDelay(pdMS_TO_TICKS(BLINK_PERIOD_MS));
    }
}

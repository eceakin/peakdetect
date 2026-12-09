/*
 * button.h - Buton girişi (GPIO4, aktif düşük), register seviyesinde
 *
 * ESP-IDF'in gpio_* / rtc_gpio_* API'si kullanılmaz (öneri Bölüm 13, GPIO / IO_MUX ve GPIO
 * interrupt satırları). Pin ve basılı seviye yalnızca board_pins.h'ten gelir (PD_PIN_BUTTON,
 * PD_BUTTON_PRESSED_LEVEL).
 *
 * Dahili pull-up: ESP32'de GPIO4 bir RTC pini (RTCIO kanal 10, TOUCH_PAD0) olduğu için çekme
 * dirençleri IO_MUX'taki FUN_PU/FUN_PD'den değil RTC_IO_TOUCH_PAD0_REG'deki RUE/RDE bitlerinden
 * sürülür; RDE (pull-down) açılışta 1'dir. Kaynak gerekçesi button.c dosya başında.
 *
 * Kesme: GPIO_PIN4_REG.INT_TYPE = 3 (her iki kenar). Kaynak (ETS_GPIO_INTR_SOURCE) esp_intr_alloc
 * ile button_init()'i çağıran görevin çekirdeğine bağlanır; INT_ENA da o çekirdeğin bitidir.
 * button_init() bir çekirdeğe sabitlenmiş görevden çağrılmalıdır (öneri: APP CPU, çekirdek 1).
 * ISR IRAM'dedir:
 *   - Ürün kipi (record_edges = false, 5.7 D4 kararı): yalnızca GPIO4'ün status bitini temizler
 *     ve "kenar oldu" bayrağını kaldırır (zaman damgası ya da halka tampon kullanılmaz).
 *   - Bring-up kipi (record_edges = true): ek olarak kenar sayacını artırır, halka tampona
 *     esp_timer_get_time() ve pin seviyesini yazar.
 * Debounce burada yapılmaz (ürün debounce'u PD_DEBOUNCE_SAMPLES ile core/button_handler'da).
 *
 * Tampon tek üreten (ISR) / tek tüketen (button_read_edges'i çağıran tek görev) halkadır; iki taraf
 * aynı spinlock ile korunur. Tampon doluysa yeni kenar yazılmaz, atılan sayacı artar (kenar
 * sayacı yine artar).
 *
 * Yazdırma yapmaz: button_read_regs() yalnızca register değerlerini döndürür.
 */
#ifndef BUTTON_H
#define BUTTON_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#include "esp_err.h"

/* ISR'in kaydettiği bir kenar */
typedef struct {
    int64_t t_us;  /* esp_timer_get_time(), µs (açılıştan beri) */
    uint8_t level; /* ISR anında GPIO_IN'deki pin seviyesi: 0 ya da 1 (zıplamada kenar yönünden
                      farklı olabilir) */
} button_edge_t;

/* Döküm ve kontrol için okunan register değerleri (ham 32 bit) */
typedef struct {
    uint32_t io_mux;      /* IO_MUX_GPIO4_REG: MCU_SEL, FUN_IE, FUN_PU, FUN_PD */
    uint32_t rtcio_pad;   /* RTC_IO_TOUCH_PAD0_REG: RUE (27), RDE (28), MUX_SEL (19), XPD (20) */
    uint32_t gpio_pin;    /* GPIO_PIN4_REG: INT_ENA (17:13), WAKEUP_ENABLE (10), INT_TYPE (9:7) */
    uint32_t gpio_enable; /* GPIO_ENABLE_REG: bit 4 = 0 (çıkış kapalı) */
    uint32_t gpio_in;     /* GPIO_IN_REG: bit 4 = pin seviyesi */
    int core;             /* kesmenin bağlandığı çekirdek (0 PRO, 1 APP); init yoksa -1 */
} button_regs_t;

/* Pini giriş yapar, pull-up'ı açar, her iki kenarda kesmeyi kurar ve bağlar. Sırayla:
 * GPIO_PIN4.INT_ENA = 0; GPIO_ENABLE_W1TC (çıkış kapalı); RTCIO TOUCH_PAD0: MUX_SEL = 0 (dijital),
 * RDE = 0, RUE = 1; IO_MUX: FUN_PU = FUN_PD = 0, FUN_IE = 1, MCU_SEL = PIN_FUNC_GPIO;
 * esp_intr_alloc(ETS_GPIO_INTR_SOURCE, ESP_INTR_FLAG_IRAM); INT_TYPE = 3; status bit 4 temizlenir;
 * INT_ENA = çağıranın çekirdeği. Bayrak, sayaçlar ve tampon sıfırlanır.
 * record_edges: false = ürün kipi (ISR yalnızca kenar bayrağı kaldırır, D4);
 *               true  = bring-up kipi (sayaç ve kenar zaman damgası halka tamponu etkin).
 * Hata: ikinci çağrı -> ESP_ERR_INVALID_STATE; esp_intr_alloc hatası aynen döner. */
esp_err_t button_init(bool record_edges);

/* Pin şu an basılı seviyede mi (GPIO_IN okuması; aktif-düşük çevirme burada yapılır, debounce yok) */
bool button_is_pressed(void);

/* ISR'in kaldırdığı "kenar oldu" bayrağını kritik bölge içinde okur, temizler ve önceki değerini
 * döndürür (true = son çağrıdan beri en az bir kenar geldi). Hem ürün hem bring-up kipinde çalışır. */
bool button_take_edge_flag(void);

/* Açılıştan (init'ten) beri ISR'in gördüğü kenar sayısı (tampon dolsa da artar) */
uint32_t button_edge_count(void);

/* Tampon dolu olduğu için kaydedilemeyen kenar sayısı */
uint32_t button_dropped_count(void);

/* Tampondaki kenarları eskiden yeniye en fazla max tane out'a taşır, taşınan sayıyı döndürür.
 * Beklemez. out NULL ya da max 0 ise 0. Tek tüketici görevden çağrılır. */
size_t button_read_edges(button_edge_t *out, size_t max);

/* Register'ları okur. out NULL ise bir şey yapmaz. */
void button_read_regs(button_regs_t *out);

/* Kurulumun beklenen değerlerde olup olmadığı: IO_MUX MCU_SEL = 2, FUN_IE = 1, FUN_PU = FUN_PD = 0;
 * TOUCH_PAD0 RUE = 1, RDE = 0, MUX_SEL = 0; GPIO_PIN4 INT_TYPE = 3, INT_ENA = yalnızca kesmenin
 * bağlı olduğu çekirdeğin biti, WAKEUP_ENABLE = 0; GPIO_ENABLE bit 4 = 0. Pin seviyesi kontrol
 * edilmez (buton o an basılı olabilir). */
bool button_reg_check(const button_regs_t *r);

#endif /* BUTTON_H */

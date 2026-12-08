/*
 * i2c_bus.h - I2C master veri yolu sürücüsü (genel amaçlı; mpu6500 sürücüsü de kullanır)
 *
 * ESP-IDF v5.5.6 yeni I2C master sürücüsü (driver/i2c_master.h) üzerinde çalışır. Port ve pinler
 * board_pins.h'ten (PD_I2C_PORT, PD_PIN_I2C_SDA, PD_PIN_I2C_SCL), hız ve zaman aşımı
 * app_config.h'ten (PD_I2C_FREQ_HZ, PD_I2C_TIMEOUT_MS) gelir.
 *
 * Tek veri yolu vardır (modül içinde static). Bütün çağrılar eşzamanlıdır (blocking) ve en fazla
 * i2c_bus_timeout_ms() kadar bekler. Yazdırma yapmaz; sonuç esp_err_t ile döner.
 *
 * Hata kodları (ESP-IDF v5.5.6 i2c_master.c / i2c_common.c kaynağından):
 *   ESP_ERR_NOT_ALLOWED   i2c_bus_init başarıyla çağrılmadı (probe, add_device, recover). Bu sürücü
 *                         seçer; ESP-IDF I2C master yolu bu kodu hiç döndürmez, ayırt edilebilir.
 *   ESP_ERR_INVALID_ARG   geçersiz argüman (NULL, adres > 0x7F, len == 0).
 *   i2c_bus_init:         ESP_ERR_INVALID_STATE (port başka yerde alınmış), ESP_ERR_NOT_FOUND (boş
 *                         port yok), ESP_ERR_NO_MEM.
 *   i2c_bus_probe:        ESP_ERR_NOT_FOUND (adres ACK vermedi), ESP_ERR_TIMEOUT (hat zaman aşımı ya
 *                         da veri yolu kilidi alınamadı).
 *   i2c_bus_add_device:   ESP_ERR_NO_MEM.
 *   i2c_bus_read_regs / i2c_bus_write_reg:
 *                         ESP_ERR_INVALID_STATE  cihaz NACK verdi YA DA donanım/yazılım zaman aşımı
 *                                                (ESP-IDF ikisini ayırmaz; ESP_FAIL dönmez),
 *                         ESP_ERR_TIMEOUT        yalnızca veri yolu kilidi alınamadı.
 *   i2c_bus_recover:      ESP_ERR_INVALID_STATE (bus clear süresinde bitmedi).
 */
#ifndef I2C_BUS_H
#define I2C_BUS_H

#include <stddef.h>
#include <stdint.h>

#include "esp_err.h"

/* Bir cihazın tutamacı. ESP-IDF'in i2c_master_dev_handle_t ile aynı türdür (aynı struct etiketi);
 * başlık ESP-IDF I2C başlığını içermesin diye yalnızca ileri bildirim. */
typedef struct i2c_master_dev_t *i2c_bus_dev_t;

/* Veri yolunu kurar (iç pull-up açık, glitch filtresi). İkinci çağrı bir şey yapmaz, ESP_OK döner. */
esp_err_t i2c_bus_init(void);

/* 7 bit adresi yoklar (START + adres + STOP; ESP-IDF probe 100 kHz kullanır).
 * ESP_OK: cihaz ACK verdi. ESP_ERR_NOT_FOUND: ACK yok. ESP_ERR_NOT_ALLOWED: init yok.
 * Diğerleri: veri yolu hatası. */
esp_err_t i2c_bus_probe(uint8_t addr);

/* 7 bit adresli cihazı PD_I2C_FREQ_HZ hızıyla veri yoluna ekler, tutamacı *out'a yazar. */
esp_err_t i2c_bus_add_device(uint8_t addr, i2c_bus_dev_t *out);

/* reg'den başlayarak len byte okur: yaz(reg) + tekrarlı START + oku(len). len > 0. */
esp_err_t i2c_bus_read_regs(i2c_bus_dev_t dev, uint8_t reg, uint8_t *buf, size_t len);

/* Tek register yazar: yaz(reg, val). */
esp_err_t i2c_bus_write_reg(i2c_bus_dev_t dev, uint8_t reg, uint8_t val);

/* Takılmış veri yolunu kurtarır (ESP-IDF i2c_master_bus_reset: SCL darbeleri + FSM reset).
 * PD_I2C_ERRORS_TO_RECOVER kararını çağıran verir. */
esp_err_t i2c_bus_recover(void);

/* ESP-IDF'e verilen gerçek zaman aşımı, ms. PD_I2C_TIMEOUT_MS'ten küçük olmaz; FreeRTOS tick'ine
 * yuvarlanır ve en az 2 tick'tir (ayrıntı i2c_bus.c). */
int i2c_bus_timeout_ms(void);

#endif /* I2C_BUS_H */

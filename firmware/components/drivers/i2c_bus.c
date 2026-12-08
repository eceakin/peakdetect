/*
 * i2c_bus.c - I2C master veri yolu sürücüsü (bkz. i2c_bus.h)
 *
 * ESP-IDF v5.5.6 driver/i2c_master.h (esp_driver_i2c). Öneri Bölüm 13'teki I2C0 register
 * ayarlarını (MS_MODE, SCL periyotları, komut listesi, zaman aşımı) ESP-IDF sürücüsü yapar.
 *
 * Zaman aşımı (ESP-IDF v5.5.6 i2c_master.c'den): xfer_timeout_ms içeride pdMS_TO_TICKS() ile tick'e
 * çevrilir ve olay kuyruğu o kadar tick beklenir. CONFIG_FREERTOS_HZ = 100'de pdMS_TO_TICKS(2) = 0
 * olur; 0 tick beklemek işlem bitmeden ESP_ERR_TIMEOUT demektir. 1 tick de güvenli değildir (bir
 * sonraki tick kesmesi hemen gelebilir). Bu yüzden PD_I2C_TIMEOUT_MS yukarı tick'e yuvarlanır,
 * üstüne 1 tick eklenir: bekleme en az PD_I2C_TIMEOUT_MS olur. 100 Hz'de 20 ms, 1000 Hz'de 3 ms.
 * Zaman aşımı yalnızca hata durumunda tükenir; normal okuma onu beklemez.
 *
 * printf yok. ESP-IDF sürücüsünün kendi ESP_LOGx satırları log seviyesi NONE ile kapalıdır.
 */
#include "i2c_bus.h"

#include <stdbool.h>

#include "driver/i2c_master.h"
#include "freertos/FreeRTOS.h"

#include "app_config.h"
#include "board_pins.h"

/* ESP-IDF glitch filtresi: bundan kısa darbeler yok sayılır (birim: I2C modül saati çevrimi,
 * APB 80 MHz -> 7 çevrim ~ 88 ns). ESP-IDF belgesindeki tipik değer. */
#define I2C_BUS_GLITCH_IGNORE_CNT 7

#define I2C_BUS_ADDR_7BIT_MAX 0x7F

/* PD_I2C_TIMEOUT_MS -> tick (yukarı yuvarla) + 1 tick -> ms (bkz. dosya başı) */
#define I2C_BUS_WAIT_TICKS ((PD_I2C_TIMEOUT_MS + portTICK_PERIOD_MS - 1) / portTICK_PERIOD_MS + 1)
#define I2C_BUS_WAIT_MS ((int)(I2C_BUS_WAIT_TICKS * portTICK_PERIOD_MS))

/* "i2c_bus_init çağrılmadı" kodu. ESP_ERR_INVALID_STATE olamaz: ESP-IDF v5.5.6 onu NACK ve zaman
 * aşımı için döndürür (i2c_master.c s_i2c_transaction_start). ESP_ERR_NOT_ALLOWED ESP-IDF I2C
 * master yolunda hiç dönmez, bu yüzden ayırt edilebilir. */
#define I2C_BUS_ERR_NOT_INIT ESP_ERR_NOT_ALLOWED

static i2c_master_bus_handle_t s_bus;

esp_err_t i2c_bus_init(void)
{
    if (s_bus != NULL) {
        return ESP_OK;
    }
    const i2c_master_bus_config_t cfg = {
        .i2c_port = PD_I2C_PORT,
        .sda_io_num = PD_PIN_I2C_SDA,
        .scl_io_num = PD_PIN_I2C_SCL,
        .clk_source = I2C_CLK_SRC_DEFAULT,
        .glitch_ignore_cnt = I2C_BUS_GLITCH_IGNORE_CNT,
        .intr_priority = 0,     /* sürücü seçer */
        .trans_queue_depth = 0, /* yalnızca eşzamanlı işlem */
        /* Ana pull-up modüldeki dirençlerdir (öneri Bölüm 6; iç pull-up 400 kHz için zayıf).
         * İç pull-up onlara paralel ek olarak açık kalır, zararı yok. */
        .flags.enable_internal_pullup = 1,
    };
    return i2c_new_master_bus(&cfg, &s_bus);
}

esp_err_t i2c_bus_probe(uint8_t addr)
{
    if (s_bus == NULL) {
        return I2C_BUS_ERR_NOT_INIT;
    }
    if (addr > I2C_BUS_ADDR_7BIT_MAX) {
        return ESP_ERR_INVALID_ARG;
    }
    return i2c_master_probe(s_bus, addr, I2C_BUS_WAIT_MS);
}

esp_err_t i2c_bus_add_device(uint8_t addr, i2c_bus_dev_t *out)
{
    if (s_bus == NULL) {
        return I2C_BUS_ERR_NOT_INIT;
    }
    if (out == NULL || addr > I2C_BUS_ADDR_7BIT_MAX) {
        return ESP_ERR_INVALID_ARG;
    }
    const i2c_device_config_t dev_cfg = {
        .dev_addr_length = I2C_ADDR_BIT_LEN_7,
        .device_address = addr,
        .scl_speed_hz = PD_I2C_FREQ_HZ,
        .scl_wait_us = 0, /* 0: ESP-IDF varsayılan donanım zaman aşımı */
    };
    return i2c_master_bus_add_device(s_bus, &dev_cfg, out);
}

esp_err_t i2c_bus_read_regs(i2c_bus_dev_t dev, uint8_t reg, uint8_t *buf, size_t len)
{
    if (dev == NULL || buf == NULL || len == 0) {
        return ESP_ERR_INVALID_ARG;
    }
    return i2c_master_transmit_receive(dev, &reg, sizeof reg, buf, len, I2C_BUS_WAIT_MS);
}

esp_err_t i2c_bus_write_reg(i2c_bus_dev_t dev, uint8_t reg, uint8_t val)
{
    if (dev == NULL) {
        return ESP_ERR_INVALID_ARG;
    }
    const uint8_t out[] = {reg, val};
    return i2c_master_transmit(dev, out, sizeof out, I2C_BUS_WAIT_MS);
}

esp_err_t i2c_bus_recover(void)
{
    if (s_bus == NULL) {
        return I2C_BUS_ERR_NOT_INIT;
    }
    return i2c_master_bus_reset(s_bus);
}

int i2c_bus_timeout_ms(void)
{
    return I2C_BUS_WAIT_MS;
}

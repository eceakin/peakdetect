/*
 * mpu6500.h - MPU-6500 IMU sürücüsü (genel amaçlı; ileride sampling_task 200 Hz'de kullanır)
 *
 * i2c_bus üzerinden çalışır. Adres board_pins.h'ten (PD_MPU_ADDR). Ayarlar öneri Bölüm 14:
 * PWR_MGMT_1 = 0x01 (PLL saat), SMPLRT_DIV = 4 (1 kHz / 5 = 200 Hz), CONFIG DLPF_CFG = 2,
 * ACCEL_CONFIG2 = 0x02, GYRO_CONFIG = 0x08 (±500 °/s), ACCEL_CONFIG = 0x10 (±8 g).
 * Ölçek app_config.h'teki PD_ACCEL_LSB_PER_G (4096) ve PD_GYRO_DPS10_* (65.5 LSB = 1 °/s) ile aynıdır.
 *
 * Yazdırma yapmaz; sonuç esp_err_t ile döner. Tekrar deneme (PD_I2C_RETRIES) ve veri yolu
 * kurtarma (PD_I2C_ERRORS_TO_RECOVER) kararını çağıran verir; sürücü her çağrıda tek işlem yapar.
 * WHO_AM_I'nin beklenen değerle (PD_WHO_AM_I_EXPECTED) karşılaştırılması da çağıranındır.
 *
 * Hata kodları: i2c_bus.h'tekiler, ek olarak
 *   ESP_ERR_NOT_ALLOWED       mpu6500_init cihazı veri yoluna ekleyemedi ya da hiç çağrılmadı.
 *   ESP_ERR_INVALID_RESPONSE  mpu6500_init: yazılan bir ayar register'ı geri okununca farklı çıktı.
 */
#ifndef MPU6500_H
#define MPU6500_H

#include <stdint.h>

#include "esp_err.h"
#include "pd_types.h" /* imu_raw_t */

/* Veri yolunu kurar (i2c_bus_init), cihazı PD_MPU_ADDR'de ekler, ayar register'larını öneri
 * Bölüm 14 sırasıyla yazar ve her birini geri okuyup doğrular. Tekrar çağrılabilir: cihaz bir kez
 * eklenir, ayarlar her çağrıda yeniden yazılır (ör. hata sonrası yeniden kurulum). */
esp_err_t mpu6500_init(void);

/* WHO_AM_I register'ını (0x75) okur, *id'ye yazar. mpu6500_init ayar yazarken hata verse bile
 * cihaz eklenmişse çalışır. */
esp_err_t mpu6500_read_who_am_i(uint8_t *id);

/* 0x3B'den 14 byte'lık tek burst okur (ACCEL_X..Z, TEMP, GYRO_X..Z; big-endian) ve *out'a çözer.
 * Hata olursa *out değişmez. Beklemez; tek I2C işlemi (400 kHz'de ~0.4 ms). */
esp_err_t mpu6500_read_raw(imu_raw_t *out);

#endif /* MPU6500_H */

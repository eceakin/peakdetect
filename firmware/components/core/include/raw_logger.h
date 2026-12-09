/*
 * raw_logger.h - LOG modu 16 byte'lık ham veri çerçevesi üreticisi (yol haritası 6.6)
 *
 * Saf mantık modülüdür: ESP-IDF'e, donanıma ve saate dokunmaz; PC'de test edilir.
 * Her 5 ms tick'te ham IMU örneğini ve bayrakları docs/protocol.md Sürüm 3 biçiminde
 * 16 byte'lık ikili çerçeveye dönüştürür (frame_from_raw + frame_pack).
 *
 * Kurallar (docs/protocol.md Bölüm 2):
 *   - seq: 0..255, her çerçevede +1, 255'ten sonra 0'a sarar.
 *   - flags bit 1:0 = karar (gesture_t; yalnızca kabul edilen hareketin tick'inde, yoksa 0).
 *   - flags bit 2   = buton işareti (PD_FLAG_BUTTON).
 *   - flags bit 3   = doymuş örnek (PD_FLAG_SATURATED).
 *   - flags bit 4   = yerçekimi tahmini donuk (PD_FLAG_FROZEN).
 *   - flags bit 5   = sensör okuma hatası (PD_FLAG_SENSOR_ERR); eksenler bir önceki başarılı
 *                     örnektir, açılıştan beri hiç başarılı örnek yoksa 0'dır.
 *   - flags bit 7:6 = ayrılmış, her zaman 0.
 *
 * Durum modül içinde static tutulur; testler arasında raw_logger_reset() çağrılır.
 */
#ifndef RAW_LOGGER_H
#define RAW_LOGGER_H

#include <stdbool.h>
#include <stdint.h>

#include "app_config.h"
#include "pd_types.h"

/* Tek bir 5 ms tick'inin ham çerçeve girdisi */
typedef struct {
    const imu_raw_t *raw; /* ham IMU örneği, LSB (sensor_err true ise yok sayılır; NULL olabilir) */
    gesture_t decision;   /* bu tick'te kabul edilen hareket; yoksa GESTURE_NONE */
    bool button_mark;     /* buton basılı / işaret bayrağı (bit 2) */
    bool saturated;       /* eksen doyma bayrağı (bit 3) */
    bool gravity_frozen;  /* yerçekimi tahmini donuk bayrağı (bit 4) */
    bool sensor_err;      /* I2C sensör okuma hatası bayrağı (bit 5) */
} raw_logger_in_t;

/* Modül durumunu sıfırlar: seq = 0, önceki başarılı örnek = 0. */
void raw_logger_reset(void);

/* Kaçırılan tik sayısı kadar seq sayacını ileri sarar (8 bit sarar).
 * Alıcı aradaki farkı kayıp çerçeve sayar, CSV satırı = 5 ms kuralı korunur. */
void raw_logger_skip(uint32_t missed_ticks);

/* Bir 16 byte'lık ham veri çerçevesi üretir ve seq sayacını +1 artırır.
 * in veya out NULL ise durum değişmez ve hiçbir şey yazılmaz. */
void raw_logger_build(const raw_logger_in_t *in, uint8_t out[PD_FRAME_LEN]);

#endif /* RAW_LOGGER_H */

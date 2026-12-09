/*
 * settings_codec.h - NVS ayar blob'unun paketleme, çözme ve doğrulama kuralları
 *
 * Saf C modülü (ESP-IDF başlığı yok; PC'de test edilir).
 *
 * Blob düzeni (PD_SETTINGS_BLOB_LEN = 16 byte, sabit sıra, little-endian, dolgu byte'ı yok):
 *   Byte 0     : version          (uint8_t, PD_SETTINGS_VERSION)
 *   Byte 1     : sensitivity      (uint8_t, sensitivity_t: 0..2)
 *   Byte 2..7  : gyro_bias[0..2]  (3 x int16_t, LE, LSB)
 *   Byte 8..13 : accel_scale[0..2](3 x int16_t, LE, Q10)
 *   Byte 14..15: crc              (uint16_t, LE, byte 0..13'ün CRC-16/CCITT-FALSE'ı)
 *
 * Hata politikası (settings_unpack):
 *   - LEN / CRC / VERSION : tüm yapı varsayılana (settings_default) döner.
 *   - RANGE               : yalnızca geçersiz alan varsayılana döner
 *                           (hassasiyet geçersizse SENS_MED, calib geçersizse varsayılan calib),
 *                           geçerli olan diğer alan korunur.
 *   - Her dönüş durumunda `out` geçerli bir settings_t taşır.
 */
#ifndef SETTINGS_CODEC_H
#define SETTINGS_CODEC_H

#include <stddef.h>
#include <stdint.h>

#include "app_config.h"
#include "pd_types.h"

typedef enum {
    SETTINGS_OK = 0,      /* geçerli kayıt çözüldü */
    SETTINGS_ERR_LEN,     /* blob uzunluğu PD_SETTINGS_BLOB_LEN değil (ya da in == NULL) */
    SETTINGS_ERR_CRC,     /* CRC-16 eşleşmedi */
    SETTINGS_ERR_VERSION, /* version != PD_SETTINGS_VERSION */
    SETTINGS_ERR_RANGE,   /* hassasiyet veya kalibrasyon aralık dışı; yalnızca geçersiz alan varsayılan */
} settings_status_t;

/* Varsayılan ayarları doldurur: sürüm güncel, SENS_MED, calib_set_default, geçerli CRC. */
void settings_default(settings_t *s);

/* Alanları tek tek, sabit sırada, little-endian olarak out'a yazar ve son 2 byte'a CRC-16 koyar. */
void settings_pack(const settings_t *s, uint8_t out[PD_SETTINGS_BLOB_LEN]);

/* Blob'u çözer ve doğrular. out NULL ise SETTINGS_ERR_LEN döner.
 * Diğer tüm durumlarda out her zaman geçerli bir ayar taşır. */
settings_status_t settings_unpack(const uint8_t *in, size_t len, settings_t *out);

#endif /* SETTINGS_CODEC_H */

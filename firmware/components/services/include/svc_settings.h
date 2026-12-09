/*
 * svc_settings.h - NVS kalıcı ayar servisi (yol haritası 6.3)
 *
 * Ayarları (hassasiyet + kalibrasyon) "pd" ad alanında tek "settings" blob'u
 * (PD_SETTINGS_BLOB_LEN byte) olarak saklar. Paketleme ve doğrulama core/settings_codec'tedir.
 *
 * Örnekleme yolu güvenliği:
 *   - svc_settings_get() ve svc_settings_request_save() kısa spinlock dışında beklemez;
 *     flash erişimi yapmazlar.
 *   - Gerçek nvs_set_blob + nvs_commit işi çekirdek 0'daki düşük öncelikli yazma görevinde
 *     ve yalnızca paketlenmiş baytlar değişmişse yapılır.
 */
#ifndef SVC_SETTINGS_H
#define SVC_SETTINGS_H

#include <stdbool.h>
#include <stdint.h>

#include "pd_types.h"

/* svc_settings_init() yükleme sonucu (açılışta CFG / ERR,NVS kararı için) */
typedef enum {
    SVC_SETTINGS_LOADED = 0, /* NVS'ten geçerli kayıt okundu */
    SVC_SETTINGS_EMPTY,      /* NVS'te henüz kayıt yoktu (ilk açılış); varsayılan kullanılıyor */
    SVC_SETTINGS_REPAIRED,   /* Kayıtta aralık dışı alan vardı (RANGE); geçersiz alan varsayılana döndü */
    SVC_SETTINGS_CORRUPT,    /* Kayıt bozuk ya da eski sürüm (LEN/CRC/VERSION); tamamen varsayılan */
    SVC_SETTINGS_IO_ERR,     /* NVS başlatma veya okuma hatası; varsayılan kullanılıyor */
} svc_settings_load_t;

/* NVS'i başlatır (gerekirse silip yeniden başlatır), "pd"/"settings" blob'unu okur ve
 * settings_unpack ile doğrular, çekirdek 0'daki yazma görevini başlatır.
 * Tekrar çağrılabilir (bring-up testlerinde bozuk kayıt yazdıktan sonra yeniden okuma için). */
svc_settings_load_t svc_settings_init(void);

/* Geçerli ayarların anlık kopyasını out'a yazar (beklemez). out NULL ise bir şey yapmaz. */
void svc_settings_get(settings_t *out);

/* Yeni ayarların arka planda NVS'e yazılmasını ister. Örnekleme yolundan çağrılır, BLOKLAMAZ.
 * Yazma görevi yalnızca paketlenmiş blob son kaydedilenden farklıysa flash'a yazar. */
void svc_settings_request_save(const settings_t *s);

/* Arka plan yazma görevinde başarısız olan nvs_open/nvs_set_blob/nvs_commit sayısı (FAULT_NVS). */
uint32_t svc_settings_write_errors(void);

/* Bekleyen veya sürmekte olan bir NVS yazma isteği var mı (test/bring-up beklemesi için). */
bool svc_settings_is_busy(void);

#endif /* SVC_SETTINGS_H */

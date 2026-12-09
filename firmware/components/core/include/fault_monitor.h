/*
 * fault_monitor.h - sensör ve döngü hatalarının izlenmesi, kurtarma kararları (yol haritası 6.7, iş 2.6)
 *
 * Saf mantıktır: donanıma dokunmaz, yalnızca NE YAPILACAĞINA karar verir. Uygulama (app) her
 * tick fault_monitor_update() çağırır ve dönen eylemleri (FM_ACT_*) sürücülerle uygular.
 *
 * Hata zinciri (öneri Bölüm 8 "I²C timeout + 3 retries + bus reset, then error LED and
 * watchdog reset"; Bölüm 16 "Fault handling" testi):
 *
 *   NORMAL ──(art arda PD_I2C_ERRORS_TO_RECOVER okuma hatası)──> veri yolu kurtarması (bir kez)
 *          ──(kurtarmadan sonra art arda PD_I2C_RETRIES hata daha)──> FAULT (FAULT_I2C)
 *   NORMAL ──(PD_STUCK_SAMPLES örnek birebir aynı)──> FAULT (FAULT_SENSOR_STUCK)
 *   Herhangi bir başarılı okuma hata sayacını sıfırlar.
 *
 *   FAULT: girişte ve sonra her PD_FAULT_RETRY_TICKS'te "veri yolu kurtarması + sensör yeniden
 *          kurulumu" istenir. App kurulumu yapıp sonucu fault_monitor_reinit_result() ile bildirir.
 *          Kurulum başarılı olduktan sonraki ilk başarılı okumada FAULT biter (FM_ACT_CLEARED).
 *          Kablo geri takılınca en geç ≈ PD_FAULT_RETRY_MS + 1 tick içinde toparlanılır
 *          (öneri: 1 s içinde).
 *   FAULT RUN/CALIBRATE'ten girildiyse ve PD_FAULT_RESET_TICKS boyunca sürerse bir kez
 *   FM_ACT_WDT_RESET istenir: app watchdog'u beslemeyi bırakır, donanım ≈ 500 ms'de reset atar.
 *   Açılışta (fault_monitor_force ile) girilen FAULT'ta reset istenmez: sensör yokken her
 *   açılışta yeniden reset döngüsüne girilmesin; denemeler sürer, sensör gelince RUN'a geçilir.
 *
 *   Döngü aşımı (tick bildirimi PD_LOOP_TIMEOUT_MS içinde gelmedi): FAULT moduna geçirmez,
 *   yalnızca uyarı (FM_ACT_REPORT + FAULT_LOOP_OVERRUN), en sık PD_FAULT_REPORT_MIN_TICKS'te bir.
 *   Gerçek bir kilitlenmeyi watchdog yakalar.
 *
 * FM_ACT_REPORT yalnızca bir şey OLDUĞUNDA bir kez gelir (FAULT girişinde ve uyarıda);
 * FAULT sürerken tekrarlanmaz. Durum modül içinde static tutulur; testler arasında
 * fault_monitor_reset() çağrılır.
 */
#ifndef FAULT_MONITOR_H
#define FAULT_MONITOR_H

#include <stdbool.h>
#include <stdint.h>

#include "pd_types.h"

/* Eylem bitleri (birden fazlası aynı tick'te gelebilir; app bu sırayla uygular) */
#define FM_ACT_NONE          0x00u
#define FM_ACT_REPORT        0x01u /* out->fault için ERR satırı gönder */
#define FM_ACT_BUS_RECOVER   0x02u /* I2C veri yolu kurtarması (9 SCL darbesi) */
#define FM_ACT_SENSOR_REINIT 0x04u /* sensörü yeniden kur + WHO_AM_I; sonucu fault_monitor_reinit_result ile bildir */
#define FM_ACT_CLEARED       0x08u /* FAULT bitti: sensör yeniden okunuyor */
#define FM_ACT_WDT_RESET     0x10u /* watchdog'u beslemeyi bırak (donanım reset'i) */

typedef struct {
    bool tick_missed;      /* bu döngüde tick bildirimi zaman aşımına uğradı (okuma yapılmadı) */
    bool read_attempted;   /* sensör okuması denendi (sensör kurulu değilse false) */
    bool read_ok;          /* okuma başarılı */
    const imu_raw_t *raw;  /* read_ok ise okunan ham örnek (LSB), değilse NULL olabilir */
    bool mode_is_run;      /* FAULT'a RUN/CALIBRATE'ten mi giriliyor (reset kararı için) */
} fm_input_t;

typedef struct {
    uint8_t actions;       /* FM_ACT_* bitleri */
    fault_t fault;         /* FM_ACT_REPORT varsa raporlanacak hata, yoksa FAULT_NONE */
} fm_output_t;

/* Durumu sıfırlar: NORMAL, sayaçlar 0. */
void fault_monitor_reset(void);

/* Dışarıdan FAULT'a sokar (ör. açılışta WHO_AM_I uymadı). Rapor üretmez (çağıran ERR'i zaten
 * gönderir). Hemen ilk tick'te kurulum denemesi istenir. Bu yoldan girilen FAULT'ta reset istenmez. */
void fault_monitor_force(fault_t f, pd_tick_t now);

/* Her tick bir kez çağrılır. out NULL olamaz. */
void fault_monitor_update(const fm_input_t *in, pd_tick_t now, fm_output_t *out);

/* App FM_ACT_SENSOR_REINIT'i uyguladıktan sonra sonucu bildirir (ok: kurulum + WHO_AM_I doğru). */
void fault_monitor_reinit_result(bool ok);

bool fault_monitor_active(void);       /* FAULT sürüyor mu */
fault_t fault_monitor_fault(void);     /* etkin hata (FAULT yoksa FAULT_NONE) */
uint32_t fault_monitor_recoveries(void); /* açılıştan beri FAULT'tan toparlanma sayısı */

#endif /* FAULT_MONITOR_H */

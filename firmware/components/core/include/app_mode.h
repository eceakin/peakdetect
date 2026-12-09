/*
 * app_mode.h - sistem mod durum makinesi geçiş kararı (saf mantık, ESP-IDF yok)
 *
 * Durum geçişleri:
 *   BOOT --(boot_done)--> SELFTEST
 *   SELFTEST --(who_am_i_checked && who_am_i_ok)--> CALIBRATE
 *   SELFTEST --(who_am_i_checked && !who_am_i_ok)--> FAULT
 *   CALIBRATE --(fault_active)--> FAULT
 *   CALIBRATE --(cal_done: OK veya FAIL, log_enabled && (log_requested || btn == BTN_HELD_AT_BOOT))--> LOG
 *   CALIBRATE --(cal_done: OK veya FAIL, aksi halde)--> RUN
 *     (Ekip kararı: açılışta ve uzun basışta kalibrasyon FAIL olsa da bias 0 ile devam edilir.)
 *   RUN --(fault_active)--> FAULT
 *   RUN --(btn == BTN_LONG)--> CALIBRATE
 *   RUN --(btn == BTN_SHORT)--> RUN (mod değişmez, yalnızca hassasiyet değişir)
 *   LOG --(herhangi bir girdi, sensör hatası dahil)--> LOG (çıkış yalnızca reset ile)
 *   FAULT --(!fault_active)--> RUN
 *
 * Hata kararını (ne zaman FAULT, ne zaman toparlandı) core/fault_monitor verir; burada yalnızca
 * onun sonucu (fault_active) mod geçişine çevrilir.
 *
 * Not: log_enabled = false (CONFIG_PD_LOG_MODE_ENABLE kapalı) ise LOG isteği yok sayılır
 * ve CALIBRATE'ten MODE_RUN'a geçilir.
 *
 * Saf fonksiyondur: modül içinde durum tutmaz, donanıma ve saate dokunmaz.
 */
#ifndef APP_MODE_H
#define APP_MODE_H

#include <stdbool.h>
#include <stdint.h>

#include "pd_types.h"

typedef struct {
    bool boot_done;         /* BOOT: açılış kurulumu tamamlandı */
    bool who_am_i_checked;  /* SELFTEST: WHO_AM_I kontrolü tamamlandı */
    bool who_am_i_ok;       /* SELFTEST: WHO_AM_I == PD_WHO_AM_I_EXPECTED ve init başarılı */
    bool cal_done;          /* CALIBRATE: kalibrasyon tamamlandı (OK veya FAIL) */
    bool cal_ok;            /* CALIBRATE: cal_done true iken OK/FAIL bilgisi */
    button_event_t btn;     /* buton olayı (BTN_NONE / SHORT / LONG / HELD_AT_BOOT) */
    bool fault_active;      /* fault_monitor_active(): hata sürüyor (RUN/CALIBRATE -> FAULT, FAULT -> RUN) */
    bool log_requested;     /* CALIBRATE: açılışta BTN_HELD_AT_BOOT ile LOG modu istendi */
    bool log_enabled;       /* CONFIG_PD_LOG_MODE_ENABLE: derlemede LOG modu etkin mi */
} app_mode_input_t;

/* Mevcut mod ve girdilere göre sonraki modu döndürür.
 * in NULL ise ya da cur geçersiz bir mod ise mevcut mod değişmez. */
sys_mode_t app_mode_next(sys_mode_t cur, const app_mode_input_t *in);

#endif /* APP_MODE_H */

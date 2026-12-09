/*
 * replay.h - kayıtlı (ya da yapay) IMU verisini firmware'in core zincirinden geçirir
 *
 *   CSV satırı -> imu_raw_t -> imu_convert -> gravity_filter -> gesture_detector
 *
 * Kartta çalışan kodun AYNISI (aynı .c dosyaları) PC'de çalışır. Böylece Adım 8'de
 * eşik değişiklikleri karta yüklenmeden önce bütün kayıtlarda denenir.
 *
 * Girdi CSV (decode.py çıktısı): ilk satır başlık. Sütun sırası serbest; gerekli
 * sütunlar ax, ay, az, gx, gy, gz (ham LSB). İsteğe bağlı: flags (bit 2 = buton
 * işareti). Diğer sütunlar yok sayılır. Her veri satırı bir örnektir (5 ms).
 *
 * Çıktı CSV:
 *   normal :  t_ms,gesture,margin_pct
 *             (yalnızca kabul edilen hareketler)
 *   --all  :  t_ms,result,reason,margin_pct,peak_mg,ax_pos,ax_abs,az_pos,az_abs,
 *             wy_abs,since_marker_ms
 *             (açılan her pencere; tepe değerler analyze.py için;
 *              since_marker_ms: son buton işaretinden bu yana geçen süre, yoksa -1)
 */
#ifndef REPLAY_H
#define REPLAY_H

#include <stdbool.h>
#include <stdio.h>

#include "pd_types.h"

/* --th geçersiz kılma bit maskesi (thresholds_t alanları) */
enum {
    REPLAY_TH_TRIGGER_MG    = 1u << 0,
    REPLAY_TH_TRIGGER_W     = 1u << 1,
    REPLAY_TH_WEB_W_MIN     = 1u << 2,
    REPLAY_TH_WEB_A_MAX     = 1u << 3,
    REPLAY_TH_ICE_A_MIN     = 1u << 4,
    REPLAY_TH_FIRE_A_MIN    = 1u << 5,
    REPLAY_TH_DOMINANCE_X10 = 1u << 6,
};

typedef struct {
    sensitivity_t sens;
    calib_t calib;        /* ham kayıtlar bias'sız gelir; gerekirse CAL satırındaki değerler */
    bool all_windows;     /* --all */
    /*
     * Eşik geçersiz kılma (--th):
     *   Karar: --sens ölçeklemesi geçersiz kılınan alanlara UYGULANMAZ.
     *   Önce sensitivity_apply(sens, &th) çalışır, sonra th_mask'ta 1 olan alanlar
     *   th_over'daki tam değerle değiştirilir. Böylece --th ile verilen sayı
     *   deneyde birebir o değer olarak test edilir; diğer alanlar --sens'i korur.
     */
    unsigned th_mask;
    thresholds_t th_over;
} replay_opts_t;

typedef struct {
    long frames;      /* işlenen örnek */
    long bad_lines;   /* okunamayan satır (atlanır, zaman yine ilerler) */
    long windows;     /* açılan pencere */
    long events[4];   /* gesture_t ile indekslenir: [1] WEB, [2] ICE, [3] FIRE */
    long rejects[5];  /* reject_reason_t ile indekslenir */
} replay_stats_t;

void replay_default_opts(replay_opts_t *o);

/*
 * "ad=değer[,ad=değer...]" dizgisini ayrıştırır; o->th_mask ve o->th_over'ı günceller.
 * Geçerli adlar: trigger_mg, trigger_w, web_w_min, web_a_max, ice_a_min, fire_a_min,
 * dominance_x10. Bilinmeyen ad, bozuk biçim ya da negatif/taşan değerde false döner.
 */
bool replay_parse_thresholds(const char *spec, replay_opts_t *o);

/* 0: tamam, -1: başlık okunamadı ya da gerekli sütun yok */
int replay_run(FILE *in, FILE *out, const replay_opts_t *o, replay_stats_t *st);

const char *replay_reason_name(reject_reason_t r);

#endif /* REPLAY_H */

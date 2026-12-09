/*
 * calibration.h - jiroskop bias kalibrasyonu (yol haritası 6.4, öneri Bölüm 7)
 *
 * Uzun basışta (BTN_LONG) başlar. Akış:
 *
 *   calibration_start()  ->  BEKLEME (PD_CALIB_SETTLE_MS)  ->  TOPLAMA (PD_CALIB_SAMPLES örnek)  ->  OK / FAIL
 *
 *   - BEKLEME: uzun basış parmak hâlâ butondayken gelir; bırakma hareketi ölçüme
 *     girmesin diye bu süredeki örnekler yok sayılır. Süre `now` ile ölçülür.
 *   - TOPLAMA: her ham örneğin jiroskop değerleri toplanır, eksen başına en küçük ve
 *     en büyük değer izlenir. Bias = toplam / örnek sayısı (en yakın tamsayıya yuvarlanır).
 *   - Erken FAIL: bir eksende (max - min) > PD_CALIB_MAX_SPREAD_LSB olursa el kıpırdamıştır
 *     (CAL_FAIL_MOVED). Doymuş örnek gelirse CAL_FAIL_SATURATED. İkisinde de toplamanın
 *     bitmesi beklenmez.
 *   - Toplama bitince sonuç calib_is_valid() ile denetlenir: |bias| > PD_GYRO_BIAS_LIMIT_LSB
 *     ise CAL_FAIL_RANGE (öyle bir kayıt NVS'ten de yüklenmezdi).
 *
 * İvme ölçeği (accel_scale) bu işlemde DEĞİŞMEZ: başlatırken verilen kalibrasyondan
 * aynen kopyalanır (ölçek düzeltmesi öneriye göre bir kez, ayrı yöntemle bulunur).
 *
 * Modül hiçbir şeyi kaydetmez ve hiçbir şey göndermez. OK'de yeni calib_t'yi
 * NVS'e yazmak, CAL satırını (line_cal) göndermek ve deseni çalmak ince servis
 * katmanının işidir. FAIL'de çağıran eski kalibrasyonla devam eder.
 *
 * Girdi ham örnektir (imu_raw_t, LSB): bias ham LSB cinsinden ölçülür, imu_convert
 * bunu ham değerden çıkarır. Bu yüzden kalibrasyon sırasında da eski bias uygulanmış
 * örnek DEĞİL, ham örnek verilir.
 *
 * Durum modül içinde static tutulur; testler arasında calibration_reset() çağrılır.
 */
#ifndef CALIBRATION_H
#define CALIBRATION_H

#include <stdbool.h>
#include <stdint.h>

#include "pd_types.h"

typedef enum {
    CAL_IDLE = 0,   /* başlatılmadı */
    CAL_SETTLING,   /* bırakma hareketi bekleniyor, örnekler yok sayılıyor */
    CAL_COLLECTING, /* örnek toplanıyor */
    CAL_DONE_OK,    /* bitti, sonuç geçerli */
    CAL_DONE_FAIL,  /* bitti, sonuç kullanılmaz */
} cal_status_t;

typedef enum {
    CAL_FAIL_NONE = 0,
    CAL_FAIL_MOVED,     /* bir eksende max - min > PD_CALIB_MAX_SPREAD_LSB */
    CAL_FAIL_SATURATED, /* doymuş örnek geldi (sert hareket) */
    CAL_FAIL_RANGE,     /* |bias| > PD_GYRO_BIAS_LIMIT_LSB, calib_is_valid() reddetti */
} cal_fail_t;

typedef struct {
    cal_status_t status;
    cal_fail_t fail;    /* yalnızca CAL_DONE_FAIL'de dolu */
    int16_t bias[3];    /* LSB, CAL satırındaki bx,by,bz. FAIL'de o ana kadar toplananların ortalaması (hiç yoksa 0) */
    calib_t calib;      /* yalnızca CAL_DONE_OK'de kullanılır: yeni bias + korunan accel_scale */
    uint16_t n_samples; /* toplanan örnek sayısı */
} cal_result_t;

/* Durumu sıfırlar (CAL_IDLE). */
void calibration_reset(void);

/*
 * Kalibrasyonu başlatır (önceki işlem yarım kaldıysa unutulur).
 * current: kullanılan kalibrasyon; accel_scale buradan korunur. NULL ise varsayılan ölçek.
 * now: başlama anı, tick.
 */
void calibration_start(const calib_t *current, pd_tick_t now);

/*
 * Bir ham örnek işler ve güncel durumu döndürür. Her tick'te bir çağrılır.
 * CAL_IDLE ya da bitmiş durumdayken örnek yok sayılır, durum değişmez.
 */
cal_status_t calibration_feed(const imu_raw_t *raw, pd_tick_t now);

/* Güncel durum ve sonuç. out NULL olamaz. */
void calibration_get(cal_result_t *out);

#endif /* CALIBRATION_H */

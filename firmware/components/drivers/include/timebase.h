/*
 * timebase.h - 200 Hz örnekleme tiki: Timer Group 0, Timer 0 (register seviyesinde)
 *
 * Öneri Bölüm 10/11/13: TG0 T0 alarmı her PD_TICK_MS'de (5 ms) bir kesme üretir; ISR yalnızca
 * kaydedilmiş görevi bildirir (vTaskNotifyGiveFromISR) ve hata ayıklama pinini (PD_PIN_DEBUG_TICK,
 * GPIO23) değiştirir -> pinde 100 Hz kare dalga. Görev ulTaskNotifyTake ile bekler; dönen değer
 * > 1 ise tik kaçmıştır.
 *
 * ESP-IDF gptimer API'si kullanılmaz: zamanlayıcının bütün ayarları TIMG0_* register'larına
 * doğrudan yazılır. Kesme kaynağı yalnızca esp_intr_alloc ile bir CPU kesmesine bağlanır
 * (ESP_INTR_FLAG_IRAM). Kesme, timebase_init()'i çağıran görevin çekirdeğine bağlanır; ürün
 * firmware'inde init sampling_task içinden (çekirdek 1) çağrılır.
 *
 * Bu arayüz yalnızca Timer 0'ı (örnekleme tiki) yönetir. Timer 1 (1 ms sistem tiki, öneri
 * Bölüm 10) ileride ayrı fonksiyonlarla eklenir; T0'ın kurulumu T1'in register'larına ve
 * INT_ENA'daki diğer bitlere dokunmaz.
 *
 * Yazdırma yapmaz: timebase_read_regs() yalnızca register değerlerini döndürür.
 */
#ifndef TIMEBASE_H
#define TIMEBASE_H

#include <stdbool.h>
#include <stdint.h>

#include "esp_err.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

/* Döküm ve kontrol için okunan register değerleri (ham 32 bit) */
typedef struct {
    uint32_t t0config;     /* TIMG0_T0CONFIG_REG: EN, INCREASE, AUTORELOAD, DIVIDER, INT_EN, ALARM_EN */
    uint32_t t0alarmlo;    /* TIMG0_T0ALARMLO_REG: alarm değeri, alt 32 bit (sayım) */
    uint32_t t0alarmhi;    /* TIMG0_T0ALARMHI_REG: alarm değeri, üst 32 bit (sayım) */
    uint32_t int_ena;      /* TIMG0_INT_ENA_TIMERS_REG: bit0 T0, bit1 T1, bit2 WDT, bit3 LACT */
    uint32_t perip_clk_en; /* DPORT_PERIP_CLK_EN_REG: bit13 TIMERGROUP (TG0) saati */
    bool clk_was_on;       /* timebase_init çağrıldığında TG0 saati zaten açık mıydı */
} timebase_regs_t;

/* TG0 saatini (kapalıysa) açar, T0'ı durmuş hâlde kurar: EN=0, sayaç 0, DIVIDER, INCREASE=1,
 * AUTORELOAD=1, LEVEL_INT_EN=1, ALARM_EN=1, alarm = PD_TIMEBASE_ALARM_COUNT; T0 kesme bayrağını
 * temizler, kaynağı esp_intr_alloc ile bağlar ve INT_ENA'da yalnızca T0 bitini açar.
 * Zamanlayıcıyı başlatmaz (timebase_start).
 * notify_task her tikte bildirilir. Hata: notify_task NULL -> ESP_ERR_INVALID_ARG; ikinci çağrı ->
 * ESP_ERR_INVALID_STATE; esp_intr_alloc hatası aynen döner. */
esp_err_t timebase_init(TaskHandle_t notify_task);

/* Sayacı sıfırlar, ALARM_EN ve EN'i 1 yapar: ilk tik PD_TICK_MS sonra gelir.
 * init yapılmadıysa ESP_ERR_INVALID_STATE. */
esp_err_t timebase_start(void);

/* EN=0: tikler durur (INT_ENA ve kesme bağlantısı kalır; timebase_start ile yeniden başlar). */
void timebase_stop(void);

/* Register'ları okur. out NULL ise bir şey yapmaz. */
void timebase_read_regs(timebase_regs_t *out);

/* Çalışan zamanlayıcının beklenen değerlerde olup olmadığı: T0CONFIG'te EN, INCREASE,
 * AUTORELOAD, LEVEL_INT_EN, ALARM_EN = 1, EDGE_INT_EN = 0, DIVIDER = PD_TIMEBASE_DIVIDER;
 * ALARM = PD_TIMEBASE_ALARM_COUNT; INT_ENA'da T0 biti 1; TG0 saati açık.
 * Not: donanım alarm anında ALARM_EN'i temizler, ISR yeniden set eder; okuma bu birkaç µs'lik
 * aralığa denk gelirse FAIL görülebilir (pratikte timebase_start'tan hemen sonra okunur). */
bool timebase_reg_check(const timebase_regs_t *r);

#endif /* TIMEBASE_H */

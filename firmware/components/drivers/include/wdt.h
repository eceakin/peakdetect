/*
 * wdt.h - TG0 MWDT (Timer Group 0 Main Watchdog Timer) register seviyesinde sürücü
 *
 * ESP-IDF'in esp_task_wdt API'si kullanılmaz (öneri Bölüm 13, Watchdog satırı).
 * Zaman aşımı app_config.h'teki PD_WDT_TIMEOUT_MS'ten gelir (500 ms).
 * Stage 0 dolduğunda doğrudan sistem reset'i (TG0WDT_SYS_RESET -> ESP_RST_TASK_WDT) üretir.
 *
 * Öneriden fark gerekçesi (öneri Bölüm 13: "stage-0 timeout 500 ms -> panic + system reset"):
 * ESP-IDF TWDT Stage 0'da kesme ile panik dökümü yapıp Stage 1'de reset atar. Register
 * seviyesindeki sürücüde ara kesme/panik aşaması yerine doğrudan Stage 0 = sistem reset'i
 * (WDT_STG0 = 3) seçilmiştir: ek ISR/panik karmaşıklığı ve UART'a protokol dışı panik metni
 * düşmesi önlenir; kesmeler veya CPU kilitlense bile 500 ms sonunda donanım kesin olarak
 * sistemi reset'ler ve açılışta BOOT,...,TASK_WDT satırıyla sebep raporlanır.
 *
 * NOT: ESP-IDF'in kendi Task Watchdog'u (TWDT) da TG0 MWDT'yi kullanır. Bu sürücüyü kullanan
 * projede sdkconfig.defaults içinde CONFIG_ESP_TASK_WDT_EN=n olmalıdır; yoksa iki taraf aynı
 * register'lara yazar. Interrupt Watchdog (TG1 MWDT) bundan bağımsızdır ve açık kalabilir.
 *
 * Yazdırma yapmaz: wdt_read_regs() yalnızca register değerlerini döndürür, biçimlendirme
 * çağıranındır. Örnekleme yolunda bekleme yoktur.
 */
#ifndef WDT_H
#define WDT_H

#include <stdbool.h>
#include <stdint.h>

#include "esp_err.h"

/* Döküm ve doğrulama için okunan register değerleri (ham 32 bit) */
typedef struct {
    uint32_t perip_clk_en; /* DPORT_PERIP_CLK_EN_REG: bit 13 = TG0 saati */
    uint32_t wdtconfig0;   /* TIMG0_WDTCONFIG0_REG: EN, STG0..3, reset süreleri, FLASHBOOT */
    uint32_t wdtconfig1;   /* TIMG0_WDTCONFIG1_REG: bit [31:16] = CLK_PRESCALE */
    uint32_t wdtconfig2;   /* TIMG0_WDTCONFIG2_REG: STG0_HOLD (1 µs/sayım -> µs) */
    uint32_t wdtwprotect;  /* TIMG0_WDTWPROTECT_REG: 0x50D83AA1 dışı = yazma koruması kilitli */
    bool clk_was_on;       /* wdt_init() anında TG0 saati zaten açık mıydı */
} wdt_regs_t;

/* TG0 MWDT'yi PD_WDT_TIMEOUT_MS zaman aşımı ve Stage 0 = sistem reset'i ile başlatır.
 * TG0 saatini yalnızca kapalıysa açar, hiçbir zaman reset'lemez (esp_timer LAC ve timebase T0
 * aynı gruptadır). Tekrar çağrılabilir. */
esp_err_t wdt_init(void);

/* Watchdog sayacını sıfırlar (TIMG0_WDTFEED_REG). wdt_init() çağrılmadıysa bir şey yapmaz. */
void wdt_feed(void);

/* Watchdog'u durdurur (TIMG0_WDTCONFIG0_REG.WDT_EN = 0). */
void wdt_stop(void);

/* İlgili TG0 MWDT ve DPORT register'larını okur. out NULL ise bir şey yapmaz. */
void wdt_read_regs(wdt_regs_t *out);

/* Okunan register'ların wdt_init() sonrası beklenen kurulumla uyuştuğunu doğrular.
 * r NULL ise false döner. */
bool wdt_reg_check(const wdt_regs_t *r);

#endif /* WDT_H */

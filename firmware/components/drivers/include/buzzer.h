/*
 * buzzer.h - Pasif buzzer'ın register seviyesinde LEDC sürücüsü (GPIO18, LSTIMER0 + LSCH0)
 *
 * ESP-IDF'in driver/ledc.h ve driver/gpio.h API'leri kullanılmaz (öneri Bölüm 13, LEDC ve
 * GPIO / IO_MUX satırları). Pin, kanal ve çözünürlük yalnızca board_pins.h'ten gelir
 * (PD_PIN_BUZZER, PD_LEDC_TIMER, PD_LEDC_CHANNEL, PD_LEDC_DUTY_RES_BITS, PD_LEDC_DUTY_50).
 *
 * Yazdırma yapmaz: buzzer_read_regs() yalnızca register değerlerini döndürür, biçimlendirme
 * çağıranındır. Örnekleme yolunda bekleme yoktur.
 */
#ifndef BUZZER_H
#define BUZZER_H

#include <stdbool.h>
#include <stdint.h>

#include "esp_err.h"

/* Döküm ve doğrulama için okunan register değerleri (ham 32 bit) */
typedef struct {
    uint32_t perip_clk_en;  /* DPORT_PERIP_CLK_EN_REG: bit 11 = LEDC saati */
    uint32_t ledc_conf;     /* LEDC_CONF_REG: bit 0 = APB_CLK_SEL (1 = 80 MHz) */
    uint32_t lstimer0_conf; /* LEDC_LSTIMER0_CONF_REG: DUTY_RES, DIV_NUM, PAUSE, RST, TICK_SEL */
    uint32_t lsch0_conf0;   /* LEDC_LSCH0_CONF0_REG: TIMER_SEL, SIG_OUT_EN, IDLE_LV */
    uint32_t lsch0_hpoint;  /* LEDC_LSCH0_HPOINT_REG: yükselme noktası (0) */
    uint32_t lsch0_duty;    /* LEDC_LSCH0_DUTY_REG: görev oranı (21.4 sabit noktalı) */
    uint32_t gpio_enable;   /* GPIO_ENABLE_REG: GPIO0-31 çıkış etkin bitleri */
    uint32_t func_out_sel;  /* GPIO_FUNC18_OUT_SEL_CFG_REG: matris çıkış seçimi (LEDC_LS_SIG_OUT0) */
    uint32_t io_mux;        /* IO_MUX_GPIO18_REG: MCU_SEL, FUN_IE, FUN_PU/PD */
} buzzer_regs_t;

/* LEDC çevre birimi saatini açar, LSTIMER0 + LSCH0'ı 10 bit çözünürlük ve 80 MHz APB kaynağıyla
 * kurar, GPIO18'i GPIO matrisi üzerinden LEDC_LS_SIG_OUT0 çıkışına bağlar ve susturur (IDLE_LV=0).
 * Tekrar çağrılabilir. */
esp_err_t buzzer_init(void);

/* Verilen frekansta (Hz) %50 görev oranlı kare dalga başlatır.
 * freq_hz == 0 ise buzzer_stop() çağırır ve ESP_OK döner.
 * Frekans 10 bit / 10.8 bölücü aralığı dışındaysa (yaklaşık 77..78125 Hz) ESP_ERR_INVALID_ARG
 * döner. buzzer_init() çağrılmadıysa ESP_ERR_INVALID_STATE döner. */
esp_err_t buzzer_tone(uint32_t freq_hz);

/* Çıkışı susturur (SIG_OUT_EN = 0, IDLE_LV = 0 -> GPIO18 düşük) ve zamanlayıcıyı duraklatır. */
void buzzer_stop(void);

/* İlgili LEDC, DPORT ve GPIO/IO_MUX register'larını okur. out NULL ise bir şey yapmaz. */
void buzzer_read_regs(buzzer_regs_t *out);

/* Okunan register'ların buzzer_init() sonrası beklenen kurulumla uyuştuğunu doğrular.
 * out NULL ise false döner. */
bool buzzer_reg_check(const buzzer_regs_t *r);

#endif /* BUZZER_H */

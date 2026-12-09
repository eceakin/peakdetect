/*
 * buzzer.c - Pasif buzzer'ın register seviyesinde LEDC sürücüsü (bkz. buzzer.h)
 *
 * Kullanılan register'lar (ESP32 TRM, LED PWM Controller & GPIO/IO_MUX; adresler ESP-IDF v5.5.6
 * soc/esp32/register/soc/ledc_reg.h, dport_reg.h, gpio_reg.h, io_mux_reg.h):
 * - DPORT_PERIP_CLK_EN_REG.LEDC_CLK_EN (bit 11) : LEDC çevre birimi saati
 * - DPORT_PERIP_RST_EN_REG.LEDC_RST (bit 11)    : LEDC çevre birimi reset'i
 * - LEDC_CONF_REG.APB_CLK_SEL (bit 0)           : 1 = slow_clk kaynağı 80 MHz APB_CLK
 * - LEDC_LSTIMER0_CONF_REG : DUTY_RES (4:0) = 10 bit, DIV_NUM (22:5) = 10.8 sabit noktalı
 *   bölücü = 80 MHz / (1024 * f), PAUSE (23), RST (24), TICK_SEL (25) = 1 (slow_clk),
 *   PARA_UP (26) = 1 (parametreleri düşük hızlı saat alanına kilitle)
 * - LEDC_LSCH0_CONF0_REG   : TIMER_SEL (1:0) = 0 (LSTIMER0), SIG_OUT_EN (2), IDLE_LV (3) = 0,
 *   PARA_UP (4) = 1
 * - LEDC_LSCH0_HPOINT_REG  : 0 (sayaç 0'da çıkış yüksek)
 * - LEDC_LSCH0_DUTY_REG    : [24:4] tam, [3:0] kesir -> %50 = 512 << 4 = 0x2000
 * - LEDC_LSCH0_CONF1_REG   : DUTY_INC=1, DUTY_NUM=1, DUTY_CYCLE=1, DUTY_SCALE=0, DUTY_START (31)
 * - GPIO_FUNC18_OUT_SEL_CFG_REG : OUT_SEL = LEDC_LS_SIG_OUT0_IDX (79), OEN_SEL = 0
 * - GPIO_PIN18_REG.PAD_DRIVER   : 0 = push-pull
 * - IO_MUX_GPIO18_REG           : MCU_SEL = 2 (PIN_FUNC_GPIO), FUN_PU = FUN_PD = FUN_IE = 0
 * - GPIO_ENABLE_W1TS_REG        : bit 18 = 1 (çıkış etkin)
 *
 * printf yok.
 */
#include "buzzer.h"

#include <stddef.h>

#include "freertos/FreeRTOS.h"
#include "freertos/portmacro.h"
#include "soc/dport_access.h" /* DPORT_REG_READ, DPORT_SET/CLEAR_PERI_REG_MASK */
#include "soc/dport_reg.h"    /* DPORT_PERIP_CLK_EN_REG, DPORT_LEDC_CLK_EN/RST */
#include "soc/gpio_periph.h"  /* GPIO_PIN_MUX_REG[] */
#include "soc/gpio_reg.h"
#include "soc/gpio_sig_map.h" /* LEDC_LS_SIG_OUT0_IDX */
#include "soc/io_mux_reg.h"
#include "soc/ledc_reg.h"
#include "soc/soc.h" /* REG_READ, REG_WRITE, REG_SET_BIT, REG_CLR_BIT, BIT */

#include "app_config.h"
#include "board_pins.h"

/* GPIO_FUNCn_OUT_SEL_CFG_REG ve GPIO_PINn_REG pin başına bir 32 bit register (led.c ile aynı) */
#define BUZZER_GPIO_REG_STRIDE 4 /* byte */
#define BUZZER_MAX_PIN_LOW_BANK 31

/* LEDC bölücü 10.8 sabit noktalı (en düşük 8 bit kesir); en küçük geçerli değer 1.0 (256) */
#define BUZZER_DIV_FRAC_BITS 8
#define BUZZER_DIV_MIN_Q8 (1u << BUZZER_DIV_FRAC_BITS)
#define BUZZER_DIV_MAX_Q8 LEDC_DIV_NUM_LSTIMER0_V /* 0x3FFFF */

/* LEDC_LSCH0_DUTY_REG: bit [24:4] tam kısım, bit [3:0] kesir kısım */
#define BUZZER_DUTY_FRAC_BITS 4

/* Sabit görev oranı yüklemesi için CONF1 alanları (fade yok: 1 adım, ölçek 0) */
#define BUZZER_CONF1_STATIC                                                                        \
    (LEDC_DUTY_INC_LSCH0 | (1u << LEDC_DUTY_NUM_LSCH0_S) | (1u << LEDC_DUTY_CYCLE_LSCH0_S))

/* MHz -> Hz dönüşüm katsayısı */
#define BUZZER_MHZ_TO_HZ 1000000ULL

_Static_assert(PD_PIN_BUZZER <= BUZZER_MAX_PIN_LOW_BANK,
               "buzzer.c GPIO0-31 bankasini surer (GPIO_ENABLE/GPIO_OUT)");
_Static_assert(PD_LEDC_TIMER == 0 && PD_LEDC_CHANNEL == 0,
               "buzzer.c LSTIMER0 ve LSCH0 register'larini kullanir");
_Static_assert(PD_LEDC_DUTY_RES_BITS >= 1 && PD_LEDC_DUTY_RES_BITS <= 20,
               "LEDC cozunurlugu 1..20 bit olmali");
_Static_assert(PD_LEDC_DUTY_50 == (1u << (PD_LEDC_DUTY_RES_BITS - 1)),
               "PD_LEDC_DUTY_50 %50 gorev orani olmali");

static portMUX_TYPE s_lock = portMUX_INITIALIZER_UNLOCKED;
static bool s_inited;

static inline uint32_t func_out_sel_reg(uint32_t pin)
{
    return GPIO_FUNC0_OUT_SEL_CFG_REG + pin * BUZZER_GPIO_REG_STRIDE;
}

static inline uint32_t gpio_pin_reg(uint32_t pin)
{
    return GPIO_PIN0_REG + pin * BUZZER_GPIO_REG_STRIDE;
}

/* 10.8 sabit noktalı DIV_NUM = round((f_apb * 2^8) / (2^DUTY_RES * freq_hz)).
 * Aralık dışındaysa 0 döner. */
static uint32_t calc_div_q8(uint32_t freq_hz)
{
    if (freq_hz == 0u) {
        return 0u;
    }
    const uint64_t num = ((uint64_t)PD_APB_CLK_MHZ * BUZZER_MHZ_TO_HZ) << BUZZER_DIV_FRAC_BITS;
    const uint64_t den = (uint64_t)freq_hz << PD_LEDC_DUTY_RES_BITS;
    const uint64_t div_q8 = (num + den / 2u) / den;
    if (div_q8 < BUZZER_DIV_MIN_Q8 || div_q8 > BUZZER_DIV_MAX_Q8) {
        return 0u;
    }
    return (uint32_t)div_q8;
}

esp_err_t buzzer_init(void)
{
    const uint32_t pin = PD_PIN_BUZZER;
    const uint32_t mux = GPIO_PIN_MUX_REG[pin];

    portENTER_CRITICAL(&s_lock);

    /* 1) LEDC çevre birimi saatini aç ve temiz başlangıç için reset darbesi ver */
    DPORT_SET_PERI_REG_MASK(DPORT_PERIP_CLK_EN_REG, DPORT_LEDC_CLK_EN);
    DPORT_SET_PERI_REG_MASK(DPORT_PERIP_RST_EN_REG, DPORT_LEDC_RST);
    DPORT_CLEAR_PERI_REG_MASK(DPORT_PERIP_RST_EN_REG, DPORT_LEDC_RST);

    /* 2) slow_clk kaynağı = 80 MHz APB_CLK (varsayılan 0 = 8 MHz RC) */
    REG_SET_BIT(LEDC_CONF_REG, LEDC_APB_CLK_SEL);

    /* 3) LSTIMER0: 10 bit çözünürlük, TICK_SEL = 1 (slow_clk), başlangıçta duraklatılmış;
     *    RST bitini önce 1 sonra 0 yaparak sayacı sıfırla, PARA_UP ile kilitle */
    const uint32_t timer_base =
        LEDC_TICK_SEL_LSTIMER0 | LEDC_LSTIMER0_PAUSE |
        ((uint32_t)PD_LEDC_DUTY_RES_BITS << LEDC_LSTIMER0_DUTY_RES_S);
    REG_WRITE(LEDC_LSTIMER0_CONF_REG, timer_base | LEDC_LSTIMER0_RST);
    REG_WRITE(LEDC_LSTIMER0_CONF_REG, timer_base);
    REG_SET_BIT(LEDC_LSTIMER0_CONF_REG, LEDC_LSTIMER0_PARA_UP);

    /* 4) LSCH0: LSTIMER0 seçili, IDLE_LV = 0 (susturulunca düşük), SIG_OUT_EN = 0 (sessiz),
     *    HPOINT = 0, DUTY = 0, PARA_UP ile kilitle */
    REG_WRITE(LEDC_LSCH0_HPOINT_REG, 0u);
    REG_WRITE(LEDC_LSCH0_DUTY_REG, 0u);
    REG_WRITE(LEDC_LSCH0_CONF1_REG, BUZZER_CONF1_STATIC);
    const uint32_t ch_off =
        ((uint32_t)PD_LEDC_TIMER << LEDC_TIMER_SEL_LSCH0_S) | LEDC_PARA_UP_LSCH0;
    REG_WRITE(LEDC_LSCH0_CONF0_REG, ch_off);

    /* 5) GPIO18'i LEDC_LS_SIG_OUT0 çıkışına bağla (OEN_SEL = 0 -> GPIO_ENABLE'dan) */
    REG_WRITE(GPIO_OUT_W1TC_REG, BIT(pin));
    REG_WRITE(func_out_sel_reg(pin), LEDC_LS_SIG_OUT0_IDX);
    REG_CLR_BIT(gpio_pin_reg(pin), GPIO_PIN0_PAD_DRIVER);
    REG_CLR_BIT(mux, FUN_PU | FUN_PD | FUN_IE);
    PIN_FUNC_SELECT(mux, PIN_FUNC_GPIO);
    REG_WRITE(GPIO_ENABLE_W1TS_REG, BIT(pin));

    s_inited = true;

    portEXIT_CRITICAL(&s_lock);
    return ESP_OK;
}

esp_err_t buzzer_tone(uint32_t freq_hz)
{
    if (!s_inited) {
        return ESP_ERR_INVALID_STATE;
    }
    if (freq_hz == 0u) {
        buzzer_stop();
        return ESP_OK;
    }

    const uint32_t div_q8 = calc_div_q8(freq_hz);
    if (div_q8 == 0u) {
        return ESP_ERR_INVALID_ARG;
    }

    portENTER_CRITICAL(&s_lock);

    /* 1) LSTIMER0: bölücü + 10 bit çözünürlük + 80 MHz slow_clk, çalışır durumda; PARA_UP */
    const uint32_t timer_val =
        LEDC_TICK_SEL_LSTIMER0 | (div_q8 << LEDC_DIV_NUM_LSTIMER0_S) |
        ((uint32_t)PD_LEDC_DUTY_RES_BITS << LEDC_LSTIMER0_DUTY_RES_S);
    REG_WRITE(LEDC_LSTIMER0_CONF_REG, timer_val);
    REG_SET_BIT(LEDC_LSTIMER0_CONF_REG, LEDC_LSTIMER0_PARA_UP);

    /* 2) LSCH0: HPOINT = 0, %50 görev oranı (512 << 4), SIG_OUT_EN = 1, DUTY_START = 1, PARA_UP */
    REG_WRITE(LEDC_LSCH0_HPOINT_REG, 0u);
    REG_WRITE(LEDC_LSCH0_DUTY_REG, ((uint32_t)PD_LEDC_DUTY_50 << BUZZER_DUTY_FRAC_BITS));
    if ((REG_READ(LEDC_LSCH0_CONF1_REG) & LEDC_DUTY_START_LSCH0) == 0u) {
        REG_WRITE(LEDC_LSCH0_CONF1_REG, BUZZER_CONF1_STATIC | LEDC_DUTY_START_LSCH0);
    }
    const uint32_t ch_on = ((uint32_t)PD_LEDC_TIMER << LEDC_TIMER_SEL_LSCH0_S) |
                           LEDC_SIG_OUT_EN_LSCH0 | LEDC_PARA_UP_LSCH0;
    REG_WRITE(LEDC_LSCH0_CONF0_REG, ch_on);

    portEXIT_CRITICAL(&s_lock);
    return ESP_OK;
}

void buzzer_stop(void)
{
    if (!s_inited) {
        return;
    }

    portENTER_CRITICAL(&s_lock);

    /* Çıkışı kapat (IDLE_LV = 0 -> GPIO18 düşük) ve zamanlayıcıyı duraklat */
    const uint32_t ch_off =
        ((uint32_t)PD_LEDC_TIMER << LEDC_TIMER_SEL_LSCH0_S) | LEDC_PARA_UP_LSCH0;
    REG_WRITE(LEDC_LSCH0_CONF0_REG, ch_off);

    REG_SET_BIT(LEDC_LSTIMER0_CONF_REG, LEDC_LSTIMER0_PAUSE);
    REG_SET_BIT(LEDC_LSTIMER0_CONF_REG, LEDC_LSTIMER0_PARA_UP);

    portEXIT_CRITICAL(&s_lock);
}

void buzzer_read_regs(buzzer_regs_t *out)
{
    if (out == NULL) {
        return;
    }
    out->perip_clk_en = DPORT_REG_READ(DPORT_PERIP_CLK_EN_REG);
    out->ledc_conf = REG_READ(LEDC_CONF_REG);
    out->lstimer0_conf = REG_READ(LEDC_LSTIMER0_CONF_REG);
    out->lsch0_conf0 = REG_READ(LEDC_LSCH0_CONF0_REG);
    out->lsch0_hpoint = REG_READ(LEDC_LSCH0_HPOINT_REG);
    out->lsch0_duty = REG_READ(LEDC_LSCH0_DUTY_REG);
    out->gpio_enable = REG_READ(GPIO_ENABLE_REG);
    out->func_out_sel = REG_READ(func_out_sel_reg(PD_PIN_BUZZER));
    out->io_mux = REG_READ(GPIO_PIN_MUX_REG[PD_PIN_BUZZER]);
}

bool buzzer_reg_check(const buzzer_regs_t *r)
{
    if (r == NULL) {
        return false;
    }
    const bool clk_ok = (r->perip_clk_en & DPORT_LEDC_CLK_EN) != 0u;
    const bool apb_ok = (r->ledc_conf & LEDC_APB_CLK_SEL) != 0u;
    const uint32_t res = (r->lstimer0_conf & LEDC_LSTIMER0_DUTY_RES_M) >> LEDC_LSTIMER0_DUTY_RES_S;
    const bool timer_ok = (res == PD_LEDC_DUTY_RES_BITS) &&
                          ((r->lstimer0_conf & LEDC_TICK_SEL_LSTIMER0) != 0u) &&
                          ((r->lstimer0_conf & LEDC_LSTIMER0_RST) == 0u);
    const uint32_t tsel = (r->lsch0_conf0 & LEDC_TIMER_SEL_LSCH0_M) >> LEDC_TIMER_SEL_LSCH0_S;
    const bool ch_ok = (tsel == PD_LEDC_TIMER) &&
                       ((r->lsch0_conf0 & LEDC_IDLE_LV_LSCH0) == 0u) &&
                       (r->lsch0_hpoint == 0u);
    const bool en_ok = (r->gpio_enable & BIT(PD_PIN_BUZZER)) != 0u;
    const uint32_t out_sel = (r->func_out_sel & GPIO_FUNC0_OUT_SEL_M) >> GPIO_FUNC0_OUT_SEL_S;
    const bool mat_ok = (out_sel == LEDC_LS_SIG_OUT0_IDX);
    const uint32_t mcu_sel = (r->io_mux & MCU_SEL_M) >> MCU_SEL_S;
    const bool mux_ok = (mcu_sel == PIN_FUNC_GPIO);

    return clk_ok && apb_ok && timer_ok && ch_ok && en_ok && mat_ok && mux_ok;
}

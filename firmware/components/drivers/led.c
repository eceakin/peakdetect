/*
 * led.c - Dört LED'in register seviyesinde sürücüsü (bkz. led.h)
 *
 * Kullanılan register'lar (ESP32 TRM, GPIO & IO_MUX; adresler ESP-IDF v5.5.6
 * soc/esp32/register/soc/gpio_reg.h ve io_mux_reg.h):
 * - GPIO_ENABLE_REG / GPIO_ENABLE_W1TS_REG : çıkış etkin (GPIO0-31, bit n = GPIOn)
 * - GPIO_OUT_REG / GPIO_OUT_W1TS_REG / GPIO_OUT_W1TC_REG : çıkış seviyesi
 * - GPIO_FUNCn_OUT_SEL_CFG_REG : GPIO matrisi; OUT_SEL = 256 (SIG_GPIO_OUT_IDX) "çevre birimi
 *   sinyali yok, GPIO_OUT bitini sür" demektir. OEN_SEL = 0: çıkış etkinliği GPIO_ENABLE'dan.
 * - GPIO_PINn_REG.PAD_DRIVER : 0 = push-pull (1 olsaydı open-drain)
 * - IO_MUX_GPIOn_REG : MCU_SEL (bit 14:12) = 2 GPIO fonksiyonu; FUN_IE, FUN_PU, FUN_PD
 * ESP-IDF'in gpio_output_enable()'ı da aynı üç adımı yapar (matrix_out_default, output_enable,
 * func_sel); burada gpio_* API'si yerine doğrudan REG_* makroları kullanılır.
 *
 * printf yok.
 */
#include "led.h"

#include <stddef.h>

#include "soc/gpio_periph.h" /* GPIO_PIN_MUX_REG[]: GPIO numarası -> IO_MUX register adresi */
#include "soc/gpio_reg.h"
#include "soc/gpio_sig_map.h" /* SIG_GPIO_OUT_IDX */
#include "soc/io_mux_reg.h"
#include "soc/soc.h" /* REG_READ, REG_WRITE, REG_SET_FIELD, REG_CLR_BIT, BIT */

#include "board_pins.h"

/* GPIO_FUNCn_OUT_SEL_CFG_REG ve GPIO_PINn_REG pin başına bir 32 bit register: ardışık adresler */
#define LED_REG_STRIDE 4 /* byte */

/* GPIO_ENABLE_REG / GPIO_OUT_REG yalnızca GPIO0-31'i kapsar; 32-39 ayrı register'dadır */
#define LED_MAX_PIN_LOW_BANK 31

_Static_assert(PD_PIN_LED_WEB <= LED_MAX_PIN_LOW_BANK && PD_PIN_LED_ICE <= LED_MAX_PIN_LOW_BANK &&
                   PD_PIN_LED_FIRE <= LED_MAX_PIN_LOW_BANK && PD_PIN_LED_ERR <= LED_MAX_PIN_LOW_BANK,
               "led.c yalnizca GPIO0-31 bankasini surer (GPIO_ENABLE/GPIO_OUT)");
_Static_assert(PD_LED_ON_LEVEL == 0 || PD_LED_ON_LEVEL == 1, "PD_LED_ON_LEVEL 0 ya da 1 olmali");

/* led_id_t sırasıyla pinler ve adlar */
static const uint8_t s_pins[LED_COUNT] = {
    [LED_WEB] = PD_PIN_LED_WEB,
    [LED_ICE] = PD_PIN_LED_ICE,
    [LED_FIRE] = PD_PIN_LED_FIRE,
    [LED_ERR] = PD_PIN_LED_ERR,
};

static const char *const s_names[LED_COUNT] = {
    [LED_WEB] = "WEB",
    [LED_ICE] = "ICE",
    [LED_FIRE] = "FIRE",
    [LED_ERR] = "ERR",
};

static inline bool led_id_valid(led_id_t id)
{
    return (unsigned)id < (unsigned)LED_COUNT;
}

static inline uint32_t func_out_sel_reg(uint32_t pin)
{
    return GPIO_FUNC0_OUT_SEL_CFG_REG + pin * LED_REG_STRIDE;
}

static inline uint32_t gpio_pin_reg(uint32_t pin)
{
    return GPIO_PIN0_REG + pin * LED_REG_STRIDE;
}

/* Pin seviyesini yazar: tek W1TS ya da W1TC yazması, okuma-değiştirme-yazma yok */
static inline void pin_write(uint32_t pin, bool level_high)
{
    REG_WRITE(level_high ? GPIO_OUT_W1TS_REG : GPIO_OUT_W1TC_REG, BIT(pin));
}

void led_init(void)
{
    for (int i = 0; i < LED_COUNT; i++) {
        const uint32_t pin = s_pins[i];
        const uint32_t mux = GPIO_PIN_MUX_REG[pin];

        /* 1) Önce sönük seviye: çıkış açıldığı anda LED yanıp sönmesin */
        pin_write(pin, PD_LED_ON_LEVEL == 0);

        /* 2) GPIO matrisi: çevre birimi sinyali yok, pin GPIO_OUT bitini sürer; ters çevirme yok,
         *    OEN_SEL = 0 -> çıkış etkinliği GPIO_ENABLE'dan gelir */
        REG_WRITE(func_out_sel_reg(pin), SIG_GPIO_OUT_IDX);

        /* 3) Push-pull (open-drain değil) */
        REG_CLR_BIT(gpio_pin_reg(pin), GPIO_PIN0_PAD_DRIVER);

        /* 4) IO_MUX: çekme dirençleri ve giriş kapalı (GPIO2'de açılışta pull-down açıktır),
         *    sürüş gücü (FUN_DRV) varsayılanında kalır; fonksiyon = GPIO */
        REG_CLR_BIT(mux, FUN_PU | FUN_PD | FUN_IE);
        PIN_FUNC_SELECT(mux, PIN_FUNC_GPIO);

        /* 5) Çıkışı aç */
        REG_WRITE(GPIO_ENABLE_W1TS_REG, BIT(pin));
    }
}

void led_set(led_id_t id, bool on)
{
    if (!led_id_valid(id)) {
        return;
    }
    /* Aktif yüksekte on -> yüksek; aktif düşükte on -> düşük */
    pin_write(s_pins[id], on == (PD_LED_ON_LEVEL == 1));
}

int led_pin(led_id_t id)
{
    return led_id_valid(id) ? (int)s_pins[id] : -1;
}

const char *led_name(led_id_t id)
{
    return led_id_valid(id) ? s_names[id] : "?";
}

void led_read_regs(led_regs_t *out)
{
    if (out == NULL) {
        return;
    }
    out->gpio_enable = REG_READ(GPIO_ENABLE_REG);
    out->gpio_out = REG_READ(GPIO_OUT_REG);
    for (int i = 0; i < LED_COUNT; i++) {
        out->io_mux[i] = REG_READ(GPIO_PIN_MUX_REG[s_pins[i]]);
        out->func_out_sel[i] = REG_READ(func_out_sel_reg(s_pins[i]));
    }
}

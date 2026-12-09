/*
 * button.c - Buton girişi (GPIO4), register seviyesinde (bkz. button.h)
 *
 * Kullanılan register'lar (ESP32 TRM, IO_MUX & GPIO, RTC IO; adresler ESP-IDF v5.5.6
 * soc/esp32/register/soc/gpio_reg.h, io_mux_reg.h, rtc_io_reg.h):
 * - IO_MUX_GPIO4_REG (GPIO_PIN_MUX_REG[4]): MCU_SEL (14:12) = 2 GPIO, FUN_IE (9) giriş etkin,
 *   FUN_PU (8) / FUN_PD (7)
 * - RTC_IO_TOUCH_PAD0_REG: RDE (28, pull-down, açılışta 1), RUE (27, pull-up, açılışta 0),
 *   MUX_SEL (19, 0 = pad dijital GPIO'ya bağlı), TO_GPIO (12, 0 = GPIO4 dijital kullanılabilir)
 * - GPIO_ENABLE_W1TC_REG: bit 4 -> çıkış kapalı
 * - GPIO_PIN4_REG: INT_ENA (17:13; bit 13 APP CPU, bit 15 PRO CPU), WAKEUP_ENABLE (10),
 *   INT_TYPE (9:7; 1 yükselen, 2 düşen, 3 her iki kenar)
 * - GPIO_STATUS_REG / GPIO_STATUS_W1TC_REG: GPIO0-31 kesme bayrakları; W1TC yalnızca 1 yazılan biti
 *   temizler
 * - GPIO_IN_REG: GPIO0-31 seviyeleri
 *
 * Çekme direnci neden RTCIO'dan (ESP-IDF v5.5.6 kaynağında doğrulandı, görev
 * 2026-12-09_bringup-button_reg bölüm 4):
 * - soc/esp32/include/soc/soc_caps.h:177-179: SOC_GPIO_SUPPORT_RTC_INDEPENDENT ESP32'de tanımlı
 *   değil; "On ESP32 those PADs which have RTC functions must set pullup/down/capability via RTC
 *   register".
 * - esp_driver_gpio/src/gpio.c:83-97 gpio_pullup_en(): rtc_gpio_is_valid_gpio(n) doğru ve
 *   SOC_GPIO_SUPPORT_RTC_INDEPENDENT yoksa IO_MUX'a (gpio_ll_pullup_en -> FUN_PU) değil
 *   rtc_gpio_pullup_en()'e gider.
 * - soc/esp32/rtc_io_periph.c:15 GPIO4 -> RTCIO_GPIO4_CHANNEL (= 10, rtc_io_channel.h:41);
 *   rtc_io_periph.c:66 rtc_io_desc[10] = {RTC_IO_TOUCH_PAD0_REG, ..., pullup RTC_IO_TOUCH_PAD0_RUE_M,
 *   pulldown RTC_IO_TOUCH_PAD0_RDE_M, ...}.
 * - hal/esp32/include/hal/rtc_io_ll.h:174-179 rtcio_ll_pullup_enable: SET_PERI_REG_MASK(reg, pullup).
 * - rtc_io_reg.h:1108 RDE "default: 1'd1": pull-down açılışta açık; temizlenmezse pull-up ile
 *   birlikte bölücü oluşur.
 * IO_MUX'taki FUN_PU/FUN_PD bu yüzden 0 bırakılır (ESP-IDF de RTC pininde onlara yazmaz).
 * Giriş yolu dijitaldir: FUN_IE IO_MUX'ta (gpio.c:206-210 gpio_input_enable -> gpio_ll_input_enable
 * -> PIN_INPUT_ENABLE), RTC mux'ı 0 (rtc_io_ll.h:57-65, rtc_gpio_deinit'in yaptığı).
 *
 * Kesme kaynağı ETS_GPIO_INTR_SOURCE bütün GPIO'larda ortaktır. ISR yalnızca kendi bitine bakar
 * ve yalnızca onu temizler; başka bir pin bu kaynağı kullanacaksa (ESP-IDF'in gpio_isr_service'i
 * dahil) tek bir dağıtıcı ISR'e geçmek gerekir (o zaman bu dosya güncellenir).
 *
 * printf yok.
 */
#include "button.h"

#include "esp_attr.h"
#include "esp_intr_alloc.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "soc/gpio_periph.h" /* GPIO_PIN_MUX_REG[] */
#include "soc/gpio_reg.h"
#include "soc/interrupts.h"  /* ETS_GPIO_INTR_SOURCE */
#include "soc/io_mux_reg.h"
#include "soc/rtc_io_reg.h"
#include "soc/soc.h"

#include "app_config.h"
#include "board_pins.h"

/* RTC_IO_TOUCH_PAD0_REG yalnızca GPIO4'ün pad register'ıdır (rtc_io_periph.c:66) */
_Static_assert(PD_PIN_BUTTON == 4, "button.c GPIO4'e ozgu RTC_IO_TOUCH_PAD0_REG'i surer");
_Static_assert(PD_BUTTON_PRESSED_LEVEL == 0 || PD_BUTTON_PRESSED_LEVEL == 1,
               "PD_BUTTON_PRESSED_LEVEL 0 ya da 1 olmali");

#define BTN_PIN PD_PIN_BUTTON
#define BTN_BIT BIT(BTN_PIN)
#define BTN_PIN_REG GPIO_PIN4_REG
#define BTN_RTC_PAD_REG RTC_IO_TOUCH_PAD0_REG

/* GPIO_PINn_REG.INT_TYPE değerleri (ESP32 TRM; gpio_int_type_t ile aynı) */
#define BTN_INT_TYPE_ANYEDGE 3u

/* GPIO_PINn_REG.INT_ENA bitleri (alan içi; hal/esp32 gpio_ll.h:39-41 GPIO_LL_*_CPU_INTR_ENA) */
#define BTN_INT_ENA_APP_CPU 0x01u /* bit 0 -> register bit 13 */
#define BTN_INT_ENA_PRO_CPU 0x04u /* bit 2 -> register bit 15 */

#define BTN_RING_MASK ((uint32_t)PD_BUTTON_EDGE_BUF_LEN - 1u)

/* Tampon, indeksler ve sayaçlar: ISR ve tüketici bu kilitle korunur */
static portMUX_TYPE s_lock = portMUX_INITIALIZER_UNLOCKED;

static button_edge_t s_ring[PD_BUTTON_EDGE_BUF_LEN]; /* DRAM (.bss), IRAM ISR'den yazılır */
static uint32_t s_head;      /* sıradaki yazma yeri (ISR) */
static uint32_t s_used;      /* tampondaki kayıt sayısı */
static uint32_t s_edges;     /* toplam kenar (yalnızca record_edges = true iken artar) */
static uint32_t s_dropped;   /* tampon dolu, kaydedilemeyen kenar */
static bool s_edge_flag;     /* ISR'in kaldırdığı "kenar oldu" bayrağı */
static bool s_record_edges;  /* true = bring-up kenar kaydı açık; false = ürün kipi (yalnızca bayrak) */
static intr_handle_t s_intr; /* NULL ise init yapılmadı */
static int s_core = -1;      /* kesmenin bağlandığı çekirdek */

static inline uint32_t int_ena_for_core(int core)
{
    return (core == 0) ? BTN_INT_ENA_PRO_CPU : BTN_INT_ENA_APP_CPU;
}

/* Seviye kesmesi (GPIO kaynağı). Status biti önce temizlenir: işlem sırasında gelen yeni kenar
 * bayrağı yeniden kurar, kaybolmaz. Ürün kipinde (s_record_edges == false) yalnızca s_edge_flag
 * kaldırılır (5.7 D4 kararı). */
static void IRAM_ATTR button_isr(void *arg)
{
    (void)arg;
    if ((REG_READ(GPIO_STATUS_REG) & BTN_BIT) == 0) {
        return; /* başka bir pinin kesmesi; ona dokunulmaz */
    }
    REG_WRITE(GPIO_STATUS_W1TC_REG, BTN_BIT);

    if (!s_record_edges) {
        portENTER_CRITICAL_ISR(&s_lock);
        s_edge_flag = true;
        portEXIT_CRITICAL_ISR(&s_lock);
        return;
    }

    const int64_t t_us = esp_timer_get_time(); /* IRAM'de (CONFIG_ESP_TIMER_IN_IRAM) */
    const uint8_t level = (uint8_t)((REG_READ(GPIO_IN_REG) >> BTN_PIN) & 1u);

    portENTER_CRITICAL_ISR(&s_lock);
    s_edge_flag = true;
    s_edges++;
    if (s_used < (uint32_t)PD_BUTTON_EDGE_BUF_LEN) {
        s_ring[s_head].t_us = t_us;
        s_ring[s_head].level = level;
        s_head = (s_head + 1u) & BTN_RING_MASK;
        s_used++;
    } else {
        s_dropped++;
    }
    portEXIT_CRITICAL_ISR(&s_lock);
}

esp_err_t button_init(bool record_edges)
{
    if (s_intr != NULL) {
        return ESP_ERR_INVALID_STATE;
    }
    const uint32_t mux = GPIO_PIN_MUX_REG[BTN_PIN];

    /* 1) Kesme kapalı, çıkış kapalı */
    REG_CLR_BIT(BTN_PIN_REG, GPIO_PIN4_INT_ENA_M | GPIO_PIN4_WAKEUP_ENABLE);
    REG_SET_FIELD(BTN_PIN_REG, GPIO_PIN4_INT_TYPE, 0);
    REG_WRITE(GPIO_ENABLE_W1TC_REG, BTN_BIT);

    /* 2) RTC pad: dijital GPIO yolunda, pull-down kapalı, pull-up açık (bkz. dosya başı) */
    REG_CLR_BIT(BTN_RTC_PAD_REG, RTC_IO_TOUCH_PAD0_MUX_SEL | RTC_IO_TOUCH_PAD0_TO_GPIO |
                                     RTC_IO_TOUCH_PAD0_RDE);
    REG_SET_BIT(BTN_RTC_PAD_REG, RTC_IO_TOUCH_PAD0_RUE);

    /* 3) IO_MUX: çekme yok (RTC pininde etkisiz), giriş etkin, fonksiyon = GPIO */
    REG_CLR_BIT(mux, FUN_PU | FUN_PD);
    REG_SET_BIT(mux, FUN_IE);
    PIN_FUNC_SELECT(mux, PIN_FUNC_GPIO);

    /* 4) Kip, bayrak, sayaçlar ve tampon (kesme açılmadan önce) */
    portENTER_CRITICAL(&s_lock);
    s_record_edges = record_edges;
    s_edge_flag = false;
    s_head = 0;
    s_used = 0;
    s_edges = 0;
    s_dropped = 0;
    portEXIT_CRITICAL(&s_lock);

    /* 5) Kaynağı bu görevin çekirdeğine bağla. Bu çağrının süresi (onlarca µs) pull-up'ın pad'i
     *    yükseğe çekmesine de yeter; INT_TYPE ondan sonra kurulur, açılıştaki düşük -> yüksek geçiş
     *    sahte kenar olarak sayılmaz. */
    const int core = xPortGetCoreID();
    const esp_err_t err =
        esp_intr_alloc(ETS_GPIO_INTR_SOURCE, ESP_INTR_FLAG_IRAM, button_isr, NULL, &s_intr);
    if (err != ESP_OK) {
        s_intr = NULL;
        return err;
    }
    s_core = core;

    /* 6) Her iki kenar, eski bayrağı temizle, sonra yalnızca bu çekirdeğe aç */
    REG_SET_FIELD(BTN_PIN_REG, GPIO_PIN4_INT_TYPE, BTN_INT_TYPE_ANYEDGE);
    REG_WRITE(GPIO_STATUS_W1TC_REG, BTN_BIT);
    REG_SET_FIELD(BTN_PIN_REG, GPIO_PIN4_INT_ENA, int_ena_for_core(core));

    return ESP_OK;
}

bool button_is_pressed(void)
{
    const uint32_t level = (REG_READ(GPIO_IN_REG) >> BTN_PIN) & 1u;
    return level == (uint32_t)PD_BUTTON_PRESSED_LEVEL;
}

bool button_take_edge_flag(void)
{
    portENTER_CRITICAL(&s_lock);
    const bool had_edge = s_edge_flag;
    s_edge_flag = false;
    portEXIT_CRITICAL(&s_lock);
    return had_edge;
}

uint32_t button_edge_count(void)
{
    portENTER_CRITICAL(&s_lock);
    const uint32_t n = s_edges;
    portEXIT_CRITICAL(&s_lock);
    return n;
}

uint32_t button_dropped_count(void)
{
    portENTER_CRITICAL(&s_lock);
    const uint32_t n = s_dropped;
    portEXIT_CRITICAL(&s_lock);
    return n;
}

size_t button_read_edges(button_edge_t *out, size_t max)
{
    if (out == NULL || max == 0) {
        return 0;
    }
    size_t n = 0;
    portENTER_CRITICAL(&s_lock);
    /* En eski kayıt: head - used (maskeyle sarar) */
    uint32_t tail = (s_head - s_used) & BTN_RING_MASK;
    while (s_used > 0 && n < max) {
        out[n++] = s_ring[tail];
        tail = (tail + 1u) & BTN_RING_MASK;
        s_used--;
    }
    portEXIT_CRITICAL(&s_lock);
    return n;
}

void button_read_regs(button_regs_t *out)
{
    if (out == NULL) {
        return;
    }
    out->io_mux = REG_READ(GPIO_PIN_MUX_REG[BTN_PIN]);
    out->rtcio_pad = REG_READ(BTN_RTC_PAD_REG);
    out->gpio_pin = REG_READ(BTN_PIN_REG);
    out->gpio_enable = REG_READ(GPIO_ENABLE_REG);
    out->gpio_in = REG_READ(GPIO_IN_REG);
    out->core = s_core;
}

bool button_reg_check(const button_regs_t *r)
{
    if (r == NULL || r->core < 0) {
        return false;
    }
    const uint32_t m = r->io_mux;
    const bool mux_ok = (((m >> MCU_SEL_S) & MCU_SEL_V) == PIN_FUNC_GPIO) && ((m & FUN_IE) != 0) &&
                        ((m & (FUN_PU | FUN_PD)) == 0);

    const uint32_t p = r->rtcio_pad;
    const bool pad_ok = ((p & RTC_IO_TOUCH_PAD0_RUE) != 0) &&
                        ((p & (RTC_IO_TOUCH_PAD0_RDE | RTC_IO_TOUCH_PAD0_MUX_SEL |
                               RTC_IO_TOUCH_PAD0_TO_GPIO)) == 0);

    const uint32_t g = r->gpio_pin;
    const bool pin_ok = (((g >> GPIO_PIN4_INT_TYPE_S) & GPIO_PIN4_INT_TYPE_V) == BTN_INT_TYPE_ANYEDGE) &&
                        (((g >> GPIO_PIN4_INT_ENA_S) & GPIO_PIN4_INT_ENA_V) == int_ena_for_core(r->core)) &&
                        ((g & GPIO_PIN4_WAKEUP_ENABLE) == 0);

    const bool out_off = (r->gpio_enable & BTN_BIT) == 0;

    return mux_ok && pad_ok && pin_ok && out_off;
}

/*
 * timebase.c - TG0 Timer 0 ile 200 Hz örnekleme tiki, register seviyesinde (bkz. timebase.h)
 *
 * Kullanılan register'lar (ESP32 TRM, Timer Group; adresler ESP-IDF v5.5.6
 * soc/esp32/register/soc/timer_group_reg.h ve dport_reg.h):
 * - DPORT_PERIP_CLK_EN_REG.TIMERGROUP_CLK_EN (bit 13): TG0 çevre birimi saati
 * - TIMG0_T0CONFIG_REG: EN (31), INCREASE (30), AUTORELOAD (29), DIVIDER (28:13),
 *   EDGE_INT_EN (12), LEVEL_INT_EN (11), ALARM_EN (10)
 * - TIMG0_T0LOADLO/HI_REG + TIMG0_T0LOAD_REG: sayaca yüklenecek değer; LOAD'a yazmak yükler
 * - TIMG0_T0ALARMLO/HI_REG: alarm değeri (64 bit sayım)
 * - TIMG0_INT_ENA_TIMERS_REG / INT_CLR_TIMERS_REG: bit 0 = T0 (INT_CLR yalnızca 1 yazılan biti
 *   temizler)
 * - GPIO_OUT_W1TS/W1TC_REG, GPIO_ENABLE_W1TS_REG, GPIO_FUNCn_OUT_SEL_CFG_REG, GPIO_PINn_REG,
 *   IO_MUX_GPIOn_REG: hata ayıklama pini (led.c ile aynı adımlar)
 *
 * TG0'daki diğer kullanıcılar (ESP-IDF v5.5.6 kaynağında doğrulandı, görev
 * 2026-12-09_bringup-tick_reg bölüm 4):
 * - esp_timer (ESP32'de CONFIG_ESP_TIMER_IMPL_TG0_LAC): TG0'ın LAC zamanlayıcısını
 *   (TIMG_LACT*_REG) ve INT_ENA/INT_CLR'nin LACT bitini (bit 3) kullanır. Açılışta (app_main'den
 *   önce) PERIPH_RCC_ACQUIRE_ATOMIC(PERIPH_TIMG0_MODULE) ile TG0 saatini açar ve TG0'ı reset'ler;
 *   referansı hiç bırakmaz, bu yüzden TG0 saati app_main'de zaten açıktır ve bir daha reset'lenmez.
 * - TWDT (task_wdt_impl_timergroup.c): TG0 MWDT (TIMG_WDT*_REG) ve INT_ENA/INT_CLR'nin WDT biti
 *   (bit 2). Saat referansı > 0 olduğu için init'te reset atmaz.
 * - IWDT: SOC_TIMER_GROUPS = 2 olduğu için TG1 MWDT; TG0'a dokunmaz.
 * T0 register'larına bunların hiçbiri dokunmaz. Ortak register'lardan INT_CLR yalnızca T0 bitine 1
 * yazılarak (W1C) temizlenir; INT_ENA'da T0 biti kritik bölgede okuma-değiştirme-yazma ile açılır.
 *
 * Saat biti burada yalnızca kapalıysa set edilir, hiçbir zaman temizlenmez ve TG0 reset'lenmez
 * (reset LAC'ı ve MWDT'yi de sıfırlardı).
 *
 * printf yok.
 */
#include "timebase.h"

#include <stddef.h>

#include "esp_attr.h"
#include "esp_intr_alloc.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "soc/dport_access.h" /* DPORT_REG_READ, DPORT_SET_PERI_REG_MASK */
#include "soc/dport_reg.h"    /* DPORT_PERIP_CLK_EN_REG, DPORT_TIMERGROUP_CLK_EN */
#include "soc/gpio_periph.h"  /* GPIO_PIN_MUX_REG[] */
#include "soc/gpio_reg.h"
#include "soc/gpio_sig_map.h" /* SIG_GPIO_OUT_IDX */
#include "soc/interrupts.h"   /* ETS_TG0_T0_LEVEL_INTR_SOURCE */
#include "soc/io_mux_reg.h"
#include "soc/soc.h"
#include "soc/timer_group_reg.h"

#include "app_config.h"
#include "board_pins.h"

#define TB_GROUP 0 /* Timer Group 0 (TIMG_*_REG(i) makrolarının i'si) */

/* GPIO_FUNCn_OUT_SEL_CFG_REG ve GPIO_PINn_REG pin başına bir 32 bit register (led.c ile aynı) */
#define TB_GPIO_REG_STRIDE 4 /* byte */
#define TB_MAX_PIN_LOW_BANK 31

_Static_assert(PD_PIN_DEBUG_TICK <= TB_MAX_PIN_LOW_BANK,
               "timebase.c hata ayiklama pinini GPIO0-31 bankasindan surer");
_Static_assert(PD_TIMEBASE_ALARM_COUNT > 0, "alarm sayimi pozitif olmali");

/* T0CONFIG'te bu sürücünün beklediği sabit bitler (EN ve ALARM_EN hariç) */
#define TB_CFG_BASE                                                                                \
    (TIMG_T0_INCREASE | TIMG_T0_AUTORELOAD | TIMG_T0_LEVEL_INT_EN |                                \
     (((uint32_t)PD_TIMEBASE_DIVIDER & TIMG_T0_DIVIDER_V) << TIMG_T0_DIVIDER_S))

/* T0CONFIG'te kontrol edilen alanlar */
#define TB_CFG_CHECK_MASK                                                                          \
    (TIMG_T0_EN | TIMG_T0_INCREASE | TIMG_T0_AUTORELOAD | TIMG_T0_DIVIDER_M |                      \
     TIMG_T0_EDGE_INT_EN | TIMG_T0_LEVEL_INT_EN | TIMG_T0_ALARM_EN)

/* T0CONFIG ve INT_ENA okuma-değiştirme-yazmaları için (ISR'deki ALARM_EN dahil) */
static portMUX_TYPE s_lock = portMUX_INITIALIZER_UNLOCKED;

static TaskHandle_t s_notify_task;   /* her tikte bildirilen görev */
static intr_handle_t s_intr;         /* esp_intr_alloc tanıtıcısı; NULL ise init yapılmadı */
static bool s_dbg_high;              /* hata ayıklama pininin son seviyesi (yalnızca ISR yazar) */
static bool s_clk_was_on;            /* init anında TG0 saati açık mıydı */

/* Hata ayıklama pinini düşük seviyede basit GPIO çıkışı yapar (led.c led_init adımları) */
static void debug_pin_init(void)
{
    const uint32_t pin = PD_PIN_DEBUG_TICK;
    const uint32_t mux = GPIO_PIN_MUX_REG[pin];

    REG_WRITE(GPIO_OUT_W1TC_REG, BIT(pin));
    REG_WRITE(GPIO_FUNC0_OUT_SEL_CFG_REG + pin * TB_GPIO_REG_STRIDE, SIG_GPIO_OUT_IDX);
    REG_CLR_BIT(GPIO_PIN0_REG + pin * TB_GPIO_REG_STRIDE, GPIO_PIN0_PAD_DRIVER);
    REG_CLR_BIT(mux, FUN_PU | FUN_PD | FUN_IE);
    PIN_FUNC_SELECT(mux, PIN_FUNC_GPIO);
    REG_WRITE(GPIO_ENABLE_W1TS_REG, BIT(pin));
    s_dbg_high = false;
}

/* Alarm ISR'i (seviye kesmesi). Yalnızca: T0 bayrağını temizle, ALARM_EN'i yeniden kur (donanım
 * alarm anında temizler; AUTORELOAD sayacı 0'a çekmiştir), hata ayıklama pinini değiştir,
 * görevi bildir. */
static void IRAM_ATTR timebase_isr(void *arg)
{
    (void)arg;
    BaseType_t woken = pdFALSE;

    REG_WRITE(TIMG_INT_CLR_TIMERS_REG(TB_GROUP), TIMG_T0_INT_CLR);

    portENTER_CRITICAL_ISR(&s_lock);
    REG_SET_BIT(TIMG_T0CONFIG_REG(TB_GROUP), TIMG_T0_ALARM_EN);
    portEXIT_CRITICAL_ISR(&s_lock);

    s_dbg_high = !s_dbg_high;
    REG_WRITE(s_dbg_high ? GPIO_OUT_W1TS_REG : GPIO_OUT_W1TC_REG, BIT(PD_PIN_DEBUG_TICK));

    vTaskNotifyGiveFromISR(s_notify_task, &woken);
    portYIELD_FROM_ISR(woken);
}

/* Sayacı 0'a yükler (EN = 0 iken ya da kritik bölgede çağrılır) */
static inline void counter_load_zero(void)
{
    REG_WRITE(TIMG_T0LOADLO_REG(TB_GROUP), 0);
    REG_WRITE(TIMG_T0LOADHI_REG(TB_GROUP), 0);
    REG_WRITE(TIMG_T0LOAD_REG(TB_GROUP), 1); /* herhangi bir değer yazmak yükler */
}

esp_err_t timebase_init(TaskHandle_t notify_task)
{
    if (notify_task == NULL) {
        return ESP_ERR_INVALID_ARG;
    }
    if (s_intr != NULL) {
        return ESP_ERR_INVALID_STATE;
    }
    s_notify_task = notify_task;

    /* 1) TG0 saati: esp_timer açılışta açmış olmalı. Kapalıysa yalnızca set et (temizleme ve
     *    reset yok). */
    s_clk_was_on = (DPORT_REG_READ(DPORT_PERIP_CLK_EN_REG) & DPORT_TIMERGROUP_CLK_EN) != 0;
    if (!s_clk_was_on) {
        DPORT_SET_PERI_REG_MASK(DPORT_PERIP_CLK_EN_REG, DPORT_TIMERGROUP_CLK_EN);
    }

    debug_pin_init();

    /* 2) Önce durdur (EN = 0), sonra ayarlar: DIVIDER yalnızca zamanlayıcı dururken değişmeli.
     *    ALARM_EN de 1 yazılır; EN = 0 iken sayaç ilerlemez, alarm oluşmaz. */
    portENTER_CRITICAL(&s_lock);
    REG_WRITE(TIMG_T0CONFIG_REG(TB_GROUP), 0);
    REG_WRITE(TIMG_T0CONFIG_REG(TB_GROUP), TB_CFG_BASE | TIMG_T0_ALARM_EN);
    counter_load_zero();
    REG_WRITE(TIMG_T0ALARMLO_REG(TB_GROUP), (uint32_t)PD_TIMEBASE_ALARM_COUNT);
    REG_WRITE(TIMG_T0ALARMHI_REG(TB_GROUP), 0);
    REG_WRITE(TIMG_INT_CLR_TIMERS_REG(TB_GROUP), TIMG_T0_INT_CLR);
    portEXIT_CRITICAL(&s_lock);

    /* 3) Kaynağı CPU kesmesine bağla (bu görevin çekirdeği); ISR ve verisi IRAM/DRAM'de */
    const esp_err_t err =
        esp_intr_alloc(ETS_TG0_T0_LEVEL_INTR_SOURCE, ESP_INTR_FLAG_IRAM, timebase_isr, NULL, &s_intr);
    if (err != ESP_OK) {
        s_intr = NULL;
        return err;
    }

    /* 4) INT_ENA: yalnızca T0 biti (T1, WDT, LACT bitleri korunur) */
    portENTER_CRITICAL(&s_lock);
    REG_SET_BIT(TIMG_INT_ENA_TIMERS_REG(TB_GROUP), TIMG_T0_INT_ENA);
    portEXIT_CRITICAL(&s_lock);

    return ESP_OK;
}

esp_err_t timebase_start(void)
{
    if (s_intr == NULL) {
        return ESP_ERR_INVALID_STATE;
    }
    portENTER_CRITICAL(&s_lock);
    REG_CLR_BIT(TIMG_T0CONFIG_REG(TB_GROUP), TIMG_T0_EN);
    counter_load_zero();
    REG_WRITE(TIMG_INT_CLR_TIMERS_REG(TB_GROUP), TIMG_T0_INT_CLR);
    REG_SET_BIT(TIMG_T0CONFIG_REG(TB_GROUP), TIMG_T0_ALARM_EN | TIMG_T0_EN);
    portEXIT_CRITICAL(&s_lock);
    return ESP_OK;
}

void timebase_stop(void)
{
    portENTER_CRITICAL(&s_lock);
    REG_CLR_BIT(TIMG_T0CONFIG_REG(TB_GROUP), TIMG_T0_EN);
    portEXIT_CRITICAL(&s_lock);
}

void timebase_read_regs(timebase_regs_t *out)
{
    if (out == NULL) {
        return;
    }
    out->t0config = REG_READ(TIMG_T0CONFIG_REG(TB_GROUP));
    out->t0alarmlo = REG_READ(TIMG_T0ALARMLO_REG(TB_GROUP));
    out->t0alarmhi = REG_READ(TIMG_T0ALARMHI_REG(TB_GROUP));
    out->int_ena = REG_READ(TIMG_INT_ENA_TIMERS_REG(TB_GROUP));
    out->perip_clk_en = DPORT_REG_READ(DPORT_PERIP_CLK_EN_REG);
    out->clk_was_on = s_clk_was_on;
}

bool timebase_reg_check(const timebase_regs_t *r)
{
    if (r == NULL) {
        return false;
    }
    const uint32_t cfg_expected = TB_CFG_BASE | TIMG_T0_ALARM_EN | TIMG_T0_EN;
    return ((r->t0config & TB_CFG_CHECK_MASK) == cfg_expected) &&
           (r->t0alarmlo == (uint32_t)PD_TIMEBASE_ALARM_COUNT) && (r->t0alarmhi == 0) &&
           ((r->int_ena & TIMG_T0_INT_ENA) != 0) &&
           ((r->perip_clk_en & DPORT_TIMERGROUP_CLK_EN) != 0);
}

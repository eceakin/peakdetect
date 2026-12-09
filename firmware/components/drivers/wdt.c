/*
 * wdt.c - TG0 MWDT register seviyesinde sürücü (bkz. wdt.h)
 *
 * Kullanılan register'lar (ESP32 TRM, Timer Group Watchdog; adresler ESP-IDF v5.5.6
 * soc/esp32/register/soc/timer_group_reg.h ve dport_reg.h):
 * - DPORT_PERIP_CLK_EN_REG.TIMERGROUP_CLK_EN (bit 13) : TG0 çevre birimi saati
 * - TIMG0_WDTCONFIG0_REG : WDT_EN (31) = 1, WDT_STG0 (30:29) = 3 (sistem reset'i),
 *   WDT_STG1..3 (28:23) = 0 (kapalı), WDT_EDGE/LEVEL_INT_EN (22:21) = 0,
 *   WDT_CPU_RESET_LENGTH (20:18) = 7 (3.2 µs), WDT_SYS_RESET_LENGTH (17:15) = 7 (3.2 µs),
 *   WDT_FLASHBOOT_MOD_EN (14) = 0
 * - TIMG0_WDTCONFIG1_REG : WDT_CLK_PRESCALE (31:16) = 80 (80 MHz / 80 = 1 MHz, 1 sayım = 1 µs)
 * - TIMG0_WDTCONFIG2_REG : WDT_STG0_HOLD (31:0) = PD_WDT_TIMEOUT_MS * 1000 (500 000 µs = 500 ms)
 * - TIMG0_WDTFEED_REG    : herhangi bir değer yazmak sayacı sıfırlar (besleme)
 * - TIMG0_WDTWPROTECT_REG: 0x50D83AA1 yazma kilidini açar, başka değer (0) tekrar kilitler
 * - TIMG0_INT_CLR_TIMERS_REG.WDT_INT_CLR (bit 2, W1C): olası eski kesme bayrağını temizler
 *
 * TG0 paylaşımı (timebase.c ile aynı kural): esp_timer TG0 LAC'ı, timebase TG0 T0'ı kullanır.
 * Bu yüzden TG0 saati yalnızca kapalıysa açılır, hiçbir zaman kapatılmaz ve TG0 reset'lenmez.
 *
 * printf yok.
 */
#include "wdt.h"

#include <stddef.h>

#include "freertos/FreeRTOS.h"
#include "freertos/portmacro.h"
#include "soc/dport_access.h" /* DPORT_REG_READ, DPORT_SET_PERI_REG_MASK */
#include "soc/dport_reg.h"    /* DPORT_PERIP_CLK_EN_REG, DPORT_TIMERGROUP_CLK_EN */
#include "soc/soc.h"          /* REG_READ, REG_WRITE */
#include "soc/timer_group_reg.h"

#include "app_config.h"

#define WDT_GROUP 0 /* Timer Group 0 (TIMG_*_REG(i) makrolarının i'si) */

/* Yazma koruması anahtarları (ESP32 TRM, TIMG_WDTWPROTECT_REG) */
#define WDT_WKEY_UNLOCK 0x50D83AA1u
#define WDT_WKEY_LOCK 0u

/* Stage eylem kodları (TIMG_WDT_STGn: 0=kapalı, 1=kesme, 2=CPU reset, 3=sistem reset) */
#define WDT_STG_OFF 0u
#define WDT_STG_RESET_SYS 3u

/* Reset darbe süresi seçimi: 7 = 3.2 µs (ESP-IDF mwdt_ll ile aynı) */
#define WDT_RESET_LEN_3200NS 7u

/* 80 MHz APB / 80 = 1 MHz (1 sayım = 1 µs); 500 ms = 500 000 sayım */
#define WDT_US_PER_MS 1000u
#define WDT_CLK_PRESCALE ((uint32_t)PD_APB_CLK_MHZ)
#define WDT_STG0_HOLD_US ((uint32_t)PD_WDT_TIMEOUT_MS * WDT_US_PER_MS)

/* WDTCONFIG0 için beklenen kurulum değeri */
#define WDT_CFG0_EXPECTED                                                                          \
    (TIMG_WDT_EN | (WDT_STG_RESET_SYS << TIMG_WDT_STG0_S) | (WDT_STG_OFF << TIMG_WDT_STG1_S) |     \
     (WDT_STG_OFF << TIMG_WDT_STG2_S) | (WDT_STG_OFF << TIMG_WDT_STG3_S) |                         \
     (WDT_RESET_LEN_3200NS << TIMG_WDT_CPU_RESET_LENGTH_S) |                                       \
     (WDT_RESET_LEN_3200NS << TIMG_WDT_SYS_RESET_LENGTH_S))

/* WDTCONFIG0'ta doğrulanan tüm bit alanları */
#define WDT_CFG0_CHECK_MASK                                                                        \
    (TIMG_WDT_EN | TIMG_WDT_STG0_M | TIMG_WDT_STG1_M | TIMG_WDT_STG2_M | TIMG_WDT_STG3_M |         \
     TIMG_WDT_EDGE_INT_EN | TIMG_WDT_LEVEL_INT_EN | TIMG_WDT_CPU_RESET_LENGTH_M |                  \
     TIMG_WDT_SYS_RESET_LENGTH_M | TIMG_WDT_FLASHBOOT_MOD_EN)

_Static_assert(PD_WDT_TIMEOUT_MS > 0, "PD_WDT_TIMEOUT_MS pozitif olmali");
_Static_assert(WDT_CLK_PRESCALE >= 2u && WDT_CLK_PRESCALE <= TIMG_WDT_CLK_PRESCALE_V,
               "WDT_CLK_PRESCALE 16 bit araliginda olmali");
_Static_assert((uint64_t)PD_WDT_TIMEOUT_MS * WDT_US_PER_MS <= 0xFFFFFFFFULL,
               "WDT_STG0_HOLD_US 32 bite sigmali");

static portMUX_TYPE s_lock = portMUX_INITIALIZER_UNLOCKED;
static bool s_inited;
static bool s_clk_was_on;

static inline void wdt_unlock(void)
{
    REG_WRITE(TIMG_WDTWPROTECT_REG(WDT_GROUP), WDT_WKEY_UNLOCK);
}

static inline void wdt_lock(void)
{
    REG_WRITE(TIMG_WDTWPROTECT_REG(WDT_GROUP), WDT_WKEY_LOCK);
}

esp_err_t wdt_init(void)
{
    portENTER_CRITICAL(&s_lock);

    /* 1) TG0 saati: esp_timer açılışta açmış olmalı. Kapalıysa yalnızca set et (reset yok). */
    s_clk_was_on = (DPORT_REG_READ(DPORT_PERIP_CLK_EN_REG) & DPORT_TIMERGROUP_CLK_EN) != 0u;
    if (!s_clk_was_on) {
        DPORT_SET_PERI_REG_MASK(DPORT_PERIP_CLK_EN_REG, DPORT_TIMERGROUP_CLK_EN);
    }

    /* 2) Yazma kilidini aç, yapılandırma sırasında watchdog'u durdur */
    wdt_unlock();
    REG_WRITE(TIMG_WDTCONFIG0_REG(WDT_GROUP), 0u);

    /* 3) Saat bölücü = 80 (1 µs/sayım), Stage 0 zaman aşımı = PD_WDT_TIMEOUT_MS * 1000 µs */
    REG_WRITE(TIMG_WDTCONFIG1_REG(WDT_GROUP), WDT_CLK_PRESCALE << TIMG_WDT_CLK_PRESCALE_S);
    REG_WRITE(TIMG_WDTCONFIG2_REG(WDT_GROUP), WDT_STG0_HOLD_US);

    /* 4) Olası eski kesme bayrağını temizle (W1C), sayacı sıfırla, Stage 0 = sistem reset ile aç */
    REG_WRITE(TIMG_INT_CLR_TIMERS_REG(WDT_GROUP), TIMG_WDT_INT_CLR);
    REG_WRITE(TIMG_WDTFEED_REG(WDT_GROUP), 1u);
    REG_WRITE(TIMG_WDTCONFIG0_REG(WDT_GROUP), WDT_CFG0_EXPECTED);

    /* 5) Yazma korumasını tekrar kilitle */
    wdt_lock();
    s_inited = true;

    portEXIT_CRITICAL(&s_lock);
    return ESP_OK;
}

void wdt_feed(void)
{
    portENTER_CRITICAL(&s_lock);
    if (s_inited) {
        wdt_unlock();
        REG_WRITE(TIMG_WDTFEED_REG(WDT_GROUP), 1u);
        wdt_lock();
    }
    portEXIT_CRITICAL(&s_lock);
}

void wdt_stop(void)
{
    portENTER_CRITICAL(&s_lock);
    wdt_unlock();
    REG_WRITE(TIMG_WDTCONFIG0_REG(WDT_GROUP), 0u);
    wdt_lock();
    s_inited = false;
    portEXIT_CRITICAL(&s_lock);
}

void wdt_read_regs(wdt_regs_t *out)
{
    if (out == NULL) {
        return;
    }
    portENTER_CRITICAL(&s_lock);
    out->perip_clk_en = DPORT_REG_READ(DPORT_PERIP_CLK_EN_REG);
    out->wdtconfig0 = REG_READ(TIMG_WDTCONFIG0_REG(WDT_GROUP));
    out->wdtconfig1 = REG_READ(TIMG_WDTCONFIG1_REG(WDT_GROUP));
    out->wdtconfig2 = REG_READ(TIMG_WDTCONFIG2_REG(WDT_GROUP));
    out->wdtwprotect = REG_READ(TIMG_WDTWPROTECT_REG(WDT_GROUP));
    out->clk_was_on = s_clk_was_on;
    portEXIT_CRITICAL(&s_lock);
}

bool wdt_reg_check(const wdt_regs_t *r)
{
    if (r == NULL) {
        return false;
    }
    const bool clk_ok = (r->perip_clk_en & DPORT_TIMERGROUP_CLK_EN) != 0u;
    const bool cfg0_ok = (r->wdtconfig0 & WDT_CFG0_CHECK_MASK) == WDT_CFG0_EXPECTED;
    const uint32_t prescale =
        (r->wdtconfig1 & TIMG_WDT_CLK_PRESCALE_M) >> TIMG_WDT_CLK_PRESCALE_S;
    const bool cfg1_ok = (prescale == WDT_CLK_PRESCALE);
    const bool cfg2_ok = (r->wdtconfig2 == WDT_STG0_HOLD_US);
    const bool lock_ok = (r->wdtwprotect != WDT_WKEY_UNLOCK);

    return clk_ok && cfg0_ok && cfg1_ok && cfg2_ok && lock_ok;
}

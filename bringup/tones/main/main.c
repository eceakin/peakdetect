/*
 * tones - Adım 5.8 bring-up
 *
 * Register seviyesindeki buzzer sürücüsünü (firmware/components/drivers/buzzer.c, GPIO18,
 * LEDC LSTIMER0 + LSCH0) kartta dener ve her tonun frekansını kart üzerinde PCNT ile ölçer:
 *   1. uart_link'i kurar, tek BOOT satırı gönderir (imu_id yer tutucu 0, 5.2/5.3 gibi).
 *   2. buzzer_init() çağırır; LEDC, DPORT ve GPIO/IO_MUX register'larını "# REG ..." satırlarıyla
 *      yazar ve "# REG CHECK=OK/FAIL" basar.
 *   3. PCNT (ESP-IDF pulse_cnt sürücüsü, yalnızca ölçüm aracı) kanalını GPIO18'e bağlar:
 *      pcnt_new_channel GPIO18'in giriş yolunu (FUN_IE=1) açarken LEDC çıkış yönlendirmesini ve
 *      GPIO_ENABLE bitini korur; böylece kart kendi ürettiği kare dalganın yükselen kenarlarını
 *      sayar.
 *   4. Sırayla 500, 1000, 1200, 1500, 2000 ve 2400 Hz tonlarını birer saniye çalar, her biri için:
 *        "# TONE hedef=<Hz> olculen=<Hz> sapma=<+|-><yüzde>%"
 *      satırını yazar. Tur sonunda "# TONE CHECK=OK/FAIL PASS=<p>/6" basar, 2 s bekleyip tekrarlar.
 *
 * Bitti kriteri (yol haritası 5.8): her ton duyuluyor ve ölçülen frekans hedefin ±%5 içinde.
 *
 * "#" önekli satırlar docs/protocol.md'de yoktur (bringup/README.md 5.8 istisnası). Biçimlendirme
 * yalnızca bu dosyadadır, porta yalnızca uart_link yazar (beklemez). printf yok.
 */
#include <inttypes.h>
#include <stdarg.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>

#include "driver/pulse_cnt.h"
#include "esp_err.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

#include "app_config.h"
#include "board_pins.h"
#include "buzzer.h"
#include "frame_codec.h"
#include "sysinfo.h"
#include "uart_link.h"

/* Bu bring-up'a özel sabitler */
#define BOOT_IMU_ID_PLACEHOLDER 0 /* WHO_AM_I yerine (5.2/5.3 ile aynı) */
#define TONE_SETTLE_MS 10         /* ms, ton başladıktan sonra ölçüm öncesi yerleşme */
#define TONE_MEASURE_MS 1000      /* ms, her tonun çalma ve PCNT ölçüm süresi (1 s) */
#define TONE_GAP_MS 200           /* ms, iki ton arası sessizlik */
#define TONE_ROUND_PAUSE_MS 2000  /* ms, turlar arası bekleme */
#define INIT_FAIL_RETRY_MS 1000   /* ms, init hatasında hata satırı tekrarı */
#define TOLERANCE_PCT_X100 500    /* %5.00 = 500 (yüzde * 100) */
#define PCNT_LOW_LIMIT (-1000)    /* sayım alt sınırı (sadece artan sayım, kullanılmaz) */
#define PCNT_HIGH_LIMIT 30000     /* sayım üst sınırı (2400 Hz * 1 s = 2400 << 30000) */
#define US_PER_SEC 1000000ULL
#define PCT_X100_SCALE 10000LL /* %1 = 100 -> diff * 10000 / hedef */

/* Döküm satırları için bit konumları (ledc_reg.h, dport_reg.h, gpio_reg.h, io_mux_reg.h ile aynı) */
#define DPORT_LEDC_CLK_BIT 11
#define LSTIMER_RES_MASK 0x1Fu
#define LSTIMER_TICK_BIT 25
#define GPIO_OUT_SEL_MASK 0x1FFu

static const uint32_t s_freqs_hz[] = {500u, 1000u, 1200u, 1500u, 2000u, 2400u};
#define TONE_COUNT (sizeof(s_freqs_hz) / sizeof(s_freqs_hz[0]))

static void emit(const char *fmt, ...) __attribute__((format(printf, 1, 2)));

static void emit(const char *fmt, ...)
{
    char line[PD_LINE_MAX + 1];
    va_list ap;
    va_start(ap, fmt);
    const int n = vsnprintf(line, sizeof line, fmt, ap);
    va_end(ap);
    if (n > 0 && (size_t)n <= PD_LINE_MAX) {
        (void)uart_link_write_line(line, (size_t)n);
    }
}

static inline uint32_t bit_of(uint32_t reg, int bit)
{
    return (reg >> bit) & 1u;
}

static void dump_regs(void)
{
    buzzer_regs_t r;
    buzzer_read_regs(&r);

    emit("# REG CLK_EN=0x%08" PRIX32 " b%d=%" PRIu32 " LEDC_CONF=0x%08" PRIX32 "\n", r.perip_clk_en,
         DPORT_LEDC_CLK_BIT, bit_of(r.perip_clk_en, DPORT_LEDC_CLK_BIT), r.ledc_conf);
    emit("# REG LSTIMER0_CONF=0x%08" PRIX32 " RES=%" PRIu32 " TICK=%" PRIu32 "\n", r.lstimer0_conf,
         r.lstimer0_conf & LSTIMER_RES_MASK, bit_of(r.lstimer0_conf, LSTIMER_TICK_BIT));
    emit("# REG LSCH0_CONF0=0x%08" PRIX32 " HPOINT=%" PRIu32 " DUTY=%" PRIu32 "\n", r.lsch0_conf0,
         r.lsch0_hpoint, r.lsch0_duty);
    emit("# REG GPIO_EN=0x%08" PRIX32 " b%d=%" PRIu32 " OUT_SEL=%" PRIu32 " MUX=0x%08" PRIX32 "\n",
         r.gpio_enable, PD_PIN_BUZZER, bit_of(r.gpio_enable, PD_PIN_BUZZER),
         r.func_out_sel & GPIO_OUT_SEL_MASK, r.io_mux);
    emit("# REG CHECK=%s\n", buzzer_reg_check(&r) ? "OK" : "FAIL");
}

static esp_err_t pcnt_setup(pcnt_unit_handle_t *out_unit)
{
    const pcnt_unit_config_t unit_cfg = {
        .low_limit = PCNT_LOW_LIMIT,
        .high_limit = PCNT_HIGH_LIMIT,
    };
    pcnt_unit_handle_t unit = NULL;
    esp_err_t err = pcnt_new_unit(&unit_cfg, &unit);
    if (err != ESP_OK) {
        return err;
    }

    const pcnt_chan_config_t chan_cfg = {
        .edge_gpio_num = PD_PIN_BUZZER,
        .level_gpio_num = -1,
    };
    pcnt_channel_handle_t chan = NULL;
    err = pcnt_new_channel(unit, &chan_cfg, &chan);
    if (err != ESP_OK) {
        return err;
    }

    /* Yalnızca yükselen kenarları say */
    err = pcnt_channel_set_edge_action(chan, PCNT_CHANNEL_EDGE_ACTION_INCREASE,
                                       PCNT_CHANNEL_EDGE_ACTION_HOLD);
    if (err != ESP_OK) {
        return err;
    }

    err = pcnt_unit_enable(unit);
    if (err != ESP_OK) {
        return err;
    }

    *out_unit = unit;
    return ESP_OK;
}

static bool measure_tone(pcnt_unit_handle_t unit, uint32_t target_hz)
{
    const esp_err_t err = buzzer_tone(target_hz);
    if (err != ESP_OK) {
        emit("# TONE hedef=%" PRIu32 " ERR=%s\n", target_hz, esp_err_to_name(err));
        return false;
    }

    vTaskDelay(pdMS_TO_TICKS(TONE_SETTLE_MS));

    (void)pcnt_unit_clear_count(unit);
    const int64_t t0_us = esp_timer_get_time();
    (void)pcnt_unit_start(unit);

    vTaskDelay(pdMS_TO_TICKS(TONE_MEASURE_MS));

    (void)pcnt_unit_stop(unit);
    const int64_t t1_us = esp_timer_get_time();

    int count = 0;
    (void)pcnt_unit_get_count(unit, &count);
    buzzer_stop();

    const int64_t dt_us = t1_us - t0_us;
    uint32_t measured_hz = 0u;
    if (count > 0 && dt_us > 0) {
        measured_hz =
            (uint32_t)(((uint64_t)count * US_PER_SEC + (uint64_t)dt_us / 2u) / (uint64_t)dt_us);
    }

    const int64_t diff = (int64_t)measured_hz - (int64_t)target_hz;
    const int64_t dev_x100 = (diff * PCT_X100_SCALE) / (int64_t)target_hz;
    const char sign = (dev_x100 < 0) ? '-' : '+';
    const uint32_t abs_x100 = (uint32_t)(dev_x100 < 0 ? -dev_x100 : dev_x100);

    emit("# TONE hedef=%" PRIu32 " olculen=%" PRIu32 " sapma=%c%" PRIu32 ".%02" PRIu32 "%%\n",
         target_hz, measured_hz, sign, abs_x100 / 100u, abs_x100 % 100u);

    return abs_x100 <= TOLERANCE_PCT_X100;
}

void app_main(void)
{
    (void)uart_link_init();

    char boot[PD_LINE_MAX + 1];
    const int n = line_boot(boot, sizeof boot, sysinfo_fw_version(), sysinfo_reset_name(),
                            BOOT_IMU_ID_PLACEHOLDER);
    if (n > 0) {
        (void)uart_link_write_line(boot, (size_t)n);
    }

    const esp_err_t buzz_err = buzzer_init();
    emit("# BUZZ INIT %s\n", esp_err_to_name(buzz_err));
    if (buzz_err != ESP_OK) {
        for (;;) {
            vTaskDelay(pdMS_TO_TICKS(INIT_FAIL_RETRY_MS));
            emit("# BUZZ INIT %s\n", esp_err_to_name(buzz_err));
        }
    }

    /* Register dökümü PCNT GPIO18 girişini açmadan önce yapılır: sürücünün saf durumu doğrulanır */
    dump_regs();

    pcnt_unit_handle_t pcnt_unit = NULL;
    const esp_err_t pcnt_err = pcnt_setup(&pcnt_unit);
    emit("# PCNT INIT %s PIN=%d\n", esp_err_to_name(pcnt_err), PD_PIN_BUZZER);
    if (pcnt_err != ESP_OK) {
        for (;;) {
            vTaskDelay(pdMS_TO_TICKS(INIT_FAIL_RETRY_MS));
            emit("# PCNT INIT %s\n", esp_err_to_name(pcnt_err));
        }
    }

    uint32_t round = 0u;
    for (;;) {
        round++;
        emit("# TONE ROUND %" PRIu32 "\n", round);
        uint32_t passed = 0u;
        for (size_t i = 0u; i < TONE_COUNT; i++) {
            if (measure_tone(pcnt_unit, s_freqs_hz[i])) {
                passed++;
            }
            vTaskDelay(pdMS_TO_TICKS(TONE_GAP_MS));
        }
        emit("# TONE CHECK=%s PASS=%" PRIu32 "/%u\n", (passed == TONE_COUNT) ? "OK" : "FAIL",
             passed, (unsigned)TONE_COUNT);
        vTaskDelay(pdMS_TO_TICKS(TONE_ROUND_PAUSE_MS));
    }
}

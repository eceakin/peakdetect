/*
 * nvs_test - Yol haritası 6.3 NVS ayar saklama kart denemesi
 *
 * Sırasıyla beş adımı çalıştırır ve her birini "# NVS <adım> durum=... sonuc=OK/FAIL"
 * satırıyla raporlar:
 *   1) Geçerli ayar yaz (svc_settings_request_save) -> yeniden oku -> birebir eşit mi
 *   2) CRC'si bozuk blob yaz -> oku -> CORRUPT ve varsayılan ayar
 *   3) Yanlış sürüm (geçerli CRC) yaz -> oku -> CORRUPT ve varsayılan ayar
 *   4) Hassasiyet = 7 (geçerli CRC ve calib) yaz -> oku -> REPAIRED, SENS_MED, calib korunur
 *   5) Geçerli varsayılan ayarı geri yaz -> oku -> LOADED (NVS temiz bırakılır)
 * Sonda "# NVS CHECK=OK/FAIL".
 *
 * Porta yalnızca uart_link yazar (printf yok); "# " satırları protokol dışı bring-up çıktısıdır.
 */
#include <stdarg.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

#include "esp_err.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "nvs.h"

#include "app_config.h"
#include "event_reporter.h"
#include "pd_types.h"
#include "settings_codec.h"
#include "svc_report.h"
#include "svc_settings.h"
#include "sysinfo.h"
#include "uart_link.h"

#define NVS_SAVE_WAIT_STEP_MS 5    /* ms, arka plan yazma bekleme adımı */
#define NVS_SAVE_WAIT_MAX_MS 500   /* ms, arka plan yazma en fazla bekleme süresi */
#define NVS_IDLE_PERIOD_MS 1000    /* ms, test bittikten sonra bekleme döngüsü */
#define NVS_TEST_BAD_SENS 7        /* adım 4 için geçersiz hassasiyet değeri */

static void send_comment(const char *fmt, ...)
{
    char buf[PD_LINE_MAX + 1];
    va_list ap;
    va_start(ap, fmt);
    const int n = vsnprintf(buf, sizeof buf, fmt, ap);
    va_end(ap);
    if (n > 0) {
        size_t len = (size_t)n;
        if (len >= sizeof buf) {
            len = sizeof buf - 1;
        }
        (void)uart_link_write_line(buf, len);
    }
}

static const char *load_name(svc_settings_load_t st)
{
    switch (st) {
    case SVC_SETTINGS_LOADED:   return "LOADED";
    case SVC_SETTINGS_EMPTY:    return "EMPTY";
    case SVC_SETTINGS_REPAIRED: return "REPAIRED";
    case SVC_SETTINGS_CORRUPT:  return "CORRUPT";
    case SVC_SETTINGS_IO_ERR:   return "IO_ERR";
    default:                    return "UNKNOWN";
    }
}

static bool calib_equal(const calib_t *a, const calib_t *b)
{
    for (int i = 0; i < 3; i++) {
        if (a->gyro_bias[i] != b->gyro_bias[i] || a->accel_scale[i] != b->accel_scale[i]) {
            return false;
        }
    }
    return true;
}

static bool settings_fields_equal(const settings_t *a, const settings_t *b)
{
    return a->version == b->version &&
           a->sensitivity == b->sensitivity &&
           calib_equal(&a->calib, &b->calib);
}

static bool wait_save_idle(void)
{
    for (int elapsed = 0; elapsed < NVS_SAVE_WAIT_MAX_MS; elapsed += NVS_SAVE_WAIT_STEP_MS) {
        if (!svc_settings_is_busy()) {
            return true;
        }
        vTaskDelay(pdMS_TO_TICKS(NVS_SAVE_WAIT_STEP_MS));
    }
    return !svc_settings_is_busy();
}

static esp_err_t write_raw_blob(const uint8_t *data, size_t len)
{
    nvs_handle_t h;
    esp_err_t err = nvs_open(PD_NVS_NAMESPACE, NVS_READWRITE, &h);
    if (err != ESP_OK) {
        return err;
    }
    err = nvs_set_blob(h, PD_NVS_KEY_SETTINGS, data, len);
    if (err == ESP_OK) {
        err = nvs_commit(h);
    }
    nvs_close(h);
    return err;
}

void app_main(void)
{
    ESP_ERROR_CHECK(uart_link_init());

    reporter_reset(false);
    svc_report_reset();
    report_out_t boot_rep;
    reporter_boot(sysinfo_fw_version(), sysinfo_reset_name(), 0, &boot_rep);
    (void)svc_report_send(&boot_rep);

    /* İlk başlatma: NVS bölümünü hazırlar ve çekirdek 0 yazma görevini başlatır */
    (void)svc_settings_init();

    settings_t def_s;
    settings_default(&def_s);

    bool all_ok = true;

    /* ---------------- 1) Geçerli ayar yaz -> oku -> eşit mi ---------------- */
    const settings_t s1 = {
        .version = PD_SETTINGS_VERSION,
        .sensitivity = SENS_HIGH,
        .calib = {
            .gyro_bias = {-34, 12, 7},
            .accel_scale = {1000, 1024, 1050},
        },
        .crc = 0,
    };
    svc_settings_request_save(&s1);
    const bool idle1 = wait_save_idle();
    const svc_settings_load_t st1 = svc_settings_init();
    settings_t r1;
    svc_settings_get(&r1);
    const bool ok1 = idle1 &&
                     (st1 == SVC_SETTINGS_LOADED) &&
                     settings_fields_equal(&s1, &r1) &&
                     (svc_settings_write_errors() == 0u);
    all_ok = all_ok && ok1;
    send_comment("# NVS 1_yaz_oku durum=%s sonuc=%s\n", load_name(st1), ok1 ? "OK" : "FAIL");

    /* ---------------- 2) CRC'si bozuk blob yaz -> oku -> varsayılan ---------------- */
    uint8_t blob[PD_SETTINGS_BLOB_LEN];
    settings_pack(&s1, blob);
    blob[3] ^= 0x01u; /* tek bit boz -> CRC hatası */
    const esp_err_t w2 = write_raw_blob(blob, sizeof blob);
    const svc_settings_load_t st2 = svc_settings_init();
    settings_t r2;
    svc_settings_get(&r2);
    const bool ok2 = (w2 == ESP_OK) &&
                     (st2 == SVC_SETTINGS_CORRUPT) &&
                     settings_fields_equal(&def_s, &r2);
    all_ok = all_ok && ok2;
    send_comment("# NVS 2_bozuk_crc durum=%s sonuc=%s\n", load_name(st2), ok2 ? "OK" : "FAIL");

    /* ---------------- 3) Yanlış sürüm yaz -> oku -> varsayılan ---------------- */
    settings_t s3 = s1;
    s3.version = (uint8_t)(PD_SETTINGS_VERSION + 1u);
    settings_pack(&s3, blob); /* geçerli CRC ile yanlış sürüm */
    const esp_err_t w3 = write_raw_blob(blob, sizeof blob);
    const svc_settings_load_t st3 = svc_settings_init();
    settings_t r3;
    svc_settings_get(&r3);
    const bool ok3 = (w3 == ESP_OK) &&
                     (st3 == SVC_SETTINGS_CORRUPT) &&
                     settings_fields_equal(&def_s, &r3);
    all_ok = all_ok && ok3;
    send_comment("# NVS 3_yanlis_surum durum=%s sonuc=%s\n", load_name(st3), ok3 ? "OK" : "FAIL");

    /* ---------------- 4) Hassasiyet 7 -> MED, calib korunur ---------------- */
    settings_t s4 = s1;
    s4.sensitivity = NVS_TEST_BAD_SENS;
    settings_pack(&s4, blob); /* geçerli CRC ve sürüm, geçersiz hassasiyet */
    const esp_err_t w4 = write_raw_blob(blob, sizeof blob);
    const svc_settings_load_t st4 = svc_settings_init();
    settings_t r4;
    svc_settings_get(&r4);
    const bool ok4 = (w4 == ESP_OK) &&
                     (st4 == SVC_SETTINGS_REPAIRED) &&
                     (r4.sensitivity == (uint8_t)SENS_MED) &&
                     calib_equal(&s4.calib, &r4.calib);
    all_ok = all_ok && ok4;
    send_comment("# NVS 4_sens7_aralik durum=%s sonuc=%s\n", load_name(st4), ok4 ? "OK" : "FAIL");

    /* ---------------- 5) Geçerli bir ayarı geri yaz ---------------- */
    svc_settings_request_save(&def_s);
    const bool idle5 = wait_save_idle();
    const svc_settings_load_t st5 = svc_settings_init();
    settings_t r5;
    svc_settings_get(&r5);
    const bool ok5 = idle5 &&
                     (st5 == SVC_SETTINGS_LOADED) &&
                     settings_fields_equal(&def_s, &r5) &&
                     (svc_settings_write_errors() == 0u);
    all_ok = all_ok && ok5;
    send_comment("# NVS 5_geri_yaz durum=%s sonuc=%s\n", load_name(st5), ok5 ? "OK" : "FAIL");

    send_comment("# NVS CHECK=%s\n", all_ok ? "OK" : "FAIL");

    for (;;) {
        vTaskDelay(pdMS_TO_TICKS(NVS_IDLE_PERIOD_MS));
    }
}

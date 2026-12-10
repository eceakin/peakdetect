/*
 * app.c - PeakDetect ana uygulama ve 200 Hz sampling_task (iş 4.1b)
 *
 * Tüm core modüllerini, sürücüleri ve servisleri birleştirir:
 *   - Açılış sırası: uart_link -> svc_feedback_init + PAT_BOOT -> svc_settings_init (NVS) ->
 *     i2c_bus + mpu6500_init + WHO_AM_I -> BOOT + CFG (+ bozuksa ERR,NVS) -> core reset'leri ->
 *     sampling_task (çekirdek 1) -> sampling_task içinde (çekirdek 1 kesme bağlılığı için)
 *     svc_button_init -> timebase_init/start -> wdt_init.
 *   - Açılış kalibrasyonu (ekip kararı): WHO_AM_I doğruysa kart her açılışta kendiliğinden 1 s
 *     kalibre olur; OK -> RAM'de kullanılır (NVS'e yazılmaz), FAIL -> NVS'ten yüklenen bias ile
 *     devam edilir. Uzun basışla kalibrasyon OK olunca ve kısa basışla hassasiyet değişince
 *     svc_settings_request_save ile çekirdek 0'daki yazma görevine bildirilir.
 *   - LOG modu (iş 2.6): butona basılı açılış (BTN_HELD_AT_BOOT, CONFIG_PD_LOG_MODE_ENABLE
 *     açıkken) -> BOOT -> SELFTEST -> CALIBRATE -> MODE_LOG. Açılıştaki tek BOOT satırından
 *     sonra yalnızca 16 byte'lık ikili çerçeveler (raw_logger + uart_link_write_bytes) gider.
 *     LOG modu yüklenen kalibrasyonu kullanır; LOG'da NVS'e kaydetme yapılmaz.
 *   - Hata zinciri (iş 2.6): core/fault_monitor karar verir (veri yolu kurtarması, FAULT,
 *     sensör yeniden kurulumu + WHO_AM_I, toparlanma, uzun FAULT'ta watchdog reset'i);
 *     burada yalnızca eylemleri sürücülerle uygulanır (apply_fault_actions).
 *
 * Örnekleme yolunda vTaskDelay, meşgul döngü ve printf yoktur.
 * Metin satırları event_reporter + svc_report üzerinden, LOG çerçeveleri uart_link_write_bytes
 * üzerinden gider.
 */
#include "app.h"

#include <stdbool.h>
#include <stdint.h>
#include <stdlib.h>

#include "esp_err.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "sdkconfig.h"

#include "aim_tracker.h"
#include "app_config.h"
#include "app_mode.h"
#include "calibration.h"
#include "cmd_parser.h"
#include "event_reporter.h"
#include "fault_monitor.h"
#include "gesture_detector.h"
#include "gravity_filter.h"
#include "i2c_bus.h"
#include "imu_convert.h"
#include "led.h"
#include "mpu6500.h"
#include "pd_types.h"
#include "raw_logger.h"
#include "sensitivity.h"
#include "svc_button.h"
#include "svc_feedback.h"
#include "svc_report.h"
#include "svc_settings.h"
#include "sysinfo.h"
#include "timebase.h"
#include "uart_link.h"
#include "wdt.h"

/* ---------------- Açılıştan sampling_task'a aktarılan durum ---------------- */

static bool s_imu_ok;       /* mpu6500_init başarılı ve WHO_AM_I == PD_WHO_AM_I_EXPECTED */
static settings_t s_settings; /* NVS'ten yüklenen ve uzun basış / kısa basışla güncellenen kalıcı ayarlar */
static calib_t s_calib;     /* RAM'de etkin gyro bias (LSB) ve ivme ölçeği (Q10) */

/* ---------------- Yardımcı eşlemeler ---------------- */

static pattern_id_t gesture_to_pattern(gesture_t g)
{
    switch (g) {
    case GESTURE_WEB:  return PAT_WEB;
    case GESTURE_ICE:  return PAT_ICE;
    case GESTURE_FIRE: return PAT_FIRE;
    default:           return PAT_NONE;
    }
}

static pattern_id_t sens_to_pattern(sensitivity_t s)
{
    switch (s) {
    case SENS_LOW:  return PAT_SENS_LOW;
    case SENS_MED:  return PAT_SENS_MED;
    case SENS_HIGH: return PAT_SENS_HIGH;
    default:        return PAT_SENS_MED;
    }
}

/* ---------------- Hata izleme eylemleri ---------------- */

/* Sensörü yeniden kurar ve kimliğini doğrular (FAULT'tan toparlanma; kablo geri takıldı) */
static bool sensor_reinit(void)
{
    uint8_t id = 0;
    const bool ok = (mpu6500_init() == ESP_OK) &&
                    (mpu6500_read_who_am_i(&id) == ESP_OK) &&
                    (id == (uint8_t)PD_WHO_AM_I_EXPECTED);
    s_imu_ok = ok;
    return ok;
}

/* fault_monitor'ün bu tick'teki kararlarını sabit sırayla uygular:
 * ERR satırı -> veri yolu kurtarması -> sensör yeniden kurulumu -> watchdog reset isteği */
static void apply_fault_actions(const fm_output_t *fm, bool *wdt_hold)
{
    if (fm->actions & FM_ACT_REPORT) {
        report_out_t err_rep;
        reporter_err(fm->fault, &err_rep); /* LOG modunda event_reporter susturur */
        (void)svc_report_send(&err_rep);
    }
    if (fm->actions & FM_ACT_BUS_RECOVER) {
        (void)i2c_bus_recover();
    }
    if (fm->actions & FM_ACT_SENSOR_REINIT) {
        fault_monitor_reinit_result(sensor_reinit());
    }
    if (fm->actions & FM_ACT_WDT_RESET) {
        /* Öneri Bölüm 8: kurtarılamayan hatada watchdog reset'i. Besleme durur, TG0 MWDT
         * PD_WDT_TIMEOUT_MS sonra sistemi yeniden başlatır (BOOT satırında reset sebebi). */
        *wdt_hold = true;
    }
}

/* ---------------- 200 Hz örnekleme görevi (çekirdek 1) ---------------- */

static void sampling_task(void *arg)
{
    (void)arg;

    /* Kesme kaynakları (GPIO4 buton, TG0 T0 200 Hz) çekirdek 1'e bağlanır (timebase.h, svc_button.h) */
    ESP_ERROR_CHECK(svc_button_init());
    ESP_ERROR_CHECK(timebase_init(xTaskGetCurrentTaskHandle()));
    ESP_ERROR_CHECK(timebase_start());

    pd_tick_t now = 0; /* tick (1 tick = PD_TICK_MS = 5 ms) */
    sensitivity_t sens = (sensitivity_t)s_settings.sensitivity;
    thresholds_t th;
    sensitivity_apply(sens, &th);
    uint32_t overruns = 0;          /* açılıştan beri kaçırılan tik, adet */
    uint32_t i2c_errors = 0;        /* açılıştan beri I2C okuma hatası, adet */
    uint32_t loop_max_us = 0;       /* son 1 s penceresindeki en uzun döngü süresi, µs */
    bool wdt_hold = false;          /* fault_monitor watchdog reset'i istedi: besleme durur */
    uint32_t last_nvs_errs = svc_settings_write_errors(); /* önceki NVS yazma hatası sayısı */
    bool is_boot_cal = true;        /* ilk otomatik kalibrasyon mu (OK'de NVS'e yazılmaz) */
    pd_tick_t stat_window_start = 0; /* tick */
#ifdef CONFIG_PD_LOG_MODE_ENABLE
    const bool log_enabled = true;
#else
    const bool log_enabled = false;
#endif
    bool log_requested = false; /* açılışta BTN_HELD_AT_BOOT algılandı mı */
    bool aimmode_ack_pending = false; /* AIMMODE onay satırı gönderilmeyi bekliyor */

    /* Açılış mod geçişleri: BOOT -> SELFTEST -> CALIBRATE (veya FAULT) */
    sys_mode_t mode = MODE_BOOT;
    app_mode_input_t boot_in = {0};
    boot_in.boot_done = true;
    mode = app_mode_next(mode, &boot_in); /* MODE_SELFTEST */

    boot_in = (app_mode_input_t){0};
    boot_in.who_am_i_checked = true;
    boot_in.who_am_i_ok = s_imu_ok;
    mode = app_mode_next(mode, &boot_in); /* MODE_CALIBRATE veya MODE_FAULT */

    if (mode == MODE_CALIBRATE) {
        reporter_set_mode(MODE_CALIBRATE, now);
        /* Ekip kararı: her açılışta otomatik 1 s kalibrasyon. PAT_BOOT açılışta başladı,
         * kesilmeden biter; kalibrasyon sonucu PAT_CAL_OK / PAT_CAL_FAIL ile bildirilir. */
        calibration_start(&s_calib, now);
    } else if (mode == MODE_FAULT) {
        report_out_t rep;
        reporter_set_mode(MODE_FAULT, now);
        reporter_err(FAULT_WHO_AM_I, &rep);
        (void)svc_report_send(&rep);
        svc_feedback_play(PAT_FAULT, now);
        svc_feedback_tick(now);
        led_set(LED_ERR, true);
    }

    /* Hata izleme: açılışta sensör yoksa/kimliği yanlışsa FAULT'tan başlanır; denemeler sürer,
     * sensör gelince RUN'a geçilir (açılış FAULT'unda reset döngüsüne girilmez) */
    fault_monitor_reset();
    if (mode == MODE_FAULT) {
        fault_monitor_force(FAULT_WHO_AM_I, now);
    }

    /* TG0 MWDT (500 ms) döngü başlamadan hemen önce açılır */
    ESP_ERROR_CHECK(wdt_init());

    const TickType_t wait_ticks = pdMS_TO_TICKS(PD_LOOP_TIMEOUT_MS);

    for (;;) {
        /* 1. 5 ms tik bildirimi (zaman aşımı PD_LOOP_TIMEOUT_MS) */
        const uint32_t notified = ulTaskNotifyTake(pdTRUE, wait_ticks);
        const int64_t t_start_us = esp_timer_get_time();

        if (notified == 0u) {
            overruns++;
            const fm_input_t miss_in = {.tick_missed = true,
                                        .mode_is_run = (mode == MODE_RUN || mode == MODE_CALIBRATE)};
            fm_output_t miss_fm;
            fault_monitor_update(&miss_in, now, &miss_fm);
            apply_fault_actions(&miss_fm, &wdt_hold);
            continue;
        }
        if (notified > 1u) {
            overruns += (notified - 1u);
            if (mode == MODE_LOG) {
                raw_logger_skip(notified - 1u);
            }
        }
        now += (pd_tick_t)notified;

        /* 2. Sensör ham okuması (14 byte burst) */
        imu_raw_t raw = {0};
        bool read_ok = false;
        const bool read_attempted = s_imu_ok;
        if (read_attempted) {
            if (mpu6500_read_raw(&raw) == ESP_OK) {
                read_ok = true;
            } else {
                i2c_errors++;
            }
        }

        /* Hata izleme kararı ve eylemleri (kurtarma / yeniden kurulum / ERR / reset isteği).
         * Yeniden kurulumun sonucu bir sonraki tick'in okumasını etkiler. */
        const fm_input_t fm_in = {
            .tick_missed    = false,
            .read_attempted = read_attempted,
            .read_ok        = read_ok,
            .raw            = read_ok ? &raw : NULL,
            .mode_is_run    = (mode == MODE_RUN || mode == MODE_CALIBRATE),
        };
        fm_output_t fm_out;
        fault_monitor_update(&fm_in, now, &fm_out);
        apply_fault_actions(&fm_out, &wdt_hold);

        /* 3. Birim dönüşümü (geçerli calib_t ile) */
        imu_sample_t sample = {0};
        if (read_ok) {
            imu_convert(&raw, &s_calib, &sample);
        }

        /* 4. Buton yoklama (200 Hz seviye örnekleme + debounce)
         * Moda göre işlemeden önce yapılır: BTN_HELD_AT_BOOT ile cal_done aynı tick'e denk
         * gelirse CAL satırı gitmez ve MODE_LOG'da bit 2 (PD_FLAG_BUTTON) debounced
         * BTN_SHORT olayını taşır (docs/protocol.md Bölüm 2). */
        const button_event_t btn = svc_button_poll(now);
        if (btn == BTN_HELD_AT_BOOT) {
            log_requested = true;
            if (log_enabled) {
                /* Açılıştaki BOOT satırından sonra metin (STAT/CAL) gitmesin */
                reporter_set_mode(MODE_LOG, now);
            }
        }

        /* 4b. PC -> kart komutları: beklemeden en fazla PD_CMD_MAX_BYTES_PER_TICK byte.
         * LOG'da (ve LOG'a girerken) yok sayılır; RUN/FAULT'ta hemen, CALIBRATE'de RUN'a
         * dönünce onay satırı (AIMMODE) gider (docs/protocol.md Sürüm 4). */
        for (uint8_t i = 0; i < (uint8_t)PD_CMD_MAX_BYTES_PER_TICK; i++) {
            const int rx = uart_link_read_byte();
            if (rx < 0) {
                break;
            }
            const cmd_t cmd = cmd_feed_byte((uint8_t)rx);
            if (cmd != CMD_NONE && mode != MODE_LOG && !(log_requested && log_enabled)) {
                aim_set_free(cmd == CMD_AIM_FREE);
                aimmode_ack_pending = true;
            }
        }

        /* 5. Moda göre işleme */
        aim_t aim = {0};
        bool has_aim = false;
        gesture_result_t evt = {0};
        bool has_evt = false;
        bool cal_done = false;
        bool cal_ok = false;

        if (mode == MODE_RUN && read_ok) {
            /* aim_tracker.h sözleşmesi: gravity_update ve aim_update, detector_update'ten önce
             * aynı pencere-açık (freeze) bilgisini alır. */
            const bool freeze = detector_wants_freeze();
            motion_t motion;
            gravity_update(&sample, freeze, &motion);
            aim_update(&sample, freeze, &aim);
            has_aim = true;
            if (detector_update(&motion, sample.saturated, now, &evt) &&
                evt.gesture != GESTURE_NONE) {
                has_evt = true;
                /* FREE (kesme) modunda hareket LED/buzzer deseni susar; EVT yine gider */
                if (!aim_is_free()) {
                    svc_feedback_play(gesture_to_pattern(evt.gesture), now);
                }
            }
        } else if (mode == MODE_CALIBRATE && read_ok) {
            const cal_status_t st = calibration_feed(&raw, now);
            if (st == CAL_DONE_OK || st == CAL_DONE_FAIL) {
                cal_result_t cr;
                calibration_get(&cr);
                cal_done = true;
                cal_ok = (st == CAL_DONE_OK);
                const bool entering_log = log_requested && log_enabled;
                if (cal_ok) {
                    s_calib = cr.calib;
                    if (!is_boot_cal && !entering_log) {
                        /* Uzun basış kalibrasyonu kalıcı olarak NVS'e kaydedilir (açılış kalibrasyonu değil) */
                        s_settings.calib = cr.calib;
                        svc_settings_request_save(&s_settings);
                    }
                    if (!entering_log) {
                        svc_feedback_play(PAT_CAL_OK, now);
                    }
                } else {
                    /* FAIL olursa NVS'ten yüklenen (kayıt yoksa varsayılan) bias ile devam edilir */
                    s_calib = s_settings.calib;
                    if (!entering_log) {
                        svc_feedback_play(PAT_CAL_FAIL, now);
                    }
                }
                is_boot_cal = false;
                /* event_reporter sözleşmesi: önce CAL satırı, adım 6'da aim_reset +
                 * reporter_set_mode(MODE_RUN, now), adım 7'de o tick'in reporter_tick'i.
                 * LOG moduna girerken açılıştaki BOOT'tan sonra metin (CAL) gönderilmez. */
                if (!entering_log) {
                    report_out_t cal_rep;
                    reporter_cal(cal_ok, cr.bias, &cal_rep);
                    (void)svc_report_send(&cal_rep);
                }
            }
        } else if (mode == MODE_LOG) {
            gesture_t decision = GESTURE_NONE;
            bool gravity_frozen = false;
            if (read_ok) {
                const bool freeze = detector_wants_freeze();
                motion_t motion;
                gravity_update(&sample, freeze, &motion);
                gravity_frozen = motion.gravity_frozen;
                if (detector_update(&motion, sample.saturated, now, &evt) &&
                    evt.gesture != GESTURE_NONE) {
                    decision = evt.gesture;
                    svc_feedback_play(gesture_to_pattern(evt.gesture), now);
                }
            }
            const raw_logger_in_t log_in = {
                .raw            = read_ok ? &raw : NULL,
                .decision       = decision,
                .button_mark    = (btn == BTN_SHORT),
                .saturated      = read_ok ? sample.saturated : false,
                .gravity_frozen = gravity_frozen,
                .sensor_err     = !read_ok,
            };
            uint8_t frame_buf[PD_FRAME_LEN];
            raw_logger_build(&log_in, frame_buf);
            (void)uart_link_write_bytes(frame_buf, sizeof frame_buf);
            /* LOG'da FAULT moduna geçilmez (app_mode); kurtarma ve yeniden kurulum yine
             * fault_monitor kararıyla yukarıda yapılır, çerçeveler bit 5 ile gider. */
        }

        /* RUN'da kısa basış: hassasiyet değiştir + NVS kaydı + CFG satırı + geri bildirim */
        if (mode == MODE_RUN) {
            if (btn == BTN_SHORT) {
                sens = sensitivity_next(sens);
                sensitivity_apply(sens, &th);
                detector_set_thresholds(&th);
                s_settings.sensitivity = (uint8_t)sens;
                svc_settings_request_save(&s_settings);
                report_out_t cfg_rep;
                reporter_cfg(sens, &cfg_rep);
                (void)svc_report_send(&cfg_rep);
                svc_feedback_play(sens_to_pattern(sens), now);
            }
            /* BTN_LONG -> CALIBRATE geçişi adım 6'da app_mode_next kararına göre başlatılır. */
        }

        /* 6. Mod durum makinesi geçişi */
        const app_mode_input_t mode_in = {
            .boot_done        = true,
            .who_am_i_checked = true,
            .who_am_i_ok      = s_imu_ok,
            .cal_done         = cal_done,
            .cal_ok           = cal_ok,
            .btn              = btn,
            .fault_active     = fault_monitor_active(),
            .log_requested    = log_requested,
            .log_enabled      = log_enabled,
        };
        const sys_mode_t next_mode = app_mode_next(mode, &mode_in);
        if (next_mode != mode) {
            const sys_mode_t prev_mode = mode;
            mode = next_mode;
            if (mode == MODE_RUN) {
                if (prev_mode == MODE_FAULT) {
                    /* PAT_FAULT 500 ms içinde hâlâ oynuyorsa kes; yoksa sonraki adımda LED_ERR geri yanar */
                    svc_feedback_play(PAT_NONE, now);
                    led_set(LED_ERR, false);
                }
                aim_reset();
                gravity_reset();
                detector_init(&th);
                reporter_set_mode(MODE_RUN, now);
                if (read_ok) {
                    /* Yeni calib_t ile sıfır noktası hemen alınır; adım 7 ilk AIM'i gönderir */
                    imu_convert(&raw, &s_calib, &sample);
                    aim_update(&sample, false, &aim);
                    has_aim = true;
                }
            } else if (mode == MODE_CALIBRATE) {
                is_boot_cal = false;
                reporter_set_mode(MODE_CALIBRATE, now);
                calibration_start(&s_calib, now);
                svc_feedback_play(PAT_CAL_START, now);
            } else if (mode == MODE_LOG) {
                aimmode_ack_pending = false;
                gravity_reset();
                detector_init(&th);
                raw_logger_reset();
                reporter_set_mode(MODE_LOG, now);
                /* LOG'a girişte ayırt edici kısa geri bildirim: 3 kısa 1 kHz bip (PAT_SENS_HIGH) */
                svc_feedback_play(PAT_SENS_HIGH, now);
            } else if (mode == MODE_FAULT) {
                /* ERR satırı, kurtarma ve yeniden kurulum bu tick'te fault_monitor eylemleriyle
                 * (adım 2) zaten yapıldı; burada yalnızca mod ve geri bildirim */
                reporter_set_mode(MODE_FAULT, now);
                svc_feedback_play(PAT_FAULT, now);
                led_set(LED_ERR, true);
            } else {
                reporter_set_mode(mode, now);
            }
        }

        /* 7. Periyodik UART raporu (RUN'da 50 Hz AIM + kabul edilen EVT) */
        report_out_t tick_rep;
        reporter_tick(now, has_aim ? &aim : NULL, has_evt ? &evt : NULL, &tick_rep);
        (void)svc_report_send(&tick_rep);

        /* AIMMODE onayı: aynı tick'te AIM varsa önce AIM, sonra onay (docs/protocol.md Sürüm 4) */
        if (aimmode_ack_pending && (mode == MODE_RUN || mode == MODE_FAULT)) {
            aimmode_ack_pending = false;
            report_out_t aimmode_rep;
            reporter_aimmode(aim_is_free(), &aimmode_rep);
            (void)svc_report_send(&aimmode_rep);
        }

        /* Arka plan NVS yazma hatası olduysa ERR,NVS gönder (LOG modunda reporter_err susar) */
        const uint32_t cur_nvs_errs = svc_settings_write_errors();
        if (cur_nvs_errs != last_nvs_errs) {
            last_nvs_errs = cur_nvs_errs;
            report_out_t nvs_err_rep;
            reporter_err(FAULT_NVS, &nvs_err_rep);
            (void)svc_report_send(&nvs_err_rep);
        }

        /* 8. LED ve buzzer desen adımı */
        svc_feedback_tick(now);
        if (mode == MODE_FAULT) {
            /* PAT_FAULT 500 ms sonra bitse de FAULT sürdükçe sarı LED yanık kalır */
            led_set(LED_ERR, true);
        }

        /* 9. Watchdog besleme, döngü süresi ölçümü ve 1 Hz STAT raporu */
        if (!wdt_hold) {
            wdt_feed();
        }

        const int64_t elapsed_us = esp_timer_get_time() - t_start_us;
        if (elapsed_us > 0 && (uint32_t)elapsed_us > loop_max_us) {
            loop_max_us = (uint32_t)elapsed_us;
        }
        if ((pd_tick_t)(now - stat_window_start) >= (pd_tick_t)PD_STAT_PERIOD_TICKS) {
            stat_window_start = now;
            report_out_t stat_rep;
            reporter_stat(loop_max_us, overruns, i2c_errors, &stat_rep);
            (void)svc_report_send(&stat_rep);
            loop_max_us = 0;
        }
    }
}

/* ---------------- Açılış sırası (app_main'den çağrılır) ---------------- */

void app_start(void)
{
    /* 1. UART bağlantısı (porta tek çıkış yolu) */
    ESP_ERROR_CHECK(uart_link_init());

    /* 2. Geri bildirim servisi + açılış deseni (lamba testi + bip hemen başlar) */
    ESP_ERROR_CHECK(svc_feedback_init());
    svc_feedback_play(PAT_BOOT, 0);
    svc_feedback_tick(0);

    /* 3. Kalıcı ayarlar (NVS): açılışta yüklenir, bozuk/eski ise varsayılana dönülür */
    const svc_settings_load_t nvs_load = svc_settings_init();
    svc_settings_get(&s_settings);
    s_calib = s_settings.calib;

    /* 4. I2C veri yolu + MPU-6500 kurulumu + WHO_AM_I okuma
     * (BOOT satırında gerçek imu_id göndermek için reporter_boot'tan önce okunur) */
    const esp_err_t bus_err = i2c_bus_init();
    const esp_err_t mpu_err = (bus_err == ESP_OK) ? mpu6500_init() : bus_err;
    uint8_t who_am_i = 0;
    int imu_id = PD_BOOT_IMU_ID_NONE;
    s_imu_ok = false;

    if (bus_err == ESP_OK && mpu6500_read_who_am_i(&who_am_i) == ESP_OK) {
        imu_id = (int)who_am_i;
        s_imu_ok = (mpu_err == ESP_OK) && (who_am_i == (uint8_t)PD_WHO_AM_I_EXPECTED);
    }

    /* 5. Raporlayıcı + BOOT + yüklenen hassasiyet CFG (+ NVS bozuksa ERR,NVS) */
#ifdef CONFIG_PD_STAT_ENABLE
    const bool stat_enabled = true;
#else
    const bool stat_enabled = false;
#endif
    reporter_reset(stat_enabled);
    svc_report_reset();

    report_out_t boot_rep;
    reporter_boot(sysinfo_fw_version(), sysinfo_reset_name(), imu_id, &boot_rep);
    (void)svc_report_send(&boot_rep);

    report_out_t cfg_rep;
    reporter_cfg((sensitivity_t)s_settings.sensitivity, &cfg_rep);
    (void)svc_report_send(&cfg_rep);

    if (nvs_load == SVC_SETTINGS_CORRUPT || nvs_load == SVC_SETTINGS_REPAIRED ||
        nvs_load == SVC_SETTINGS_IO_ERR) {
        report_out_t nvs_err_rep;
        reporter_err(FAULT_NVS, &nvs_err_rep);
        (void)svc_report_send(&nvs_err_rep);
    }

    /* 6. Core modül sıfırlamaları (yüklenen hassasiyet detector'a uygulanır) */
    gravity_reset();
    thresholds_t th;
    sensitivity_apply((sensitivity_t)s_settings.sensitivity, &th);
    detector_init(&th);
    aim_set_free(false);
    aim_reset();
    cmd_reset();
    calibration_reset();
    raw_logger_reset();

    /* 7. sampling_task: çekirdek 1, en yüksek uygulama önceliği */
    const BaseType_t ok = xTaskCreatePinnedToCore(
        sampling_task,
        "sampling",
        PD_SAMPLING_TASK_STACK,
        NULL,
        configMAX_PRIORITIES - PD_SAMPLING_TASK_PRIO_OFFSET,
        NULL,
        PD_SAMPLING_TASK_CORE);
    if (ok != pdPASS) {
        abort();
    }
}

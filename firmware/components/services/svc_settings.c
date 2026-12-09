/*
 * svc_settings.c - NVS kalıcı ayar servisi (bkz. svc_settings.h)
 *
 * Çekirdek 1'deki 200 Hz sampling_task flash yazması yüzünden durmasın diye
 * nvs_set_blob + nvs_commit çekirdek 0'da düşük öncelikli ayrı bir görevde yapılır.
 * Yazdırma (printf / ESP_LOG) yapılmaz.
 */
#include "svc_settings.h"

#include <stddef.h>
#include <string.h>

#include "esp_err.h"
#include "freertos/FreeRTOS.h"
#include "freertos/portmacro.h"
#include "freertos/task.h"
#include "nvs.h"
#include "nvs_flash.h"

#include "app_config.h"
#include "settings_codec.h"

/* ---------------- Modül durumu ---------------- */

static portMUX_TYPE s_lock = portMUX_INITIALIZER_UNLOCKED;

static settings_t s_current;                             /* RAM'deki güncel ayar */
static uint8_t s_persisted_blob[PD_SETTINGS_BLOB_LEN];   /* NVS'teki son doğrulanan blob */
static bool s_has_persisted;                             /* s_persisted_blob geçerli mi */
static bool s_dirty;                                     /* bekleyen yazma isteği var mı */
static bool s_writing;                                   /* yazma görevi şu an NVS'e yazıyor mu */
static uint32_t s_write_errors;                          /* başarısız yazma/commit sayısı, adet */
static TaskHandle_t s_save_task;                         /* çekirdek 0 yazma görevi */
static bool s_initialized;                               /* svc_settings_init başarıyla çalıştı mı */

/* ---------------- Çekirdek 0 yazma görevi ---------------- */

static void settings_save_task(void *arg)
{
    (void)arg;

    for (;;) {
        (void)ulTaskNotifyTake(pdTRUE, portMAX_DELAY);

        for (;;) {
            settings_t snap;
            bool do_save = false;

            taskENTER_CRITICAL(&s_lock);
            if (s_dirty) {
                snap = s_current;
                s_dirty = false;
                s_writing = true;
                do_save = true;
            } else {
                s_writing = false;
            }
            taskEXIT_CRITICAL(&s_lock);

            if (!do_save) {
                break;
            }

            uint8_t blob[PD_SETTINGS_BLOB_LEN];
            settings_pack(&snap, blob);

            bool same = false;
            taskENTER_CRITICAL(&s_lock);
            same = s_has_persisted && (memcmp(blob, s_persisted_blob, sizeof blob) == 0);
            taskEXIT_CRITICAL(&s_lock);

            if (same) {
                continue; /* Değişmemiş: flash ömrünü koru, yazma */
            }

            nvs_handle_t h;
            esp_err_t err = nvs_open(PD_NVS_NAMESPACE, NVS_READWRITE, &h);
            if (err == ESP_OK) {
                err = nvs_set_blob(h, PD_NVS_KEY_SETTINGS, blob, sizeof blob);
                if (err == ESP_OK) {
                    err = nvs_commit(h);
                }
                nvs_close(h);
            }

            taskENTER_CRITICAL(&s_lock);
            if (err == ESP_OK) {
                memcpy(s_persisted_blob, blob, sizeof blob);
                s_has_persisted = true;
            } else {
                s_write_errors++;
            }
            taskEXIT_CRITICAL(&s_lock);
        }
    }
}

/* ---------------- Açık arayüz ---------------- */

svc_settings_load_t svc_settings_init(void)
{
    esp_err_t err = nvs_flash_init();
    if (err == ESP_ERR_NVS_NO_FREE_PAGES || err == ESP_ERR_NVS_NEW_VERSION_FOUND) {
        if (nvs_flash_erase() == ESP_OK) {
            err = nvs_flash_init();
        }
    }

    settings_t loaded;
    settings_default(&loaded);
    uint8_t loaded_blob[PD_SETTINGS_BLOB_LEN];
    bool has_persisted = false;
    svc_settings_load_t result = SVC_SETTINGS_EMPTY;

    if (err != ESP_OK) {
        result = SVC_SETTINGS_IO_ERR;
    } else {
        nvs_handle_t h;
        err = nvs_open(PD_NVS_NAMESPACE, NVS_READONLY, &h);
        if (err == ESP_ERR_NVS_NOT_FOUND) {
            result = SVC_SETTINGS_EMPTY;
        } else if (err != ESP_OK) {
            result = SVC_SETTINGS_IO_ERR;
        } else {
            size_t len = 0;
            err = nvs_get_blob(h, PD_NVS_KEY_SETTINGS, NULL, &len);
            if (err == ESP_ERR_NVS_NOT_FOUND) {
                result = SVC_SETTINGS_EMPTY;
            } else if (err != ESP_OK) {
                result = SVC_SETTINGS_IO_ERR;
            } else if (len != (size_t)PD_SETTINGS_BLOB_LEN) {
                (void)settings_unpack(NULL, len, &loaded);
                result = SVC_SETTINGS_CORRUPT;
            } else {
                err = nvs_get_blob(h, PD_NVS_KEY_SETTINGS, loaded_blob, &len);
                if (err != ESP_OK) {
                    result = SVC_SETTINGS_IO_ERR;
                } else {
                    const settings_status_t st = settings_unpack(loaded_blob, len, &loaded);
                    if (st == SETTINGS_OK) {
                        has_persisted = true;
                        result = SVC_SETTINGS_LOADED;
                    } else if (st == SETTINGS_ERR_RANGE) {
                        result = SVC_SETTINGS_REPAIRED;
                    } else {
                        result = SVC_SETTINGS_CORRUPT;
                    }
                }
            }
            nvs_close(h);
        }
    }

    taskENTER_CRITICAL(&s_lock);
    s_current = loaded;
    s_dirty = false;
    s_has_persisted = has_persisted;
    if (has_persisted) {
        memcpy(s_persisted_blob, loaded_blob, sizeof s_persisted_blob);
    }
    s_initialized = true;
    taskEXIT_CRITICAL(&s_lock);

    if (s_save_task == NULL) {
        const BaseType_t ok = xTaskCreatePinnedToCore(
            settings_save_task,
            "nvs_save",
            PD_SETTINGS_TASK_STACK,
            NULL,
            PD_SETTINGS_TASK_PRIO,
            &s_save_task,
            PD_SETTINGS_TASK_CORE);
        if (ok != pdPASS) {
            s_save_task = NULL;
            result = SVC_SETTINGS_IO_ERR;
        }
    }

    return result;
}

void svc_settings_get(settings_t *out)
{
    if (out == NULL) {
        return;
    }
    taskENTER_CRITICAL(&s_lock);
    if (s_initialized) {
        *out = s_current;
    } else {
        settings_default(out);
    }
    taskEXIT_CRITICAL(&s_lock);
}

void svc_settings_request_save(const settings_t *s)
{
    if (s == NULL) {
        return;
    }
    TaskHandle_t task = NULL;
    taskENTER_CRITICAL(&s_lock);
    if (s_initialized) {
        s_current = *s;
        s_current.version = (uint8_t)PD_SETTINGS_VERSION;
        if (s_save_task != NULL) {
            s_dirty = true;
            task = s_save_task;
        } else {
            s_write_errors++;
        }
    }
    taskEXIT_CRITICAL(&s_lock);

    if (task != NULL) {
        (void)xTaskNotifyGive(task);
    }
}

uint32_t svc_settings_write_errors(void)
{
    uint32_t n;
    taskENTER_CRITICAL(&s_lock);
    n = s_write_errors;
    taskEXIT_CRITICAL(&s_lock);
    return n;
}

bool svc_settings_is_busy(void)
{
    bool busy;
    taskENTER_CRITICAL(&s_lock);
    busy = s_dirty || s_writing;
    taskEXIT_CRITICAL(&s_lock);
    return busy;
}

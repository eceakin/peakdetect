/*
 * svc_demo - Yol haritası 6.1 ve 6.2 servis katmanı kart denemesi
 *
 * svc_button, svc_feedback ve svc_report servislerini timebase'in 200 Hz (5 ms) bildirimiyle
 * çalışan tek görevde (çekirdek 1, ürün firmware'indeki sampling_task gibi) dener:
 *   1. uart_link kurulur; açılışta event_reporter + svc_report ile protokol BOOT satırı gönderilir
 *      (imu_id yer tutucu 0).
 *   2. svc_feedback_init(), svc_button_init() (ürün kipi: ISR yalnızca kenar bayrağı kaldırır) ve
 *      timebase (TG0 T0, 200 Hz) başlatılır; açılışta PAT_BOOT çalınır.
 *   3. Her 5 ms tick'te svc_button_poll(now) ve svc_feedback_tick(now) çalışır:
 *      - Kısa basış (BTN_SHORT): sıradaki deseni çalar (WEB -> ICE -> FIRE -> SENS_LOW ->
 *        SENS_MED -> SENS_HIGH -> CAL_START -> CAL_OK -> CAL_FAIL -> BOOT -> FAULT -> başa döner)
 *        ve "# BTN SHORT <n> PAT=<ad>" yazar.
 *      - Uzun basış (BTN_LONG, >= 1 s): PAT_CAL_START çalar ve "# BTN LONG <n>" yazar.
 *      - Açılışta basılı (BTN_HELD_AT_BOOT): "# BTN HELD_AT_BOOT" yazar.
 *      - Her 10 basışta bir (SHORT + LONG): "# BTN SUM TOTAL=<t> SHORT=<s> LONG=<l> EDGES=<e>".
 *
 * Bitti kriteri (yol haritası 6.1/6.2):
 *   - 50 kısa basışta 50 SHORT, 10 uzun basışta 10 LONG (kaçan ya da çift olay yok).
 *   - Bütün desenler sırayla çalınır ve kulağa / LED'lere doğru gelir.
 *
 * "#" önekli satırlar docs/protocol.md'de yoktur (bringup/README.md svc_demo istisnası).
 * Biçimlendirme yalnızca bu dosyadadır, porta yalnızca uart_link yazar (beklemez). printf yok.
 */
#include <inttypes.h>
#include <stdarg.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>

#include "esp_err.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

#include "app_config.h"
#include "board_pins.h"
#include "event_reporter.h"
#include "pd_types.h"
#include "svc_button.h"
#include "svc_feedback.h"
#include "svc_report.h"
#include "sysinfo.h"
#include "timebase.h"
#include "uart_link.h"

/* Bu bring-up'a özel sabitler */
#define BOOT_IMU_ID_PLACEHOLDER 0                  /* WHO_AM_I yerine (5.2/5.3 ile aynı) */
#define DEMO_TASK_STACK 4096                       /* byte, vsnprintf için yeterli */
#define DEMO_TASK_PRIO (configMAX_PRIORITIES - 5)  /* 20: esp_timer (22) ve IPC'nin altında */
#define DEMO_TASK_CORE 1                           /* APP CPU: sampling_task çekirdeği */
#define SUMMARY_PRESSES 10u                        /* basış, özet satırı aralığı */
#define INIT_FAIL_RETRY_MS 1000                    /* ms, init hatasında raporlama aralığı */

typedef struct {
    pattern_id_t id;
    const char *name;
} pat_entry_t;

/* Kısa basışta sırayla çalınacak 11 desen */
static const pat_entry_t k_patterns[] = {
    { PAT_WEB,       "WEB"       },
    { PAT_ICE,       "ICE"       },
    { PAT_FIRE,      "FIRE"      },
    { PAT_SENS_LOW,  "SENS_LOW"  },
    { PAT_SENS_MED,  "SENS_MED"  },
    { PAT_SENS_HIGH, "SENS_HIGH" },
    { PAT_CAL_START, "CAL_START" },
    { PAT_CAL_OK,    "CAL_OK"    },
    { PAT_CAL_FAIL,  "CAL_FAIL"  },
    { PAT_BOOT,      "BOOT"      },
    { PAT_FAULT,     "FAULT"     },
};

#define PAT_SEQ_LEN (sizeof(k_patterns) / sizeof(k_patterns[0]))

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

static void halt_init_error(const char *step, esp_err_t err)
{
    for (;;) {
        emit("# SVC INIT FAIL %s %s\n", step, esp_err_to_name(err));
        vTaskDelay(pdMS_TO_TICKS(INIT_FAIL_RETRY_MS));
    }
}

static void svc_demo_task(void *arg)
{
    (void)arg;

    esp_err_t err = svc_feedback_init();
    if (err != ESP_OK) {
        halt_init_error("FEEDBACK", err);
    }
    err = svc_button_init();
    if (err != ESP_OK) {
        halt_init_error("BUTTON", err);
    }
    err = timebase_init(xTaskGetCurrentTaskHandle());
    if (err != ESP_OK) {
        halt_init_error("TIMEBASE_INIT", err);
    }
    err = timebase_start();
    if (err != ESP_OK) {
        halt_init_error("TIMEBASE_START", err);
    }

    emit("# SVC READY HZ=%d BTN_PIN=%d CORE=%d TICK_HZ=%d\n", PD_SAMPLE_HZ, PD_PIN_BUTTON,
         xPortGetCoreID(), (int)configTICK_RATE_HZ);

    pd_tick_t now = 0; /* tick (1 tick = PD_TICK_MS = 5 ms) */
    uint32_t short_cnt = 0;
    uint32_t long_cnt = 0;
    size_t pat_idx = 0;

    /* Açılış deseni hemen başlar */
    svc_feedback_play(PAT_BOOT, now);
    svc_feedback_tick(now);

    const TickType_t wait_ticks = pdMS_TO_TICKS(PD_LOOP_TIMEOUT_MS);

    for (;;) {
        const uint32_t notified = ulTaskNotifyTake(pdTRUE, wait_ticks);
        if (notified == 0u) {
            emit("# SVC TICK TIMEOUT\n");
            continue;
        }
        now += (pd_tick_t)notified;

        const button_event_t ev = svc_button_poll(now);
        bool count_updated = false;

        if (ev == BTN_SHORT) {
            short_cnt++;
            count_updated = true;
            const pat_entry_t *p = &k_patterns[pat_idx];
            pat_idx = (pat_idx + 1u) % PAT_SEQ_LEN;
            svc_feedback_play(p->id, now);
            emit("# BTN SHORT %" PRIu32 " PAT=%s\n", short_cnt, p->name);
        } else if (ev == BTN_LONG) {
            long_cnt++;
            count_updated = true;
            svc_feedback_play(PAT_CAL_START, now);
            emit("# BTN LONG %" PRIu32 "\n", long_cnt);
        } else if (ev == BTN_HELD_AT_BOOT) {
            emit("# BTN HELD_AT_BOOT\n");
        }

        if (count_updated) {
            const uint32_t total = short_cnt + long_cnt;
            if ((total % SUMMARY_PRESSES) == 0u) {
                emit("# BTN SUM TOTAL=%" PRIu32 " SHORT=%" PRIu32 " LONG=%" PRIu32 " EDGES=%" PRIu32
                     "\n",
                     total, short_cnt, long_cnt, svc_button_edge_events());
            }
        }

        /* Olaydan sonra: yeni istenen desen aynı tick'te çıkışa yansısın */
        svc_feedback_tick(now);
    }
}

void app_main(void)
{
    ESP_ERROR_CHECK(uart_link_init());

    reporter_reset(false);
    svc_report_reset();

    report_out_t rep;
    reporter_boot(sysinfo_fw_version(), sysinfo_reset_name(), BOOT_IMU_ID_PLACEHOLDER, &rep);
    if (rep.n == 0u) {
        abort();
    }
    (void)svc_report_send(&rep);

    const BaseType_t ok = xTaskCreatePinnedToCore(svc_demo_task, "svc_demo", DEMO_TASK_STACK, NULL,
                                                  DEMO_TASK_PRIO, NULL, DEMO_TASK_CORE);
    if (ok != pdPASS) {
        abort();
    }
}

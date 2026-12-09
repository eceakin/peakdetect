/*
 * stream - Adım 5.10 bring-up: ilk gerçek ham veri akışı (port LOG modunda)
 *
 * 5.5 mpu6500, 5.6 timebase ve core frame_codec'i birleştirir:
 *   1. uart_link'i kurar; mpu6500_init() ve WHO_AM_I okur.
 *   2. Tek BOOT satırı gönderir; imu_id = okunan WHO_AM_I, okunamazsa NONE (docs/protocol.md).
 *      Init hatası porta yazılmaz: akış yine başlar, çerçeveler flags bit 5 ile gider.
 *   3. Akış görevini çekirdek 1'e kurar (ürün firmware'indeki sampling_task gibi); timebase_init
 *      bu görevden çağrılır, TG0 T0 kesmesi de çekirdek 1'e bağlanır.
 *   4. Her 5 ms bildiriminde: mpu6500_read_raw (14 byte burst) -> frame_from_raw -> frame_pack ->
 *      uart_link_write_bytes. Sonra seq +1 (8 bit, 255'ten sonra 0).
 *        - Okuma hatası: eksenler bir önceki başarılı örnek (hiç yoksa 0), flags |= PD_FLAG_SENSOR_ERR.
 *          Çerçeve atlanmaz.
 *        - Doymuş örnek (imu_convert'ün saturated sonucu): flags |= PD_FLAG_SATURATED.
 *        - Görev tik kaçırırsa (ulTaskNotifyTake > 1) seq kaçan tik kadar ileri atlar: alıcı o
 *          örnekleri kayıp sayar, CSV satırı = 5 ms kuralı bozulmaz.
 *        - TX tamponunda yer yoksa çerçeve atılır (uart_link), seq yine artar: alıcı kayıp görür.
 *
 * Port LOG modundadır (docs/protocol.md): BOOT satırından sonra yalnızca 16 byte'lık çerçeveler
 * gider; "# " satırı ya da başka metin yoktur. printf yok, porta yalnızca uart_link yazar.
 *
 * Örnekleme yolunda bekleme yok: görev yalnızca tik bildirimini bekler. Tek istisnalar sürücünün
 * kendi sınırlarıdır: I2C işlemi en fazla i2c_bus_timeout_ms() (1000 Hz'de 3 ms) sürer;
 * i2c_bus_recover (ESP32'de yazılımla SCL darbeleri, en fazla ~0.1 ms) yalnızca art arda
 * PD_I2C_ERRORS_TO_RECOVER hatadan sonra ve en sık RECOVER_MIN_INTERVAL_MS'de bir çağrılır
 * (gerekçe: görev dosyası 2026-12-09_bringup-stream bölüm 4).
 *
 * Bitti kriteri: tools/record.py ile 120 s kayıt; decode.py raporu ≈ 24 000 çerçeve, 0 checksum
 * hatası, kayıp < %0.1; kart düz dururken az ≈ 4096 (bringup/README.md 5.10).
 */
#include <stdbool.h>
#include <stdint.h>
#include <stdlib.h>

#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "esp_err.h"

#include "app_config.h"
#include "frame_codec.h"
#include "i2c_bus.h"
#include "imu_convert.h"
#include "mpu6500.h"
#include "pd_types.h"
#include "sysinfo.h"
#include "timebase.h"
#include "uart_link.h"

/* Bu bring-up'a özel sabitler */
#define BOOT_IMU_ID_NONE (-1)                       /* line_boot: < 0 ise "NONE" yazar */
#define STREAM_TASK_STACK 4096                      /* byte */
#define STREAM_TASK_PRIO (configMAX_PRIORITIES - 5) /* 20: esp_timer (22) ve IPC'nin altında (5.6 ile aynı) */
#define STREAM_TASK_CORE 1                          /* ürün firmware'inde sampling_task'ın çekirdeği */
#define RECOVER_MIN_INTERVAL_MS 1000                /* ms, iki veri yolu kurtarması arası en az */
#define RECOVER_MIN_INTERVAL_TICKS PD_MS_TO_TICKS(RECOVER_MIN_INTERVAL_MS) /* tick, 200 */

#if (RECOVER_MIN_INTERVAL_MS % PD_TICK_MS) != 0
#error "RECOVER_MIN_INTERVAL_MS 5 ms'nin katı olmalı"
#endif

static void stream_task(void *arg)
{
    (void)arg;

    /* Programlama hatası dışında başarısız olmaz; metin yazılamaz (LOG modu): panik, sonraki BOOT
     * satırı PANIC taşır. */
    if (timebase_init(xTaskGetCurrentTaskHandle()) != ESP_OK || timebase_start() != ESP_OK) {
        abort();
    }

    imu_raw_t last = {0};          /* son başarılı örnek, LSB; hiç yoksa 0 (protocol.md bit 5) */
    uint8_t seq = 0;               /* çerçeve sıra sayacı, 8 bit sarar */
    uint32_t err_run = 0;          /* art arda okuma hatası */
    pd_tick_t now = 0;             /* tick, görevin saydığı tik (kurtarma aralığı için) */
    pd_tick_t last_recover = 0;    /* tick, son kurtarma anı */
    bool recovered = false;        /* en az bir kurtarma yapıldı mı */
    const TickType_t timeout = pdMS_TO_TICKS(PD_LOOP_TIMEOUT_MS);

    for (;;) {
        const uint32_t got = ulTaskNotifyTake(pdTRUE, timeout);
        if (got == 0) {
            continue; /* PD_LOOP_TIMEOUT_MS içinde tik yok: çerçeve yok (metin de yazılamaz) */
        }
        /* Kaçan tikler: seq o kadar ileri, alıcı kayıp sayar */
        seq = (uint8_t)(seq + (got - 1u));
        now += got;

        imu_raw_t raw;
        uint8_t flags = 0;
        const bool read_ok = (mpu6500_read_raw(&raw) == ESP_OK);
        if (read_ok) {
            last = raw;
            err_run = 0;
            imu_sample_t s;
            imu_convert(&raw, NULL, &s); /* yalnızca doyma kontrolü için (core) */
            if (s.saturated) {
                flags |= PD_FLAG_SATURATED;
            }
        } else {
            flags |= PD_FLAG_SENSOR_ERR;
            err_run++;
        }

        log_frame_t f;
        frame_from_raw(&last, seq, flags, &f);
        uint8_t buf[PD_FRAME_LEN];
        frame_pack(&f, buf);
        (void)uart_link_write_bytes(buf, sizeof buf); /* yer yoksa atılır; seq yine artar */
        seq++;

        /* Çerçeve gittikten sonra, seyrek kurtarma (bekleme sınırı dosya başında) */
        if (!read_ok && err_run >= PD_I2C_ERRORS_TO_RECOVER &&
            (!recovered || (pd_tick_t)(now - last_recover) >= RECOVER_MIN_INTERVAL_TICKS)) {
            (void)i2c_bus_recover();
            last_recover = now;
            recovered = true;
            err_run = 0;
        }
    }
}

void app_main(void)
{
    ESP_ERROR_CHECK(uart_link_init());

    /* Init sonucu porta yazılmaz (LOG modu); başarısızsa okumalar hata verir, çerçeveler bit 5'li */
    (void)mpu6500_init();
    uint8_t who = 0;
    const esp_err_t who_err = mpu6500_read_who_am_i(&who);

    char line[PD_LINE_MAX + 1];
    const int n = line_boot(line, sizeof line, sysinfo_fw_version(), sysinfo_reset_name(),
                            who_err == ESP_OK ? (int)who : BOOT_IMU_ID_NONE);
    if (n < 0) {
        /* Geçerli girdilerle olmamalı; printf yok: panik, sonraki BOOT satırı PANIC taşır */
        abort();
    }
    (void)uart_link_write_line(line, (size_t)n);

    /* BOOT satırı yazıldıktan sonra porta yalnızca stream_task yazar (uart_link: tek yazan görev) */
    const BaseType_t ok = xTaskCreatePinnedToCore(stream_task, "stream", STREAM_TASK_STACK, NULL,
                                                  STREAM_TASK_PRIO, NULL, STREAM_TASK_CORE);
    if (ok != pdPASS) {
        abort();
    }
    /* app_main döner; ana görev silinir, akış stream_task'ta sürer */
}

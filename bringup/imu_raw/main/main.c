/*
 * imu_raw - Adım 5.5 bring-up
 *
 * mpu6500 sürücüsünü (firmware/components/drivers/mpu6500.c) kartta dener:
 *   1. uart_link'i kurar; mpu6500_init() (öneri Bölüm 14 ayarları, geri okumayla doğrulanır) ve
 *      WHO_AM_I okur.
 *   2. Tek BOOT satırı gönderir; imu_id = okunan WHO_AM_I, okunamazsa NONE (docs/protocol.md).
 *   3. "# IMU CFG ...", "# IMU INIT <esp_err adı>", "# IMU WHO_AM_I=0x.. EXPECTED=0x.." yazar.
 *   4. PRINT_PERIOD_MS aralıkla (10 Hz) bir örnek okur ve üç satır yazar:
 *        # RAW <n> a=<ax>,<ay>,<az> g=<gx>,<gy>,<gz>      ham LSB
 *        # SI a=<ax>,<ay>,<az> w=<wx>,<wy>,<wz> sat=<0|1>  imu_convert: mg, 0.1 dps
 *        # D2 yaw=<..> pitch=<..> ax=<..>                  0.1 dps, 0.1 dps, mg
 *      D2 alanları aim_tracker'ın yön işaretleriyle: yaw = -w_z × PD_AIM_YAW_SIGN,
 *      pitch = -w_y × PD_AIM_PITCH_SIGN (aim_tracker.c ile aynı), ax = a_x.
 *      Okuma hatasında "# IMU READ ERR=<toplam> <ad>".
 *
 * Bitti kriteri: WHO_AM_I kaydedildi; düzken a_z ≈ 4096 LSB (≈ 1000 mg), ters ≈ −4096; elle
 * çevirince g değişiyor; D2 işaretleri bringup/README.md 5.5'teki gibi.
 *
 * "#" önekli satırlar docs/protocol.md'de yoktur (bringup/README.md 5.2/5.4/5.5 istisnası).
 * Biçimlendirme yalnızca bu dosyadadır, porta yalnızca uart_link yazar. printf yok. Bu bir bring-up
 * programıdır, örnekleme yolu değildir: vTaskDelay serbesttir.
 */
#include <inttypes.h>
#include <stdarg.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>

#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "esp_err.h"

#include "app_config.h"
#include "board_pins.h" /* PD_MPU_ADDR, yalnızca CFG satırı için */
#include "frame_codec.h"
#include "i2c_bus.h"
#include "imu_convert.h"
#include "mpu6500.h"
#include "pd_types.h"
#include "sysinfo.h"
#include "uart_link.h"

/* Bu bring-up'a özel sabitler */
#define PRINT_PERIOD_MS 100   /* ms, örnek okuma ve yazdırma aralığı (10 Hz) */
#define INIT_RETRY_MS 1000    /* ms, mpu6500_init başarısızsa yeniden deneme aralığı */
#define BOOT_IMU_ID_NONE (-1) /* line_boot: < 0 ise "NONE" yazar */

/* Biçimlendirilmiş satırı uart_link ile yazar. Sığmayan ya da biçimlenemeyen satır atlanır
 * (yazdıracak başka yer yok); uart_link kendi atılan sayacını tutar. Satır başına ~60 B,
 * periyotta 3 satır: TX tamponu (PD_UART_TX_BUF) dolmaz, araya bekleme gerekmez. */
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

static void print_sample(uint32_t n, const imu_raw_t *raw, const calib_t *cal)
{
    imu_sample_t s;
    imu_convert(raw, cal, &s);

    /* aim_tracker.c ile aynı yön: yaw -= SIGN * w_z, pitch -= SIGN * w_y */
    const int32_t yaw = -s.w[AX_Z] * PD_AIM_YAW_SIGN;     /* 0.1 dps */
    const int32_t pitch = -s.w[AX_Y] * PD_AIM_PITCH_SIGN; /* 0.1 dps */

    emit("# RAW %" PRIu32 " a=%d,%d,%d g=%d,%d,%d\n", n, raw->accel[AX_X], raw->accel[AX_Y],
         raw->accel[AX_Z], raw->gyro[AX_X], raw->gyro[AX_Y], raw->gyro[AX_Z]);
    emit("# SI a=%" PRId32 ",%" PRId32 ",%" PRId32 " w=%" PRId32 ",%" PRId32 ",%" PRId32
         " sat=%d\n",
         s.a[AX_X], s.a[AX_Y], s.a[AX_Z], s.w[AX_X], s.w[AX_Y], s.w[AX_Z], s.saturated ? 1 : 0);
    emit("# D2 yaw=%" PRId32 " pitch=%" PRId32 " ax=%" PRId32 "\n", yaw, pitch, s.a[AX_X]);
}

void app_main(void)
{
    ESP_ERROR_CHECK(uart_link_init());

    esp_err_t init_err = mpu6500_init();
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

    emit("# IMU CFG ADDR=0x%02X HZ=%d TIMEOUT_MS=%d TICK_HZ=%d\n", PD_MPU_ADDR, PD_I2C_FREQ_HZ,
         i2c_bus_timeout_ms(), (int)configTICK_RATE_HZ);
    emit("# IMU INIT %s\n", esp_err_to_name(init_err));
    if (who_err == ESP_OK) {
        emit("# IMU WHO_AM_I=0x%02X EXPECTED=0x%02X\n", who, PD_WHO_AM_I_EXPECTED);
    } else {
        emit("# IMU WHO_AM_I=NONE %s\n", esp_err_to_name(who_err));
    }

    while (init_err != ESP_OK) {
        vTaskDelay(pdMS_TO_TICKS(INIT_RETRY_MS));
        init_err = mpu6500_init();
        emit("# IMU INIT %s\n", esp_err_to_name(init_err));
    }

    calib_t cal;
    calib_set_default(&cal); /* bias 0, ölçek 1.0: ham değerin birebir çevrimi */

    uint32_t read_errors = 0;
    TickType_t last_wake = xTaskGetTickCount();
    for (uint32_t i = 1;; i++) {
        imu_raw_t raw;
        const esp_err_t err = mpu6500_read_raw(&raw);
        if (err == ESP_OK) {
            print_sample(i, &raw, &cal);
        } else {
            read_errors++;
            emit("# IMU READ ERR=%" PRIu32 " %s\n", read_errors, esp_err_to_name(err));
        }
        vTaskDelayUntil(&last_wake, pdMS_TO_TICKS(PRINT_PERIOD_MS));
    }
}

/*
 * mpu6500.c - MPU-6500 IMU sürücüsü (bkz. mpu6500.h)
 *
 * Register adresleri ve değerleri MPU-6500 register haritasından (InvenSense RM-MPU-6500A-00) ve
 * öneri Bölüm 14'ten. Bunlar donanım sabitleridir, uygulama ayarı değildir; bu yüzden burada
 * adlandırılmış sabit olarak durur (app_config.h'te değil).
 *
 * printf yok. Örnekleme yolunda bekleme yok: mpu6500_read_raw tek I2C işlemidir.
 */
#include "mpu6500.h"

#include <stddef.h>

#include "app_config.h"
#include "board_pins.h"
#include "i2c_bus.h"

/* ---------------- Register adresleri ---------------- */
#define MPU_REG_SMPLRT_DIV 0x19
#define MPU_REG_CONFIG 0x1A
#define MPU_REG_GYRO_CONFIG 0x1B
#define MPU_REG_ACCEL_CONFIG 0x1C
#define MPU_REG_ACCEL_CONFIG2 0x1D
#define MPU_REG_ACCEL_XOUT_H 0x3B /* burst başlangıcı: ACCEL_X/Y/Z, TEMP, GYRO_X/Y/Z */
#define MPU_REG_PWR_MGMT_1 0x6B
#define MPU_REG_WHO_AM_I 0x75

/* ---------------- Ayar değerleri (öneri Bölüm 14) ---------------- */
#define MPU_VAL_PWR_MGMT_1 0x01    /* CLKSEL = 1: PLL (varsa), SLEEP = 0 */
#define MPU_VAL_SMPLRT_DIV 4       /* 1 kHz / (1 + 4) = 200 Hz */
#define MPU_VAL_CONFIG 0x02        /* DLPF_CFG = 2: gyro ~92 Hz, iç hız 1 kHz */
#define MPU_VAL_ACCEL_CONFIG2 0x02 /* A_DLPF_CFG = 2: ivme ~92 Hz */
#define MPU_VAL_GYRO_CONFIG 0x08   /* GYRO_FS_SEL = 1: ±500 °/s, 65.5 LSB/(°/s) */
#define MPU_VAL_ACCEL_CONFIG 0x10  /* ACCEL_FS_SEL = 2: ±8 g, 4096 LSB/g */

/* Burst: 7 adet big-endian int16 */
#define MPU_BURST_LEN 14 /* byte */
#define MPU_OFS_ACCEL 0  /* byte, ACCEL_XOUT_H */
#define MPU_OFS_TEMP 6   /* byte, TEMP_OUT_H */
#define MPU_OFS_GYRO 8   /* byte, GYRO_XOUT_H */

/* Sürücü ölçeği app_config.h ile uyumlu mu (derleme zamanı kontrolü) */
_Static_assert(PD_ACCEL_LSB_PER_G == 4096, "ACCEL_CONFIG 0x10 (±8 g) 4096 LSB/g verir");
_Static_assert(PD_GYRO_DPS10_NUM * 655 == PD_GYRO_DPS10_DEN * 100,
               "GYRO_CONFIG 0x08 (±500 °/s) 65.5 LSB/(°/s) verir");

typedef struct {
    uint8_t reg;
    uint8_t val;
} mpu_reg_val_t;

/* Yazma sırası öneri Bölüm 14 ile aynı: önce uyandır ve saati seç, sonra hız, filtre, aralık. */
static const mpu_reg_val_t k_init_seq[] = {
    {MPU_REG_PWR_MGMT_1, MPU_VAL_PWR_MGMT_1},     {MPU_REG_SMPLRT_DIV, MPU_VAL_SMPLRT_DIV},
    {MPU_REG_CONFIG, MPU_VAL_CONFIG},             {MPU_REG_ACCEL_CONFIG2, MPU_VAL_ACCEL_CONFIG2},
    {MPU_REG_GYRO_CONFIG, MPU_VAL_GYRO_CONFIG},   {MPU_REG_ACCEL_CONFIG, MPU_VAL_ACCEL_CONFIG},
};

static i2c_bus_dev_t s_dev;

/* buf[0] yüksek byte; işaretli 16 bit (ikinin tümleyeni) */
static int16_t be16(const uint8_t *buf)
{
    return (int16_t)(uint16_t)(((uint16_t)buf[0] << 8) | buf[1]);
}

esp_err_t mpu6500_init(void)
{
    esp_err_t err = i2c_bus_init();
    if (err != ESP_OK) {
        return err;
    }
    if (s_dev == NULL) {
        err = i2c_bus_add_device(PD_MPU_ADDR, &s_dev);
        if (err != ESP_OK) {
            s_dev = NULL;
            return err;
        }
    }

    for (size_t i = 0; i < sizeof k_init_seq / sizeof k_init_seq[0]; i++) {
        err = i2c_bus_write_reg(s_dev, k_init_seq[i].reg, k_init_seq[i].val);
        if (err != ESP_OK) {
            return err;
        }
        uint8_t back = 0;
        err = i2c_bus_read_regs(s_dev, k_init_seq[i].reg, &back, sizeof back);
        if (err != ESP_OK) {
            return err;
        }
        if (back != k_init_seq[i].val) {
            return ESP_ERR_INVALID_RESPONSE;
        }
    }
    return ESP_OK;
}

esp_err_t mpu6500_read_who_am_i(uint8_t *id)
{
    if (id == NULL) {
        return ESP_ERR_INVALID_ARG;
    }
    if (s_dev == NULL) {
        return ESP_ERR_NOT_ALLOWED;
    }
    return i2c_bus_read_regs(s_dev, MPU_REG_WHO_AM_I, id, sizeof *id);
}

esp_err_t mpu6500_read_raw(imu_raw_t *out)
{
    if (out == NULL) {
        return ESP_ERR_INVALID_ARG;
    }
    if (s_dev == NULL) {
        return ESP_ERR_NOT_ALLOWED;
    }
    uint8_t buf[MPU_BURST_LEN];
    const esp_err_t err = i2c_bus_read_regs(s_dev, MPU_REG_ACCEL_XOUT_H, buf, sizeof buf);
    if (err != ESP_OK) {
        return err;
    }
    for (int k = AX_X; k <= AX_Z; k++) {
        out->accel[k] = be16(&buf[MPU_OFS_ACCEL + 2 * k]);
        out->gyro[k] = be16(&buf[MPU_OFS_GYRO + 2 * k]);
    }
    out->temp = be16(&buf[MPU_OFS_TEMP]);
    return ESP_OK;
}

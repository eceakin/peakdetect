/*
 * led.h - Dört LED'in register seviyesinde sürücüsü (WEB, ICE, FIRE, hata)
 *
 * ESP-IDF'in gpio_* API'si kullanılmaz (öneri Bölüm 13, GPIO / IO_MUX satırı). Pinler ve aktif
 * seviye yalnızca board_pins.h'ten gelir (PD_PIN_LED_*, PD_LED_ON_LEVEL).
 *
 * Yazdırma yapmaz: led_read_regs() yalnızca register değerlerini döndürür, biçimlendirme
 * çağıranındır.
 */
#ifndef LED_H
#define LED_H

#include <stdbool.h>
#include <stdint.h>

/* LED kimlikleri; sıra bring-up'taki yakma sırasıdır */
typedef enum {
    LED_WEB = 0, /* yeşil */
    LED_ICE,     /* mavi */
    LED_FIRE,    /* kırmızı */
    LED_ERR,     /* hata (harici sarı, GPIO2) */
    LED_COUNT
} led_id_t;

/* Döküm için okunan register değerleri (ham 32 bit) */
typedef struct {
    uint32_t gpio_enable;             /* GPIO_ENABLE_REG: GPIO0-31 çıkış etkin bitleri */
    uint32_t gpio_out;                /* GPIO_OUT_REG: GPIO0-31 çıkış seviyeleri */
    uint32_t io_mux[LED_COUNT];       /* IO_MUX_GPIOn_REG: MCU_SEL, FUN_DRV, FUN_IE, FUN_PU/PD */
    uint32_t func_out_sel[LED_COUNT]; /* GPIO_FUNCn_OUT_SEL_CFG_REG: matris çıkış seçimi */
} led_regs_t;

/* Dört pini basit GPIO çıkışı yapar ve LED'leri söndürür. Her pin için sırayla:
 * GPIO_OUT_W1TC/W1TS ile sönük seviye, GPIO_FUNCn_OUT_SEL_CFG = SIG_GPIO_OUT_IDX (256),
 * GPIO_PINn.PAD_DRIVER = 0 (push-pull), IO_MUX: FUN_PU = FUN_PD = FUN_IE = 0 ve
 * MCU_SEL = PIN_FUNC_GPIO (2), en son GPIO_ENABLE_W1TS. Tekrar çağrılabilir. */
void led_init(void);

/* LED'i yakar (on = true) ya da söndürür. GPIO_OUT_W1TS / W1TC tek yazma: başka pinleri
 * etkilemez, kesme içinden de çağrılabilir. Geçersiz id bir şey yapmaz. */
void led_set(led_id_t id, bool on);

/* LED'in GPIO numarası (board_pins.h); geçersiz id için -1 */
int led_pin(led_id_t id);

/* LED'in kısa adı ("WEB", "ICE", "FIRE", "ERR"); geçersiz id için "?" */
const char *led_name(led_id_t id);

/* Register'ları okur. out NULL ise bir şey yapmaz. */
void led_read_regs(led_regs_t *out);

#endif /* LED_H */

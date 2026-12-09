/*
 * uart_link.c - Protokol satırlarının seri porta tek çıkış yolu (bkz. uart_link.h)
 *
 * printf yok: bu modül de porta yalnızca uart_write_bytes ile yazar.
 */
#include "uart_link.h"

#include "driver/uart.h"

#include "app_config.h"
#include "board_pins.h"

/*
 * Beklemeden yazma koşulu: free >= 2 * (len + UART_LINK_RB_ITEM_HDR)
 * (free = uart_get_tx_buffer_free_size, len <= PD_LINE_MAX). ESP-IDF v5.5.6 kaynağından türetildi:
 *
 * - TX tamponu NOSPLIT halka tampondur (esp_ringbuf). Her öğe bitişik yer ister: 8 B başlık
 *   (ItemHeader_t) + 4'e yuvarlanmış veri. Kuyruğa sığmayan öğe kuyruğu "dummy" yapıp başa sarar.
 * - uart_tx_all (uart_write_bytes) önce 20 B'lık açıklama öğesini (8 B başlık + 12 B uart_tx_data_t),
 *   sonra veriyi parça parça koyar: her parça xRingbufferGetCurFreeSize kadar, yani en büyük BİTİŞİK
 *   boşluk eksi 8 B. Yer 0 ise ISR yer açana kadar döngüde döner (meşgul bekleme).
 * - uart_get_tx_buffer_free_size boşluk ikiye bölündüğünde (kuyruk + baş) iki parçanın TOPLAMINI
 *   döndürür: her parçadan 8 B başlığı ve açıklama öğesinin 20 B'ını düşer. Toplamın tek parçaya
 *   sığacağı garanti değildir.
 *
 * Bu yüzden yalnızca "satırın tamamı tek parça olarak, açıklama öğesinden sonra kalan en büyük bitişik
 * boşluğa sığar" durumunda yazılır:
 * - Boşluk tek parça (işaretçi < pucFree): free + 28 B bitişik var; free >= len + 3 yeter.
 * - Tampon boş: ringbuf boşalınca işaretçileri başa almaz, işaretçi tamponun ortasında kalabilir.
 *   Fonksiyon S - 28 döndürür (S = tampon boyu) ama boşluk gerçekte kuyruk + baş = S olarak
 *   bölünmüştür; açıklamadan sonra en büyük bitişik parça >= (S - 20) / 2. Bu durum
 *   free >= 2 * len + 8 ister (BOOT'tan sonra olağan durum).
 * - Bölünmüş, açıklama kuyruğa sığıyor: kuyruk + baş >= free + 36, kuyrukta 20 B gider;
 *   max(kuyruk - 20, baş) >= (free + 16) / 2 >= len + 8 için free >= 2 * len yeter.
 * - Bölünmüş, açıklama kuyruğa sığmıyor (kuyruk <= 16 B, dummy olur): baş >= free + 20;
 *   baştan 20 + 8 + ALIGN4(len) B gerekir; free >= 8 + ALIGN4(len), yani en çok len + 11 yeter.
 * En sıkı gerçek koşul boş tampon durumudur (2 * len + 8). Seçilen free >= 2 * (len + 8) bütün
 * durumları kapsayan güvenli üst sınırdır, ona 8 B pay bırakır. len <= 64 için en çok 144 B
 * (1024 B'lık tamponun ~%14'ü).
 * ISR yalnızca yer açar ve porta tek görev yazar; kontrol ile yazma arasında boşluk küçülmez.
 * ESP-IDF'in iç düzenine bağlı olduğu için app_config.h'te değil burada durur (görev D6).
 * ESP-IDF sürümü değişirse uart_tx_all ve uart_get_tx_buffer_free_size yeniden okunmalı.
 */
#define UART_LINK_RB_ITEM_HDR 8 /* byte, esp_ringbuf ItemHeader_t (ESP32'de 2 x 4 B) */

/* Olay kuyruğu kullanılmaz (uart_driver_install'a 0 ve NULL verilir) */
#define UART_LINK_EVENT_QUEUE_LEN 0
/* Kesme ayırma bayrağı: varsayılan */
#define UART_LINK_INTR_FLAGS 0
/* RX okuma beklemez */
#define UART_LINK_NO_WAIT 0
/* Her okumada tek byte */
#define UART_LINK_READ_ONE 1

static bool s_ready;       /* sürücü kuruldu mu */
static uint32_t s_dropped;     /* atılan satır sayısı */
static uint32_t s_dropped_bin; /* atılan ikili yazma (çerçeve) sayısı */

esp_err_t uart_link_init(void)
{
    if (s_ready) {
        return ESP_OK;
    }

    const uart_config_t cfg = {
        .baud_rate = PD_UART_BAUD,
        .data_bits = UART_DATA_8_BITS,
        .parity = UART_PARITY_DISABLE,
        .stop_bits = UART_STOP_BITS_1,
        .flow_ctrl = UART_HW_FLOWCTRL_DISABLE,
        .source_clk = UART_SCLK_DEFAULT,
    };

    esp_err_t err = uart_driver_install(PD_UART_PORT, PD_UART_RX_BUF, PD_UART_TX_BUF,
                                        UART_LINK_EVENT_QUEUE_LEN, NULL, UART_LINK_INTR_FLAGS);
    if (err != ESP_OK) {
        return err;
    }
    err = uart_param_config(PD_UART_PORT, &cfg);
    if (err != ESP_OK) {
        uart_driver_delete(PD_UART_PORT);
        return err;
    }
    /* uart_set_pin çağrılmaz: UART0 varsayılan pinlerinde (GPIO1/3) kalır */

    s_ready = true; /* s_dropped sıfırlanmaz: init'ten önceki atmalar da sayılır (açılıştan beri) */

    /* D4: ilk protokol satırı satır başında başlasın */
    static const char first_newline[] = "\n";
    (void)uart_link_write_line(first_newline, sizeof first_newline - 1);
    return ESP_OK;
}

bool uart_link_write_line(const char *line, size_t len)
{
    /* Geçersiz girdi: sonu '\n' olmayan satır sonrakiyle birleşip iki satırı bozardı */
    if (!s_ready || line == NULL || len == 0 || len > PD_LINE_MAX || line[len - 1] != '\n') {
        s_dropped++;
        return false;
    }

    /* Beklemeden sığma koşulu (yukarıdaki açıklama). len <= PD_LINE_MAX, taşma yok. */
    size_t free_bytes = 0;
    if (uart_get_tx_buffer_free_size(PD_UART_PORT, &free_bytes) != ESP_OK ||
        free_bytes < 2 * (len + UART_LINK_RB_ITEM_HDR)) {
        s_dropped++;
        return false;
    }

    /* Tek çağrı: satır tampona bütün olarak girer, başka yazıyla karışmaz */
    if (uart_write_bytes(PD_UART_PORT, line, len) != (int)len) {
        s_dropped++;
        return false;
    }
    return true;
}

bool uart_link_write_bytes(const uint8_t *buf, size_t len)
{
    /* Üst sınır PD_LINE_MAX: beklemeden sığma koşulu (dosya başı) len <= PD_LINE_MAX için türetildi */
    if (!s_ready || buf == NULL || len == 0 || len > PD_LINE_MAX) {
        s_dropped_bin++;
        return false;
    }

    /* write_line ile aynı koşul (dosya başındaki açıklama). len <= PD_LINE_MAX, taşma yok. */
    size_t free_bytes = 0;
    if (uart_get_tx_buffer_free_size(PD_UART_PORT, &free_bytes) != ESP_OK ||
        free_bytes < 2 * (len + UART_LINK_RB_ITEM_HDR)) {
        s_dropped_bin++;
        return false;
    }

    /* Tek çağrı: çerçeve tampona bütün olarak girer, bölünmez */
    if (uart_write_bytes(PD_UART_PORT, buf, len) != (int)len) {
        s_dropped_bin++;
        return false;
    }
    return true;
}

int uart_link_read_byte(void)
{
    if (!s_ready) {
        return -1;
    }
    uint8_t b = 0;
    if (uart_read_bytes(PD_UART_PORT, &b, UART_LINK_READ_ONE, UART_LINK_NO_WAIT) != UART_LINK_READ_ONE) {
        return -1;
    }
    return (int)b;
}

uint32_t uart_link_dropped(void)
{
    return s_dropped;
}

uint32_t uart_link_dropped_bin(void)
{
    return s_dropped_bin;
}

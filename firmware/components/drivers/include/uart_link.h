/*
 * uart_link.h - Protokol satırlarının seri porta tek çıkış yolu
 *
 * ESP-IDF UART sürücüsü (uart_driver_install) üzerinde çalışır. Port, baud ve tampon boyları
 * board_pins.h (PD_UART_PORT) ve app_config.h'ten (PD_UART_BAUD, PD_UART_TX_BUF, PD_UART_RX_BUF)
 * gelir. UART0'ın pinleri (TX = GPIO1, RX = GPIO3) değiştirilmez.
 *
 * Kural: porta yalnızca bu modül yazar. Sürücü ve uygulama kodunda printf kullanılmaz
 * (docs/protocol.md: port yalnızca protokol satırlarını taşır).
 *
 * Yazma hiç beklemez: TX tamponunda satırın beklemeden sığacağı garanti değilse satır atılır,
 * sayaç artar (öneri Bölüm 13: tampon doluysa veri atılır, görev beklemez; koşulun ESP-IDF
 * v5.5.6'dan türetilişi uart_link.c'de). Bir satır tek uart_write_bytes çağrısıyla gider, bölünmez.
 *
 * Yazan görev tektir: yer kontrolü ile yazma arasında başka bir görev porta yazmamalıdır.
 */
#ifndef UART_LINK_H
#define UART_LINK_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#include "esp_err.h"

/* Sürücüyü kurar (8N1, akış kontrolü yok) ve ilk satırdan önce tek '\n' gönderir:
 * ROM açılış metninin son satırı yarım kalmış olsa bile ilk protokol satırı satır başında
 * başlar (görev 2026-12-08_bringup-uart_boot, D4). İkinci çağrı bir şey yapmaz, ESP_OK döner. */
esp_err_t uart_link_init(void);

/* line[0..len) aralığını tek parça gönderir (satır '\n' ile bitmiş olmalı, en fazla PD_LINE_MAX).
 * Beklemez. Sürücü kurulu değilse, girdi geçersizse (NULL, len 0 ya da > PD_LINE_MAX, son byte
 * '\n' değil) ya da TX tamponunda yer yoksa satırı atar, atılan sayacını artırır ve false döner. */
bool uart_link_write_line(const char *line, size_t len);

/* İkili veri (ör. 16 byte'lık log çerçevesi, docs/protocol.md Bölüm 2) buf[0..len) aralığını tek
 * parça gönderir. write_line ile aynı beklemeden sığma koşulunu kullanır; '\n' şartı yoktur.
 * Beklemez. Sürücü kurulu değilse, girdi geçersizse (NULL, len 0 ya da > PD_LINE_MAX) ya da TX
 * tamponunda yer yoksa veriyi atar, ikili atılan sayacını artırır ve false döner. */
bool uart_link_write_bytes(const uint8_t *buf, size_t len);

/* RX'ten beklemeden bir byte okur: 0..255, byte yoksa -1. */
int uart_link_read_byte(void);

/* Açılıştan beri atılan satır sayısı, init'ten önceki çağrılar dahil (ileride STAT satırı için). */
uint32_t uart_link_dropped(void);

/* Açılıştan beri atılan uart_link_write_bytes çağrısı sayısı (LOG modunda: atılan çerçeve). */
uint32_t uart_link_dropped_bin(void);

#endif /* UART_LINK_H */

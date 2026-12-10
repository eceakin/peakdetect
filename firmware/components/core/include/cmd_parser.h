/*
 * cmd_parser.h - PC -> kart UART komut satırı ayrıştırıcısı (docs/protocol.md Sürüm 4)
 *
 * Byte byte beslenir; '\n' geldiğinde satırı yorumlayıp bir komut döndürür.
 * Kurallar (docs/protocol.md "PC -> kart komutları"):
 *   - Yalnızca ASCII, büyük harf, boşluksuz: "AIMMODE,FREE\n" / "AIMMODE,HOLD\n".
 *   - '\r' yok sayılır.
 *   - Satır '\n' dahil en fazla PD_LINE_MAX byte'tır; daha uzun satırlar bir sonraki '\n'e
 *     kadar sessizce atılır, sonraki geçerli satır normal tanınır.
 *   - Bozuk ya da bilinmeyen satırlar CMD_NONE döner (hata satırı üretilmez).
 *
 * Durum modül içinde static tutulur; testler arasında cmd_reset() çağrılır.
 */
#ifndef CMD_PARSER_H
#define CMD_PARSER_H

#include <stdint.h>

typedef enum {
    CMD_NONE = 0,
    CMD_AIM_FREE, /* AIMMODE,FREE */
    CMD_AIM_HOLD, /* AIMMODE,HOLD */
} cmd_t;

/* Biriken yarım satırı ve taşma durumunu sıfırlar. */
void cmd_reset(void);

/* Gelen tek byte'ı işler. Satır tamamlanıp geçerli bir komut oluştuysa onu, değilse CMD_NONE döner. */
cmd_t cmd_feed_byte(uint8_t b);

#endif /* CMD_PARSER_H */

#include "cmd_parser.h"

#include <stdbool.h>
#include <stddef.h>
#include <string.h>

#include "app_config.h"

/* '\n' dahil en fazla PD_LINE_MAX byte -> içerik en fazla PD_LINE_MAX - 1 byte */
#define CMD_MAX_CONTENT (PD_LINE_MAX - 1u)

static const char CMD_STR_AIM_FREE[] = "AIMMODE,FREE";
static const char CMD_STR_AIM_HOLD[] = "AIMMODE,HOLD";

static uint8_t s_buf[CMD_MAX_CONTENT]; /* biriken satır içeriği ('\n' ve '\r' hariç) */
static uint8_t s_len;                  /* byte, s_buf'taki geçerli uzunluk */
static bool s_overflow;                /* satır PD_LINE_MAX'ı aştı: sonraki '\n'e kadar at */

void cmd_reset(void)
{
    s_len = 0;
    s_overflow = false;
}

static cmd_t parse_complete_line(void)
{
    if (s_len == (sizeof CMD_STR_AIM_FREE - 1u) &&
        memcmp(s_buf, CMD_STR_AIM_FREE, sizeof CMD_STR_AIM_FREE - 1u) == 0) {
        return CMD_AIM_FREE;
    }
    if (s_len == (sizeof CMD_STR_AIM_HOLD - 1u) &&
        memcmp(s_buf, CMD_STR_AIM_HOLD, sizeof CMD_STR_AIM_HOLD - 1u) == 0) {
        return CMD_AIM_HOLD;
    }
    return CMD_NONE;
}

cmd_t cmd_feed_byte(uint8_t b)
{
    if (b == (uint8_t)'\r') {
        return CMD_NONE;
    }
    if (b == (uint8_t)'\n') {
        cmd_t res = CMD_NONE;
        if (!s_overflow) {
            res = parse_complete_line();
        }
        s_len = 0;
        s_overflow = false;
        return res;
    }
    if (s_overflow) {
        return CMD_NONE;
    }
    if (s_len >= CMD_MAX_CONTENT) {
        s_overflow = true;
        s_len = 0;
        return CMD_NONE;
    }
    s_buf[s_len++] = b;
    return CMD_NONE;
}

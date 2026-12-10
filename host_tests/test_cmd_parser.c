#include <stddef.h>
#include <stdint.h>
#include <string.h>

#include "app_config.h"
#include "cmd_parser.h"
#include "unity.h"

void setUp(void) { cmd_reset(); }
void tearDown(void) {}

/* Bir metni byte byte besler; yalnızca son byte'ta komut döndüğünü doğrular. */
static cmd_t feed_str(const char *s)
{
    size_t len = strlen(s);
    cmd_t last = CMD_NONE;
    for (size_t i = 0; i < len; i++) {
        cmd_t c = cmd_feed_byte((uint8_t)s[i]);
        if (i + 1u < len) {
            TEST_ASSERT_EQUAL(CMD_NONE, c);
        }
        last = c;
    }
    return last;
}

static void test_free_and_hold_recognized(void)
{
    TEST_ASSERT_EQUAL(CMD_AIM_FREE, feed_str("AIMMODE,FREE\n"));
    TEST_ASSERT_EQUAL(CMD_AIM_HOLD, feed_str("AIMMODE,HOLD\n"));
}

static void test_cr_is_ignored(void)
{
    TEST_ASSERT_EQUAL(CMD_AIM_FREE, feed_str("AIMMODE,FREE\r\n"));
    TEST_ASSERT_EQUAL(CMD_AIM_HOLD, feed_str("AIMMODE,HOLD\r\n"));
    TEST_ASSERT_EQUAL(CMD_AIM_FREE, feed_str("AIM\rMODE,FR\rEE\r\n"));
}

static void test_chunked_delivery(void)
{
    const char *p1 = "AIMMO";
    const char *p2 = "DE,FR";
    const char *p3 = "EE\n";

    for (size_t i = 0; p1[i] != '\0'; i++) {
        TEST_ASSERT_EQUAL(CMD_NONE, cmd_feed_byte((uint8_t)p1[i]));
    }
    for (size_t i = 0; p2[i] != '\0'; i++) {
        TEST_ASSERT_EQUAL(CMD_NONE, cmd_feed_byte((uint8_t)p2[i]));
    }
    TEST_ASSERT_EQUAL(CMD_NONE, cmd_feed_byte((uint8_t)p3[0]));
    TEST_ASSERT_EQUAL(CMD_NONE, cmd_feed_byte((uint8_t)p3[1]));
    TEST_ASSERT_EQUAL(CMD_AIM_FREE, cmd_feed_byte((uint8_t)p3[2]));
}

static void test_malformed_and_unknown_return_none(void)
{
    const char *bad[] = {
        "\n",
        "\r\n",
        "AIMMODE\n",
        "AIMMODE,\n",
        "AIMMODE,AUTO\n",
        "AIMMODE,FREE,1\n",
        "AIMMODE, FREE\n",
        "AIMMODE,FREE \n",
        " AIMMODE,FREE\n",
        "CFG,MED\n",
        "BOOT,0.1.0,POWERON,0x68\n",
        "XYZ\n",
    };
    for (size_t i = 0; i < sizeof bad / sizeof bad[0]; i++) {
        TEST_ASSERT_EQUAL(CMD_NONE, feed_str(bad[i]));
    }
    /* Bozuk satırlardan sonra geçerli satır yine tanınır */
    TEST_ASSERT_EQUAL(CMD_AIM_HOLD, feed_str("AIMMODE,HOLD\n"));
}

static void test_lowercase_not_recognized(void)
{
    TEST_ASSERT_EQUAL(CMD_NONE, feed_str("aimmode,free\n"));
    TEST_ASSERT_EQUAL(CMD_NONE, feed_str("aimmode,hold\n"));
    TEST_ASSERT_EQUAL(CMD_NONE, feed_str("AIMMODE,free\n"));
    TEST_ASSERT_EQUAL(CMD_NONE, feed_str("AIMMODE,hold\n"));
    TEST_ASSERT_EQUAL(CMD_NONE, feed_str("AimMode,FREE\n"));
}

static void test_embedded_nul_rejected(void)
{
    const uint8_t raw[] = {'A', 'I', 'M', 'M', 'O', 'D', 'E', ',', 'F', 'R', 'E', 'E', 0, 'X', '\n'};
    for (size_t i = 0; i < sizeof raw; i++) {
        TEST_ASSERT_EQUAL(CMD_NONE, cmd_feed_byte(raw[i]));
    }
}

/* 64 byte'tan uzun satırın tamamı '\n'e kadar atılır (sonunda geçerli metin olsa bile)
 * ve sonraki doğru satır normal tanınır. */
static void test_overlong_line_discarded_and_next_recognized(void)
{
    /* PD_LINE_MAX byte içerik + '\n' = 65 byte (sınırı 1 byte aşar) */
    for (int i = 0; i < PD_LINE_MAX; i++) {
        TEST_ASSERT_EQUAL(CMD_NONE, cmd_feed_byte((uint8_t)'A'));
    }
    TEST_ASSERT_EQUAL(CMD_NONE, cmd_feed_byte((uint8_t)'\n'));
    TEST_ASSERT_EQUAL(CMD_AIM_FREE, feed_str("AIMMODE,FREE\n"));

    /* Çok uzun satırın kuyruğu "AIMMODE,HOLD\n" olsa bile tamamı atılmalı */
    for (int i = 0; i < 100; i++) {
        TEST_ASSERT_EQUAL(CMD_NONE, cmd_feed_byte((uint8_t)'X'));
    }
    TEST_ASSERT_EQUAL(CMD_NONE, feed_str("AIMMODE,HOLD\n"));

    /* Sonraki normal satır tanınır */
    TEST_ASSERT_EQUAL(CMD_AIM_HOLD, feed_str("AIMMODE,HOLD\n"));
}

/* Tam 64 byte (63 içerik + '\n') taşma sayılmaz; bilinmeyen komut olarak CMD_NONE döner */
static void test_exact_max_line_length_then_valid(void)
{
    for (int i = 0; i < PD_LINE_MAX - 1; i++) {
        TEST_ASSERT_EQUAL(CMD_NONE, cmd_feed_byte((uint8_t)'Z'));
    }
    TEST_ASSERT_EQUAL(CMD_NONE, cmd_feed_byte((uint8_t)'\n'));
    TEST_ASSERT_EQUAL(CMD_AIM_FREE, feed_str("AIMMODE,FREE\n"));
}

static void test_reset_clears_partial_and_overflow(void)
{
    for (int i = 0; i < 80; i++) {
        TEST_ASSERT_EQUAL(CMD_NONE, cmd_feed_byte((uint8_t)'Q'));
    }
    cmd_reset();
    TEST_ASSERT_EQUAL(CMD_AIM_FREE, feed_str("AIMMODE,FREE\n"));
}

int main(void)
{
    UNITY_BEGIN();
    RUN_TEST(test_free_and_hold_recognized);
    RUN_TEST(test_cr_is_ignored);
    RUN_TEST(test_chunked_delivery);
    RUN_TEST(test_malformed_and_unknown_return_none);
    RUN_TEST(test_lowercase_not_recognized);
    RUN_TEST(test_embedded_nul_rejected);
    RUN_TEST(test_overlong_line_discarded_and_next_recognized);
    RUN_TEST(test_exact_max_line_length_then_valid);
    RUN_TEST(test_reset_clears_partial_and_overflow);
    return UNITY_END();
}

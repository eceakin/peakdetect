/*
 * sysinfo.c - BOOT satırının alanları (bkz. sysinfo.h)
 */
#include "sysinfo.h"

#include "esp_system.h"

#include "app_config.h"

const char *sysinfo_reset_name(void)
{
    switch (esp_reset_reason()) {
    case ESP_RST_POWERON:
        return "POWERON";
    case ESP_RST_EXT:
        return "EXT";
    case ESP_RST_SW:
        return "SW";
    case ESP_RST_PANIC:
        return "PANIC";
    case ESP_RST_INT_WDT:
        return "INT_WDT";
    case ESP_RST_TASK_WDT:
        return "TASK_WDT";
    case ESP_RST_WDT:
        return "WDT";
    case ESP_RST_BROWNOUT:
        return "BROWNOUT";
    default:
        /* UNKNOWN, DEEPSLEEP, SDIO, USB, JTAG, EFUSE, PWR_GLITCH, CPU_LOCKUP, ... */
        return "OTHER";
    }
}

const char *sysinfo_fw_version(void)
{
    return PD_FW_VERSION;
}

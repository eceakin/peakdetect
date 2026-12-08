/*
 * sysinfo.h - BOOT satırının alanları: firmware sürümü ve reset sebebi
 *
 * Adlar docs/protocol.md "Alanlar" tablosundaki reset değerleriyle birebirdir.
 */
#ifndef SYSINFO_H
#define SYSINFO_H

/* esp_reset_reason() -> "POWERON", "EXT", "SW", "PANIC", "INT_WDT", "TASK_WDT", "WDT",
 * "BROWNOUT"; geri kalan her sebep "OTHER". Hiçbir zaman NULL dönmez.
 * Not: ESP32'de EN tuşu çipi baştan başlatır, sebep "POWERON" okunur. */
const char *sysinfo_reset_name(void);

/* PD_FW_VERSION (app_config.h) */
const char *sysinfo_fw_version(void);

#endif /* SYSINFO_H */

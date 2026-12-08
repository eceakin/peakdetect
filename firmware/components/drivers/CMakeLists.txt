# drivers: donanıma dokunan tek katman
# PRIV_REQUIRES core: yalnızca .c dosyalarındaki app_config.h sabitleri için; genel başlıklar core
# başlığı içermez, bu yüzden core'un include yolu drivers kullanıcılarına yayılmaz
# (görev 2026-12-08_bringup-uart_boot, D2 ve C2).
# esp_driver_uart: uart_link; esp_system: sysinfo (esp_reset_reason); soc: led (register
# adresleri ve GPIO_PIN_MUX_REG; led register seviyesindedir, esp_driver_gpio istenmez);
# esp_driver_i2c: i2c_bus (driver/i2c_master.h). Genel başlık i2c_bus.h ESP-IDF I2C başlığını
# içermez (ileri bildirim), bu yüzden PRIV_REQUIRES yeterli.
idf_component_register(SRCS "drivers.c" "uart_link.c" "sysinfo.c" "led.c" "i2c_bus.c"
                       INCLUDE_DIRS "include"
                       PRIV_REQUIRES core esp_driver_uart esp_driver_i2c esp_system soc)

# drivers: donanıma dokunan tek katman
# REQUIRES core: genel başlık mpu6500.h, imu_raw_t için pd_types.h'i içerir (adsız struct typedef'i
# ileri bildirilemez), bu yüzden core'un include yolu drivers kullanıcılarına yayılır. Bağımlılık
# yönü değişmez (drivers -> core); 5.3'teki PRIV_REQUIRES kararı (görev
# 2026-12-08_bringup-uart_boot, D2 ve C2) 5.5'te böyle genişledi (görev 2026-12-08_bringup-imu_raw).
# esp_driver_uart: uart_link; esp_system: sysinfo (esp_reset_reason); soc: led (register
# adresleri ve GPIO_PIN_MUX_REG; led register seviyesindedir, esp_driver_gpio istenmez);
# esp_driver_i2c: i2c_bus (driver/i2c_master.h). Genel başlık i2c_bus.h ESP-IDF I2C başlığını
# içermez (ileri bildirim), bu yüzden PRIV_REQUIRES yeterli. mpu6500 yalnızca i2c_bus'ı kullanır.
# timebase: register seviyesinde (soc), kesme bağlama esp_intr_alloc (esp_hw_support, ortak bileşen);
# genel başlığı FreeRTOS TaskHandle_t'yi içerir (freertos ortak bileşen), ek REQUIRES gerekmez.
# button: register seviyesinde (soc: gpio_reg.h, io_mux_reg.h, rtc_io_reg.h), esp_intr_alloc
# (esp_hw_support); ISR kenar zamanını esp_timer_get_time ile alır -> esp_timer (ortak bileşen
# değil, açıkça istenir). Genel başlık button.h yalnızca esp_err.h içerir, PRIV_REQUIRES yeterli.
# buzzer: register seviyesinde LEDC (soc: ledc_reg.h, dport_reg.h, gpio_reg.h, io_mux_reg.h);
# esp_driver_ledc ve esp_driver_gpio istenmez.
# wdt: register seviyesinde TG0 MWDT (soc: timer_group_reg.h, dport_reg.h); esp_task_wdt API'si
# kullanılmaz.
idf_component_register(SRCS "drivers.c" "uart_link.c" "sysinfo.c" "led.c" "i2c_bus.c" "mpu6500.c"
                            "timebase.c" "button.c" "buzzer.c" "wdt.c"
                       INCLUDE_DIRS "include"
                       REQUIRES core
                       PRIV_REQUIRES esp_driver_uart esp_driver_i2c esp_system esp_timer soc)

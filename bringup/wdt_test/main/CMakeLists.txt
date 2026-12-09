# drivers: wdt, uart_link, sysinfo; core: frame_codec (line_boot) ve app_config.h;
# esp_timer: HANG anının zaman damgası (µs)
idf_component_register(SRCS "main.c"
                       REQUIRES drivers core esp_timer)

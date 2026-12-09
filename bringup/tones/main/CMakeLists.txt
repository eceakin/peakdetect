# drivers: buzzer, uart_link, sysinfo; core: frame_codec (line_boot) ve app_config.h;
# esp_timer: ölçüm penceresi süresi (µs); esp_driver_pcnt: GPIO18 frekans ölçümü (yalnızca bring-up)
idf_component_register(SRCS "main.c"
                       REQUIRES drivers core esp_timer esp_driver_pcnt)

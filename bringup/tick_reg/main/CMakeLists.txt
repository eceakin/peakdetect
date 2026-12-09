# drivers: timebase, uart_link, sysinfo; core: frame_codec (line_boot) ve app_config.h;
# esp_timer: esp_timer_get_time (aralık ölçümü; ortak bileşen değil, açıkça istenir)
idf_component_register(SRCS "main.c"
                       REQUIRES drivers core esp_timer)

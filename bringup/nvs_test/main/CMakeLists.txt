# services: svc_settings, svc_report;
# drivers: uart_link, sysinfo;
# core: settings_codec, event_reporter, app_config.h, pd_types.h;
# nvs_flash: bozuk/yanlış sürüm/aralık dışı test blob'larını doğrudan NVS'e yazmak için.
idf_component_register(SRCS "main.c"
                       REQUIRES services drivers core nvs_flash)

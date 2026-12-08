# drivers: i2c_bus, uart_link, sysinfo; core: frame_codec (line_boot) ve app_config.h (PD_LINE_MAX)
idf_component_register(SRCS "main.c"
                       REQUIRES drivers core)

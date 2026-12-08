# drivers: uart_link, sysinfo; core: frame_codec (line_boot) ve app_config.h
idf_component_register(SRCS "main.c"
                       REQUIRES drivers core)

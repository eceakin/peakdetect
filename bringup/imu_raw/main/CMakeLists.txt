# drivers: mpu6500, uart_link, sysinfo; core: frame_codec (line_boot), imu_convert, app_config.h
idf_component_register(SRCS "main.c"
                       REQUIRES drivers core)

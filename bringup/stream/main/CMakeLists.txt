# drivers: mpu6500, i2c_bus, timebase, uart_link, sysinfo;
# core: frame_codec (frame_from_raw, frame_pack, line_boot), imu_convert (doyma), app_config.h
idf_component_register(SRCS "main.c"
                       REQUIRES drivers core)

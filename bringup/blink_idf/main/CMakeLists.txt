# drivers: board_pins.h için; esp_driver_gpio: ESP-IDF GPIO sürücüsü (gpio_config, gpio_set_level)
idf_component_register(SRCS "main.c"
                       REQUIRES drivers esp_driver_gpio)

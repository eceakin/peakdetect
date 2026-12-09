idf_component_register(SRCS "app.c"
                       INCLUDE_DIRS "include"
                       REQUIRES core drivers services
                       PRIV_REQUIRES esp_timer)

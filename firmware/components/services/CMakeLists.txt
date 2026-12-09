# services: core kararlarını drivers'a bağlayan ince katman
# Bağımlılık yönü: services -> core + drivers (app -> services -> core + drivers).
idf_component_register(SRCS "svc_button.c" "svc_feedback.c" "svc_report.c" "svc_settings.c"
                       INCLUDE_DIRS "include"
                       REQUIRES core drivers
                       PRIV_REQUIRES nvs_flash)

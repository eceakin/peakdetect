# services: svc_button, svc_feedback, svc_report;
# drivers: uart_link, sysinfo, timebase;
# core: event_reporter, app_config.h, pd_types.h.
idf_component_register(SRCS "main.c"
                       REQUIRES services drivers core)

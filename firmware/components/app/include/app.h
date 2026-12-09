/*
 * app.h - PeakDetect ana uygulama giriş noktası (iş 4.1b)
 *
 * app_main() yalnızca app_start() çağırır. Donanım kurulumu, çekirdek modül
 * sıfırlamaları ve çekirdek 1'deki 200 Hz sampling_task burada birleştirilir.
 */
#ifndef APP_H
#define APP_H

/* Sistemi kurar, BOOT satırını gönderir ve çekirdek 1'de sampling_task'ı başlatır. */
void app_start(void);

#endif /* APP_H */

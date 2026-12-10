/*
 * app_config.h - PeakDetect sayıları tek yerde
 *
 * Kodun içinde sayı yazılmaz; süreler, eşikler ve limitler buradan gelir.
 * Süreler hem ms hem tick (5 ms) olarak verilir. Her süre 5 ms'nin katı olmalı;
 * aşağıdaki kontroller değilse derlemeyi durdurur.
 *
 * Bu dosya core içindedir çünkü PC testleri de bu sayıları kullanır.
 * Pin numaraları burada DEĞİL, drivers/include/board_pins.h içindedir.
 */
#ifndef APP_CONFIG_H
#define APP_CONFIG_H

/* ---------------- Sürüm ---------------- */
#define PD_FW_VERSION "0.1.0"
#define PD_SETTINGS_VERSION 1 /* settings_t düzeni değişirse artırın */
#define PD_SETTINGS_BLOB_LEN 16 /* byte: ver(1) + sens(1) + gyro_bias(6) + accel_scale(6) + crc16(2) */

/* ---------------- Zaman tabanı ---------------- */
#define PD_TICK_MS 5
#define PD_SAMPLE_HZ (1000 / PD_TICK_MS) /* 200 */
#define PD_MS_TO_TICKS(ms) ((ms) / PD_TICK_MS)

#define PD_WINDOW_MS 60
#define PD_WINDOW_SAMPLES PD_MS_TO_TICKS(PD_WINDOW_MS) /* 12 */

#define PD_COOLDOWN_MS 500
#define PD_COOLDOWN_TICKS PD_MS_TO_TICKS(PD_COOLDOWN_MS) /* 100 */

#define PD_ABILITY_LED_MS 300
#define PD_ABILITY_LED_TICKS PD_MS_TO_TICKS(PD_ABILITY_LED_MS) /* 60 */

#define PD_DEBOUNCE_SAMPLES 6 /* 6 x 5 ms = 30 ms aynı seviye */
#define PD_LONG_PRESS_MS 1000
#define PD_LONG_PRESS_TICKS PD_MS_TO_TICKS(PD_LONG_PRESS_MS) /* 200 */

/* button sürücüsü: ISR'in kenar zamanlarını yazdığı halka tampon (görev 2026-12-09_bringup-button_reg) */
#define PD_BUTTON_EDGE_BUF_LEN 128 /* kenar kaydı, adet; 2'nin kuvveti (indeks maskeyle sarar). Yalnızca bring-up (5.7 zıplama ölçümü): ürün ISR'ı yalnızca bayrak kaldırır (görev 2026-12-09_bringup-button_reg D4) */

/* timebase sürücüsü: TG0 Timer 0, 200 Hz örnekleme tiki (öneri Bölüm 13, register tablosu) */
#define PD_APB_CLK_MHZ 80      /* MHz, APB saati (TG0 zamanlayıcılarının kaynağı) */
#define PD_TIMEBASE_DIVIDER 80 /* TIMG0_T0CONFIG.DIVIDER: 80 MHz / 80 = 1 MHz sayım (1 sayım = 1 µs) */
#define PD_TIMEBASE_ALARM_COUNT (PD_APB_CLK_MHZ * PD_TICK_MS * 1000 / PD_TIMEBASE_DIVIDER) /* sayım (1 MHz sayımda, = PD_TICK_MS × 1000), 5000 */

#define PD_LOOP_TIMEOUT_MS 20  /* tik gelmezse loop-overrun hatası */
#define PD_WDT_TIMEOUT_MS 500  /* görev watchdog'u */

/* ---------------- Sensör ölçekleri ---------------- */
#define PD_ACCEL_LSB_PER_G 4096 /* ±8 g */
#define PD_ACCEL_MG_NUM 125     /* mg = raw * 125 / 512 */
#define PD_ACCEL_MG_DEN 512
#define PD_GYRO_DPS10_NUM 20    /* 0.1 dps = raw * 20 / 131 */
#define PD_GYRO_DPS10_DEN 131
#define PD_SAT_LIMIT 32767      /* |raw| >= bu ise doymuş */
#define PD_SCALE_Q10_ONE 1024   /* accel_scale = 1.0 */

/* ---------------- Kalibrasyon ---------------- */
#define PD_CALIB_SAMPLES 200        /* 1 s hareketsiz */
#define PD_CALIB_MAX_SPREAD_LSB 130 /* bir eksende max-min > ~2 °/s ise FAIL (el kıpırdadı) */
#define PD_GYRO_BIAS_LIMIT_LSB 1310 /* |bias| > ~20 °/s ise kayıt geçersiz */
#define PD_ACCEL_SCALE_MIN_Q10 973  /* 0.95 */
#define PD_ACCEL_SCALE_MAX_Q10 1075 /* 1.05 */
#define PD_CALIB_SETTLE_MS 500     /* ms, uzun basıştan sonra bırakma hareketi için bekleme (örnekler yok sayılır) */
#define PD_CALIB_SETTLE_TICKS PD_MS_TO_TICKS(PD_CALIB_SETTLE_MS) /* tick, 100 */

/* ---------------- Yerçekimi filtresi ---------------- */
#define PD_GRAVITY_SHIFT 6         /* g_est += (a - g_est) >> 6, ~0.3 s */
#define PD_GRAVITY_FREEZE_W 1500   /* 0.1 dps, |wx|+|wy|+|wz| > 150 °/s ise dondur */

/* ---------------- Eşikler (Medium, başlangıç tahmini; Adım 8'de veriyle güncellenir) ---------------- */
#define PD_TH_TRIGGER_MG 800  /* mg, ARMED için ivme */
#define PD_TH_TRIGGER_W 2500  /* 0.1 dps, ARMED için dönüş (250 °/s) */
#define PD_TH_WEB_W_MIN 3500  /* 0.1 dps, 350 °/s */
#define PD_TH_WEB_A_MAX 1500  /* mg, 1.5 g */
#define PD_TH_ICE_A_MIN 1200  /* mg, 1.2 g */
#define PD_TH_FIRE_A_MIN 1500 /* mg, 1.5 g */
#define PD_TH_DOMINANCE_X10 15 /* 1.5 kat baskınlık */
#define PD_REARM_PCT 70        /* cooldown sonrası sinyal tetik eşiğinin %70'inin altına inmeden ARMED olmaz */
#define PD_REARM_QUIET_TICKS 10 /* ...ve bu kadar örnek (50 ms) art arda sakin kalmalı: hızlanma/yavaşlama arasındaki sıfır geçişi yeni pencere açmasın */
#define PD_AMBIGUITY_GAP_PCT 20 /* iki kural birden geçerse: margin farkı >= bu ise büyük olan kazanır, değilse AMBIGUOUS */

/* Hassasiyet çarpanları, yüzde */
#define PD_SENS_LOW_PCT 130
#define PD_SENS_MED_PCT 100
#define PD_SENS_HIGH_PCT 75
#define PD_SENS_DEFAULT 1 /* SENS_MED */

/* ---------------- Sensör ve haberleşme ---------------- */
#define PD_WHO_AM_I_EXPECTED 0x68 /* Modülün çipinde MPU-6050 yazıyor; WHO_AM_I 0x68 (5.5, 2026-12-08_imu_raw.txt). */
#define PD_I2C_FREQ_HZ 400000
#define PD_I2C_TIMEOUT_MS 2
#define PD_I2C_RETRIES 3
#define PD_I2C_ERRORS_TO_RECOVER 3 /* art arda bu kadar hata -> bus reset */
#define PD_STUCK_SAMPLES 200       /* 1 s birebir aynı örnek -> sensör takıldı */

#define PD_UART_BAUD 115200
#define PD_UART_TX_BUF 1024
#define PD_UART_RX_BUF 256 /* byte, ESP-IDF RX tamponu; donanım FIFO'sundan (128 B) büyük olmalı */
#define PD_LINE_MAX 64 /* bir metin satırının en fazla uzunluğu, \n dahil */
#define PD_CMD_MAX_BYTES_PER_TICK 16 /* byte, her 5 ms tick'te UART RX'ten okunan en fazla komut byte'ı */
#define PD_REPORT_MAX_LINES 2 /* satır, event_reporter'ın tek çağrıda ürettiği en fazla satır (AIM + EVT) */

#define PD_FRAME_SYNC 0xA5
#define PD_FRAME_LEN 16

#define PD_NET_QUEUE_LEN 8 /* opsiyonel Wi-Fi olay kuyruğu */

/* ---------------- Nişan (AIM satırı, docs/protocol.md) ---------------- */
#define PD_AIM_PERIOD_MS 20                                  /* ms, RUN modunda AIM periyodu (50 Hz) */
#define PD_AIM_PERIOD_TICKS PD_MS_TO_TICKS(PD_AIM_PERIOD_MS) /* tick, 4 */
#define PD_AIM_YAW_MIN_DDEG (-1800)  /* 0.1°, -180.0° (dahil) */
#define PD_AIM_YAW_MAX_DDEG 1799     /* 0.1°, +179.9°; +180.0° geçilince -180.0°'ye sarar */
#define PD_AIM_PITCH_MIN_DDEG (-900) /* 0.1°, -90.0°; sınırlanır, sarmaz */
#define PD_AIM_PITCH_MAX_DDEG 900    /* 0.1°, +90.0°; sınırlanır, sarmaz */

/* aim_tracker: nişan hesabı (başlangıç değerleri; gerçek kartla ve oyunla ayarlanır) */
#define PD_AIM_FREEZE_W 1500   /* 0.1 dps, |wx|+|wy|+|wz| bundan büyükse nişan donar (150 °/s: büyü hareketi) */
#define PD_AIM_CALM_MS 50                                     /* ms, donukken bu kadar art arda sakin kalınca çözülür */
#define PD_AIM_CALM_TICKS PD_MS_TO_TICKS(PD_AIM_CALM_MS)       /* tick, 10 */
#define PD_AIM_LOOKBACK_MS 30                                 /* ms, donunca bu kadar önceki nişan tutulur */
#define PD_AIM_LOOKBACK_TICKS PD_MS_TO_TICKS(PD_AIM_LOOKBACK_MS) /* tick, 6 */
#define PD_AIM_DEADZONE_W 20   /* 0.1 dps, |w| bundan küçükse nişana eklenmez (2 °/s, bias kalıntısı kaymasın) */
#define PD_AIM_PITCH_SHIFT 6   /* pitch += (pitch_ivme - pitch) >> 6: ivmeye çekilme, ~64 örnek = ~0.32 s */
#define PD_AIM_ACC_GATE_MG 150 /* mg, ||a| - 1 g| bundan küçükse (el hızlanmıyor) pitch ivmeyle düzeltilir */
#define PD_AIM_YAW_SIGN 1      /* +1 ya da -1: sensör yönü ters takıldıysa (D2, gerçek kartla doğrulanacak) */
#define PD_AIM_PITCH_SIGN 1    /* +1 ya da -1: aynı sebeple */

/* ---------------- Geri bildirim desenleri (feedback_player, öneri Bölüm 9) ---------------- */
/* Frekanslar (Hz) */
#define PD_FB_WEB_HZ        2000 /* Hz, WEB tek ötüş */
#define PD_FB_ICE_HZ_1      1200 /* Hz, ICE yükselen 1. ton */
#define PD_FB_ICE_HZ_2      2400 /* Hz, ICE yükselen 2. ton */
#define PD_FB_FIRE_HZ_1     1500 /* Hz, FIRE düşen 1. basamak */
#define PD_FB_FIRE_HZ_2     1200 /* Hz, FIRE düşen 2. basamak */
#define PD_FB_FIRE_HZ_3     1000 /* Hz, FIRE düşen 3. basamak */
#define PD_FB_FIRE_HZ_4     500  /* Hz, FIRE düşen 4. basamak */
#define PD_FB_SENS_HZ       1000 /* Hz, hassasiyet bip tonu */
#define PD_FB_CAL_START_HZ  500  /* Hz, kalibrasyon başlangıç tonu */
#define PD_FB_CAL_OK_HZ_1   1000 /* Hz, kalibrasyon başarılı 1. ton */
#define PD_FB_CAL_OK_HZ_2   2000 /* Hz, kalibrasyon başarılı 2. ton */
#define PD_FB_CAL_FAIL_HZ   500  /* Hz, kalibrasyon başarısız tonu */
#define PD_FB_BOOT_HZ       1500 /* Hz, açılış bip tonu */
#define PD_FB_FAULT_HZ      500  /* Hz, hata uyarı tonu */

/* Süreler (ms ve tick; hepsi PD_TICK_MS = 5 ms'nin katı) */
#define PD_FB_WEB_TONE_MS         80                                         /* ms, WEB ötüş süresi */
#define PD_FB_WEB_TONE_TICKS      PD_MS_TO_TICKS(PD_FB_WEB_TONE_MS)          /* tick, 16 */
#define PD_FB_ICE_STEP_MS         100                                        /* ms, ICE her ton basamağı */
#define PD_FB_ICE_STEP_TICKS      PD_MS_TO_TICKS(PD_FB_ICE_STEP_MS)          /* tick, 20 */
#define PD_FB_FIRE_STEP_MS        75                                         /* ms, FIRE her ton basamağı (4 x 75 = 300 ms) */
#define PD_FB_FIRE_STEP_TICKS     PD_MS_TO_TICKS(PD_FB_FIRE_STEP_MS)         /* tick, 15 */
#define PD_FB_SENS_BEEP_MS        60                                         /* ms, hassasiyet bip ve ara süresi */
#define PD_FB_SENS_BEEP_TICKS     PD_MS_TO_TICKS(PD_FB_SENS_BEEP_MS)         /* tick, 12 */
#define PD_FB_CAL_START_MS        200                                        /* ms, kalibrasyon başlangıç bip ve LED süresi */
#define PD_FB_CAL_START_TICKS     PD_MS_TO_TICKS(PD_FB_CAL_START_MS)         /* tick, 40 */
#define PD_FB_CAL_OK_STEP_MS      80                                         /* ms, kalibrasyon başarılı her ton basamağı */
#define PD_FB_CAL_OK_STEP_TICKS   PD_MS_TO_TICKS(PD_FB_CAL_OK_STEP_MS)       /* tick, 16 */
#define PD_FB_CAL_FAIL_STEP_MS    100                                        /* ms, kalibrasyon başarısız bip ve ara süresi */
#define PD_FB_CAL_FAIL_STEP_TICKS PD_MS_TO_TICKS(PD_FB_CAL_FAIL_STEP_MS)     /* tick, 20 */
#define PD_FB_BOOT_STEP_MS        50                                         /* ms, açılış LED testi basamağı (3 x 50 = 150 ms) ve bip süresi */
#define PD_FB_BOOT_STEP_TICKS     PD_MS_TO_TICKS(PD_FB_BOOT_STEP_MS)         /* tick, 10 */
#define PD_FB_FAULT_LED_MS        500                                        /* ms, hata uyarı sarı LED toplam süresi */
#define PD_FB_FAULT_LED_TICKS     PD_MS_TO_TICKS(PD_FB_FAULT_LED_MS)         /* tick, 100 */
#define PD_FB_FAULT_STEP_MS       80                                         /* ms, hata uyarı bip ve ara süresi */
#define PD_FB_FAULT_STEP_TICKS    PD_MS_TO_TICKS(PD_FB_FAULT_STEP_MS)        /* tick, 16 */

/* ---------------- Derleme zamanı kontrolleri ---------------- */
#if (PD_WINDOW_MS % PD_TICK_MS) || (PD_COOLDOWN_MS % PD_TICK_MS) || \
    (PD_ABILITY_LED_MS % PD_TICK_MS) || (PD_LONG_PRESS_MS % PD_TICK_MS) || \
    (PD_AIM_PERIOD_MS % PD_TICK_MS) || (PD_AIM_CALM_MS % PD_TICK_MS) || \
    (PD_AIM_LOOKBACK_MS % PD_TICK_MS) || (PD_CALIB_SETTLE_MS % PD_TICK_MS) || \
    (PD_FB_WEB_TONE_MS % PD_TICK_MS) || (PD_FB_ICE_STEP_MS % PD_TICK_MS) || \
    (PD_FB_FIRE_STEP_MS % PD_TICK_MS) || (PD_FB_SENS_BEEP_MS % PD_TICK_MS) || \
    (PD_FB_CAL_START_MS % PD_TICK_MS) || (PD_FB_CAL_OK_STEP_MS % PD_TICK_MS) || \
    (PD_FB_CAL_FAIL_STEP_MS % PD_TICK_MS) || (PD_FB_BOOT_STEP_MS % PD_TICK_MS) || \
    (PD_FB_FAULT_LED_MS % PD_TICK_MS) || (PD_FB_FAULT_STEP_MS % PD_TICK_MS)
#error "app_config.h: tüm süreler 5 ms'nin katı olmalı"
#endif

#if (PD_AIM_YAW_SIGN != 1 && PD_AIM_YAW_SIGN != -1) || (PD_AIM_PITCH_SIGN != 1 && PD_AIM_PITCH_SIGN != -1)
#error "app_config.h: PD_AIM_YAW_SIGN / PD_AIM_PITCH_SIGN yalnızca +1 ya da -1 olabilir"
#endif

#if PD_AIM_LOOKBACK_TICKS < 1 || PD_AIM_LOOKBACK_TICKS > 200
#error "app_config.h: PD_AIM_LOOKBACK_TICKS 1..200 olmalı (aim_tracker halka tamponu)"
#endif

/* TIMG_Tx_DIVIDER 16 bit, 2..65536 (TRM); alarm tam sayıya bölünmeli, yoksa 200 Hz kayar */
#if PD_TIMEBASE_DIVIDER < 2 || PD_TIMEBASE_DIVIDER > 65536 || \
    ((PD_APB_CLK_MHZ * PD_TICK_MS * 1000) % PD_TIMEBASE_DIVIDER) != 0
#error "app_config.h: PD_TIMEBASE_DIVIDER 2..65536 olmalı ve alarm sayımını tam bölmeli"
#endif

#if PD_BUTTON_EDGE_BUF_LEN < 2 || (PD_BUTTON_EDGE_BUF_LEN & (PD_BUTTON_EDGE_BUF_LEN - 1)) != 0
#error "app_config.h: PD_BUTTON_EDGE_BUF_LEN 2'nin kuvveti olmalı (button.c halka tamponu)"
#endif

#if PD_FRAME_LEN != 16
#error "app_config.h: log çerçevesi 16 byte olmalı (docs/protocol.md)"
#endif

/* ---------------- Uygulama görevi ve STAT (4.1b) ---------------- */
#define PD_STAT_PERIOD_MS 1000                                   /* ms, STAT satırı gönderim aralığı (1 Hz) */
#define PD_STAT_PERIOD_TICKS PD_MS_TO_TICKS(PD_STAT_PERIOD_MS)   /* tick, 200 */
#define PD_I2C_RECOVER_MIN_MS 1000                               /* ms, FAULT'ta iki veri yolu kurtarması arası en az */
#define PD_I2C_RECOVER_MIN_TICKS PD_MS_TO_TICKS(PD_I2C_RECOVER_MIN_MS) /* tick, 200 */
#define PD_SAMPLING_TASK_STACK 4096                              /* byte, sampling_task yığın boyutu */
#define PD_SAMPLING_TASK_CORE 1                                  /* çekirdek, APP CPU (öneri Bölüm 8/10) */
#define PD_SAMPLING_TASK_PRIO_OFFSET 5                           /* configMAX_PRIORITIES - 5 = 20 (esp_timer=22 ve IPC altında en yüksek uygulama önceliği) */
#define PD_BOOT_IMU_ID_NONE (-1)                                 /* line_boot: < 0 ise "NONE" yazar */

/* ---------------- NVS ayar saklama (svc_settings) ---------------- */
#define PD_NVS_NAMESPACE "pd"           /* NVS ad alanı */
#define PD_NVS_KEY_SETTINGS "settings"  /* tek blob anahtarı (PD_SETTINGS_BLOB_LEN byte) */
#define PD_SETTINGS_TASK_STACK 3072     /* byte, NVS yazma görevi yığın boyutu */
#define PD_SETTINGS_TASK_PRIO 2         /* düşük öncelik (sampling_task çekirdek 1'de 20) */
#define PD_SETTINGS_TASK_CORE 0         /* çekirdek 0 (PRO CPU), örnekleme yolundan yalıtılmış */

/* ---------------- Hata izleme (fault_monitor, 2.6) ---------------- */
#define PD_FAULT_RETRY_MS 250                                    /* ms, FAULT'ta iki kurtarma + sensör yeniden kurulumu denemesi arası */
#define PD_FAULT_RETRY_TICKS PD_MS_TO_TICKS(PD_FAULT_RETRY_MS)   /* tick, 50 (öneri: takınca 1 s içinde toparlanma) */
#define PD_FAULT_RESET_MS 5000                                   /* ms, RUN'dan girilen FAULT bu kadar sürerse watchdog reset'i */
#define PD_FAULT_RESET_TICKS PD_MS_TO_TICKS(PD_FAULT_RESET_MS)   /* tick, 1000 */
#define PD_FAULT_REPORT_MIN_MS 1000                              /* ms, aynı uyarının (ERR,OVERRUN) iki gönderimi arası en az */
#define PD_FAULT_REPORT_MIN_TICKS PD_MS_TO_TICKS(PD_FAULT_REPORT_MIN_MS) /* tick, 200 */

#if (PD_FAULT_RETRY_MS % PD_TICK_MS) || (PD_FAULT_RESET_MS % PD_TICK_MS) || (PD_FAULT_REPORT_MIN_MS % PD_TICK_MS)
#error "app_config.h: PD_FAULT_* süreleri 5 ms'nin katı olmalı"
#endif

#if (PD_STAT_PERIOD_MS % PD_TICK_MS) || (PD_I2C_RECOVER_MIN_MS % PD_TICK_MS)
#error "app_config.h: PD_STAT_PERIOD_MS ve PD_I2C_RECOVER_MIN_MS 5 ms'nin katı olmalı"
#endif

#endif /* APP_CONFIG_H */

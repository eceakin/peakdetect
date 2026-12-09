# Görev: bringup/tick_reg (yol haritası 5.6) – register seviyesinde timebase sürücüsü

**Durum:** BİTTİ · **Seviye:** HIZLI · **Dal:** `bringup/tick_reg` · **Açılış:** 2026-12-09 · **Uygulayıcı:** firmware-dev

## 1. İstek

drivers/ içinde timebase sürücüsünü register seviyesinde yaz (ESP-IDF gptimer API'si yok). Öneri Bölüm 14'teki
gibi: Timer Group 0, Timer 0; TIMG0_T0CONFIG_REG ile DIVIDER = 80 (APB 80 MHz → 1 MHz sayım), INCREASE = 1,
AUTORELOAD = 1, ALARM_EN = 1, EN = 1; alarm = 5000 (5 ms, 200 Hz; değer app_config.h'teki PD_TICK_MS'ten
hesaplansın); TIMG0_INT_ENA_TIMERS_REG'de T0 kesmesi açık. Kesme kaynağını bağlamak için esp_intr_alloc
kullanılabilir, ama zamanlayıcının bütün ayarları register'a doğrudan yazılsın. TIMG0 çevre birimi saatinin açık
olup olmadığını kontrol et; ESP-IDF'in TG0'da kullandığı başka bir şey (TWDT/MWDT, esp_timer) varsa
çakışmadığını planda yaz.

ISR (IRAM'de): INT_CLR, ALARM_EN'i yeniden set et, GPIO23'ü (PD_PIN_DEBUG_TICK) W1TS/W1TC ile değiştir,
vTaskNotifyGiveFromISR, gerekirse portYIELD_FROM_ISR. Başka iş yok.

Sürücü ileride sampling_task'ın 200 Hz kalbi olacak; bring-up'a özel yazma. Timer 1 (1 ms sistem tick'i) bu
işte yok; arayüz ona engel olmasın.

bringup/tick_reg ("# " önekli): açılışta T0CONFIG, ALARMLO/HI, INT_ENA dökümü + "# REG CHECK=OK/FAIL";
görev ulTaskNotifyTake ile bekler, dönen değer > 1 ise "kaçan" sayacına ekler; her bildirimde esp_timer_get_time();
her saniye: bildirim sayısı, en kısa/en uzun aralık (µs), kaçan; 10 s'de bir özet: toplam bildirim, esp_timer ile
ölçülen süre, kaçan, "# TICK CHECK=OK" (2000 ± 1 ve 0 kaçan). CONFIG_FREERTOS_HZ=1000.

Bitti: 10 s'de tam 2000 bildirim, 0 kaçan, en uzun aralık 5 ms'ye yakın. Karta yükleme ve monitör kullanıcıda;
çıktı gelince docs/test_records/'a kaydedilecek, bringup/README.md'deki 5.6 satırı güncellenecek.

## 3. Plan

1. `drivers/include/timebase.h` + `drivers/timebase.c`: `timebase_init(TaskHandle_t notify_task)`,
   `timebase_start()`, `timebase_stop()`, `timebase_reg_check(...)` (beklenen bitlerle karşılaştırma).
   Arayüz Timer 0'a özel adlandırılır; Timer 1 ileride ayrı fonksiyonlarla eklenebilir.
2. Kurulum tamamen register'la (`soc/timer_group_reg.h`, `DPORT_PERIP_CLK_EN_REG`): saat biti kapalıysa
   açılır (yalnızca set edilir, hiçbir zaman temizlenmez), önce EN=0, LOAD=0, ALARM = APB_MHZ × PD_TICK_MS × 1000
   / DIVIDER, INT_ENA yalnızca T0 biti (RMW, kritik bölgede), sonra EN=1. Kaynak bağlama `esp_intr_alloc(ETS_TG0_T0_LEVEL_INTR_SOURCE, ESP_INTR_FLAG_IRAM, ...)`.
3. TG0 çakışma analizi: ESP32'de esp_timer TG0'ın LAC zamanlayıcısını, TWDT TG0 MWDT'yi kullanır; ikisi de
   T0 register'larına dokunmaz. Ortak olan INT_ENA/INT_CLR/INT_ST: INT_CLR yalnızca T0 bitine 1 yazar (W1C),
   INT_ENA RMW kritik bölgede. Uygulayıcı bunu ESP-IDF kaynağında doğrulayıp bölüm 4'e yazar.
4. `app_config.h`'e ekleme (var olanı değiştirmeden): `PD_APB_CLK_MHZ 80`, `PD_TIMEBASE_DIVIDER 80`,
   `PD_TIMEBASE_ALARM_US` (PD_TICK_MS'ten), bring-up kabul sınırları gerekirse bring-up'ın kendi başlığında.
5. `bringup/tick_reg/` (imu_raw yapısı örnek): sdkconfig.defaults'ta FREERTOS_HZ=1000, log NONE.
   Kabul sınırı önerisi: en kısa aralık ≥ 4800 µs, en uzun ≤ 5200 µs (±200 µs; görev uyanma jitter'ı).
6. Doğrulama: bring-up derlemesi + `drivers/` değiştiği için ana firmware derlemesi ve host testleri.

Onay: HIZLI seviye, plan onayı beklenmedi (yalnızca app_config.h'e ekleme var; var olan satır değişmiyor).

## 4. Uygulama (uygulayıcı)

**Uygulayıcı:** firmware-dev · 2026-12-09

### Değişen / yeni dosyalar

| Dosya | Ne |
|---|---|
| `firmware/components/drivers/include/timebase.h` (yeni) | `timebase_init(TaskHandle_t)`, `timebase_start()`, `timebase_stop()`, `timebase_read_regs(timebase_regs_t *)`, `timebase_reg_check(const timebase_regs_t *)` |
| `firmware/components/drivers/timebase.c` (yeni) | TG0 T0 register seviyesinde; IRAM ISR; GPIO23 register seviyesinde çıkış |
| `firmware/components/drivers/CMakeLists.txt` | `timebase.c` eklendi (yeni REQUIRES yok: `soc` zaten PRIV, `esp_hw_support`/`freertos` ortak) |
| `firmware/components/core/include/app_config.h` | Yalnızca ekleme: `PD_APB_CLK_MHZ 80`, `PD_TIMEBASE_DIVIDER 80`, `PD_TIMEBASE_ALARM_US` (= 80 × PD_TICK_MS × 1000 / 80 = 5000) ve `#error` kontrolü (DIVIDER 2..65536, alarm tam bölünür). Var olan satır değişmedi |
| `bringup/tick_reg/` (yeni) | `CMakeLists.txt`, `sdkconfig.defaults` (4MB, log NONE ×2, `CONFIG_FREERTOS_HZ=1000`), `main/CMakeLists.txt` (`REQUIRES drivers core esp_timer`), `main/main.c` |
| `bringup/README.md` | 5.6 satırı "Kod hazır, kart testi bekliyor"; "5.6 istisnası" maddesi (`# TB/# REG/# TICK`); "5.6 kartta deneme" bölümü |

### Sürücü (timebase)

- `timebase_init`: (1) `DPORT_PERIP_CLK_EN_REG` bit 13 okunur, kapalıysa yalnızca set edilir (temizleme
  ve TG0 reset yok); (2) GPIO23 led.c ile aynı adımlarla çıkış (W1TC, FUNC23_OUT_SEL = 256, PAD_DRIVER = 0,
  IO_MUX PU/PD/IE = 0 + MCU_SEL = GPIO, ENABLE_W1TS); (3) kritik bölgede T0CONFIG = 0, sonra
  `INCREASE | AUTORELOAD | LEVEL_INT_EN | ALARM_EN | DIVIDER=80` (EN = 0), LOADLO/HI = 0 + LOAD, ALARMLO =
  5000, ALARMHI = 0, INT_CLR = T0 biti; (4) `esp_intr_alloc(ETS_TG0_T0_LEVEL_INTR_SOURCE,
  ESP_INTR_FLAG_IRAM, ...)`; (5) kritik bölgede `INT_ENA |= T0_INT_ENA`. Zamanlayıcı durmuş kalır.
- `timebase_start`: EN = 0, sayaç 0'a yüklenir, INT_CLR, sonra `ALARM_EN | EN` set. `timebase_stop`: EN = 0.
- ISR (`IRAM_ATTR`, map'te `.iram1` 0x40082740): `INT_CLR = T0` → kritik bölgede `ALARM_EN` set →
  GPIO23 `W1TS`/`W1TC` (son seviye statik bayrakta) → `vTaskNotifyGiveFromISR` → `portYIELD_FROM_ISR`.
- Kesme, `timebase_init`'i çağıran görevin çekirdeğine bağlanır (bring-up'ta çekirdek 1).
- `timebase_reg_check`: T0CONFIG'te EN/INCREASE/AUTORELOAD/LEVEL_INT_EN/ALARM_EN = 1, EDGE_INT_EN = 0,
  DIVIDER = 80; ALARM = 5000/0; INT_ENA bit 0 = 1; TG0 saati açık.

### TG0 saati ve çakışma analizi (ESP-IDF v5.5.6 kaynağı, `C:\esp\v5.5.6\esp-idf`)

- **esp_timer:** ESP32'de `CONFIG_ESP_TIMER_IMPL_TG0_LAC` zorunlu (`esp_timer/Kconfig`: `default y`,
  `depends on IDF_TARGET_ESP32`; firmware `sdkconfig`'te de `=y`). `esp_timer_impl_lac.c`
  (`LACT_MODULE = 0`, `esp_private/systimer.h`) yalnızca `TIMG_LACT*_REG(0)` ve INT_ENA/INT_CLR'nin LACT
  bitini (bit 3) kullanır; kaynak `ETS_TG0_LACT_LEVEL_INTR_SOURCE`. `esp_timer_impl_early_init()`
  (app_main'den önce) `PERIPH_RCC_ACQUIRE_ATOMIC(PERIPH_TIMG0_MODULE, ref_count)` içinde
  `ref_count == 0` ise TG0 saatini açar ve `timer_ll_reset_register(0)` ile TG0'ı reset'ler; referansı
  hiç bırakmaz. Sonuç: app_main'de TG0 saati **zaten açık** (bring-up `WAS_ON=1` göstermeli) ve sonraki
  hiçbir `ACQUIRE` TG0'ı yeniden reset'lemez. INT_ENA'yı `REG_SET_BIT` ile açılışta bir kez açar; INT_CLR'ye
  yalnızca kendi bitini yazar (`REG_WRITE(INT_CLR_REG, TIMG_LACT_INT_CLR)`).
- **TWDT** (`esp_system/task_wdt/task_wdt_impl_timergroup.c`): `TWDT_TIMER_GROUP 0`, TG0 MWDT
  (`TIMG_WDT*_REG`), kaynak `SYS_TG0_WDT_INTR_SOURCE`. Saat için aynı RCC referans sayacını kullanır;
  esp_timer referansı tuttuğu için init'te reset atmaz, `timer_free`'de saati kapatmaz. INT_ENA/INT_CLR'de
  yalnızca WDT biti (bit 2; `mwdt_ll.h` bit alanı yazmaları).
- **IWDT** (`esp_system/int_wdt.c`): `SOC_TIMER_GROUPS > 1` → TG1 MWDT; TG0'a dokunmaz.
- **FreeRTOS tick:** Xtensa CCOMPARE; TG0 kullanmaz. **gptimer:** bu projede kullanılmıyor; TG0 T0 kaynağı
  boşta (esp_intr_alloc ESP_OK dönmeli; dönmezse `# TB INIT <hata>` görülür).
- **Sonuç:** T0 register'larına (`TIMG_T0*`) başka kullanıcı yok. Ortak register'lar: INT_CLR
  (W1C; sürücü yalnızca T0 bitine 1 yazar, diğer bitleri etkilemez) ve INT_ENA (T0 biti kritik bölgede
  RMW). Not: ESP-IDF'in kendisi de INT_ENA için ortak kilit kullanmaz (`esp_timer_impl_lac.c`
  yorumu: "In theory, this needs a shared spinlock with the timer group driver"); esp_timer ve TWDT
  INT_ENA'ya yalnızca açılışta yazar, `timebase_init` ise app_main'den sonra çağrılır, yarış penceresi yok.
- Saat bitini doğrudan register'la set etmek RCC referans sayacını artırmaz; bu yalnızca saat kapalıyken
  önemli olurdu (ESP32'de esp_timer yüzünden hiç olmaz). Bu yüzden saat biti hiç temizlenmez ve
  sürücü reset atmaz (reset LAC'ı ve MWDT'yi sıfırlardı).

### Bring-up (`bringup/tick_reg/main/main.c`)

- app_main: `uart_link_init`, `BOOT` satırı (imu_id yer tutucu 0), ölçüm görevini
  `xTaskCreatePinnedToCore(..., öncelik 20, çekirdek 1)` ile kurar ve döner.
- Görev: `timebase_init(xTaskGetCurrentTaskHandle())` → `# TB INIT`, `# TB CFG ...`; `timebase_start()`
  hemen ardından register okuma (ilk alarmdan önce) → `# REG ...` (TG0_CLK/WAS_ON, T0CONFIG + alanlar,
  T0ALARMLO/HI, INT_ENA) + `# REG CHECK=OK/FAIL`. Döküm sırasında biriken bildirimler atılır, ölçüm ilk
  yeni tikten başlar.
- Döngü: `ulTaskNotifyTake(pdTRUE, PD_LOOP_TIMEOUT_MS)`; 0 → `TO`++; > 1 → fazlası `MISS`'e; her
  uyanışta `esp_timer_get_time()`, aralık min/max (µs). ~1 s'de `# TICK <s> N= MIN= MAX= MISS=`,
  ~10 s'de `# TICK SUM N= T_US= MISS= TO=` ve `# TICK CHECK=OK/FAIL MIN= MAX=`.
- CHECK=OK: N = 2000 ± 1, MISS = 0, TO = 0, MIN ≥ 4800 µs, MAX ≤ 5200 µs (bring-up'a özel sabitler
  main.c başında, plan madde 5). Pencereler bir bildirimde başlar/kapanır → N 2000 ya da 2001 olur.
- Ölçüm döngüsünde `vTaskDelay` yok (yalnızca init hatası durumunda hata satırı tekrarında var).

### Kararlar (öneride net olmayan; ekip onayı için bölüm 8'e de yazıldı)

- K1: ISR'de `ALARM_EN` set etme (T0CONFIG RMW) bir spinlock içinde (`portENTER_CRITICAL_ISR`); aynı kilit
  start/stop'taki T0CONFIG ve init'teki INT_ENA RMW'sini korur. İstekteki "başka iş yok" listesine bu kilit
  eklenmiş oldu.
- K2: Seviye kesmesi (`LEVEL_INT_EN = 1`, `ETS_TG0_T0_LEVEL_INTR_SOURCE`), EDGE_INT_EN = 0 (ESP-IDF
  `timer_ll_enable_alarm` de ESP32'de alarm ile level_int_en'i birlikte açar).
- K3: GPIO23 çıkış kurulumu `timebase.c` içinde (led.c'deki adımların kopyası, ~6 satır); `led.c`'ye
  ortak yardımcı eklenmedi, bitmiş sürücüye dokunulmadı.
- K4: Bring-up ölçüm görevi çekirdek 1, öncelik 20 (öneri Bölüm 17: sampling task core 1, yüksek öncelik);
  ürün firmware'indeki gerçek öncelik/çekirdek sabitleri `sampling_task` işinde `app_config.h`'e girecek.

### Doğrulama

| Komut | Sonuç |
|---|---|
| `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\tick_reg build` | `Project build complete`; uyarı yok; `tick_reg.bin` 0x271a0 B (%85 boş) |
| Aynı derlemenin `compile_commands.json` komutuyla `timebase.c` ve `tick_reg/main/main.c` yeniden derleme, `-Werror -Wsign-compare` (IDF'in `-Wno-sign-compare`'i kaldırılarak; `-Wall -Wextra` zaten açık) | ikisi de çıkış kodu 0, uyarı yok |
| `tick_reg.map` | `timebase_isr` `.iram1` (0x40082740) içinde; `s_lock`/`s_intr` DRAM'de |
| `bringup/tick_reg/sdkconfig` (üretilen) | `CONFIG_FREERTOS_HZ=1000`, `CONFIG_LOG_DEFAULT_LEVEL_NONE=y`, `CONFIG_BOOTLOADER_LOG_LEVEL_NONE=y` |
| `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 build` (ana firmware) | `Project build complete`; uyarı yok |
| `cmake --build build_host` + `ctest --test-dir build_host --output-on-failure` | 12/12 geçti |
| `python -m unittest discover tools/tests` | 51 test, OK |

### Açık sorular / kart gerektiren adımlar

Karta yükleme ve monitör ekipte (yapılmadı).

1. Derleme: `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\tick_reg build`
   → `Project build complete`.
2. Yükleme: `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\tick_reg -p COM9 flash`.
3. Monitör: `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\tick_reg -p COM9 monitor`.
   Beklenen: `BOOT,0.1.0,POWERON,0x00`, `# TB INIT ESP_OK`, `# TB CFG DIV=80 ALARM_CNT=5000 PERIOD_US=5000 HZ=200 CORE=1 TICK_HZ=1000`,
   `# REG TG0_CLK=1 WAS_ON=1 ...`, `# REG T0CONFIG=0xE00A0C00 DIV=80`, `# REG EN=1 INC=1 AR=1 LVL=1 ALARM_EN=1`,
   `# REG T0ALARMLO=0x00001388 (5000) T0ALARMHI=0x00000000`, `# REG INT_ENA=0x0000000? T0=1` (bit 3 LACT da 1 olabilir),
   `# REG CHECK=OK`.
4. Her ~1 s `# TICK <s> N=200 (ya da 201) ... MISS=0`. Her ~10 s `# TICK SUM N=2000 (±1) T_US≈10000000 MISS=0 TO=0`
   ve `# TICK CHECK=OK MIN=… MAX=…` (MIN ≥ 4800, MAX ≤ 5200, 5000'e yakın). **Bitti:** en az 3 ardışık özet OK.
5. (Varsa) mantık analizörü/osiloskop GPIO23'te: 100 Hz kare dalga, her kenar arası 5 ms ± %1 (öneri Bölüm 16).
   esp_timer da aynı APB kristalinden saydığı için seri ölçüm mutlak frekansı kanıtlamaz; mutlak kanıt bu adımdır.
6. Çıktı `docs/test_records/2026-12-09_tick_reg.txt`'ye kaydedilir; `bringup/README.md` 5.6 satırı "Bitti" yapılır.
7. `WAS_ON=0` görülürse (beklenmiyor) bildirin: esp_timer TG0 saatini açmamış demektir, analiz yeniden gözden geçirilir.

## 5. İnceleme – Claude (reviewer)

### Tur 1
Test: `cmake --build build_host` + `ctest --test-dir build_host --output-on-failure` → 12/12 geçti;
`python -m unittest discover tools/tests` → 51 test, OK; `tools\idf.ps1 -C bringup\tick_reg build` →
`Project build complete`, uyarı/hata satırı yok.

Doğrulananlar (bulgu değil): `timer_group_reg.h` ile T0CONFIG alanları (EN 31, INCREASE 30, AUTORELOAD 29,
DIVIDER 28:13, EDGE 12, LEVEL 11, ALARM_EN 10) ve beklenen değer `0xE00A0C00` doğru; INT_ENA/INT_CLR T0 = bit 0;
`DPORT_TIMERGROUP_CLK_EN = BIT(13)`. ISR sırası (INT_CLR → kilit içinde ALARM_EN) ESP-IDF `gptimer_default_isr`
ile aynı; o da ALARM_EN'i `group->spinlock` içinde yeniden kurar, yani K1 IDF uygulamasıyla tutarlı.
`esp_timer_impl_lac.c`'de `PERIPH_LACT = PERIPH_TIMG0_MODULE`, saat/reset yalnızca `ref_count == 0`'da ve
`esp_timer_impl_early_init`'te; INT_ENA'ya yalnızca `esp_timer_impl_init`'te (açılış) yazıyor; INT_CLR'ye
`REG_SET_BIT` (RMW) yalnızca early_init/deinit'te, çalışma sırasında `REG_WRITE` ile kendi biti → bölüm 4'teki
çakışma analizi doğru. ISR + `s_lock`/`s_notify_task`/`s_dbg_high` IRAM/DRAM'de, ISR'de bekleme yok; INT_ENA
`esp_intr_alloc`'tan sonra açılıyor. Ölçüm penceresi bir bildirimde açılıp ≥ 10 s sonraki ilk bildirimde
kapandığı için N ∈ {2000, 2001}; 1999 ancak bir aralık ≥ 5 ms gecikirse olur ve o durumda MAX zaten FAIL verir.
`# ...` satırlarının en uzunu 57 karakter (< `PD_LINE_MAX` 64); açılıştaki ~10 satır 1024 B TX tamponuna sığar.

- C1 | KÜÇÜK | firmware/components/core/include/app_config.h:39 | `PD_TIMEBASE_ALARM_US` aslında bir **sayım**
  (`APB_MHZ × TICK_MS × 1000 / DIVIDER`); µs'ye yalnızca `DIVIDER == PD_APB_CLK_MHZ` iken eşit. `#error` başka
  bölenlere (ör. 40) izin veriyor; o durumda değer 10000 sayım olur ama `main.c:58-60` onu µs olarak kullanıyor
  (`INTERVAL_MIN/MAX_OK_US`, `# TB CFG ALARM_US=`) ve kabul penceresi sessizce yanlışlaşır. | Adı
  `PD_TIMEBASE_ALARM_COUNT` (yorum: "sayım; DIVIDER = APB MHz iken 1 sayım = 1 µs") yap ve bring-up'ta µs
  hedefini `PD_TICK_MS * 1000`'den türet; ya da `#error`'a `PD_TIMEBASE_DIVIDER == PD_APB_CLK_MHZ` koşulunu ekle.
- C2 | KÜÇÜK | bringup/tick_reg/main/main.c:63-72 | T0CONFIG/INT_ENA/DPORT bit konumları (`31, 30, 29, 13, 0xFFFF,
  11, 10, 0, 13`) elle yazılmış; `soc/timer_group_reg.h`'teki `TIMG_T0_*_S`/`TIMG_T0_DIVIDER_V` ve
  `DPORT_TIMERGROUP_CLK_EN` ile aynı bilgi iki yerde. Bugün değerler doğru (yukarıda doğrulandı), ama döküm ile
  `timebase_reg_check` farklı kaynaklardan beslendiği için ileride ayrışabilir. Ayrıca `EDGE_INT_EN` dökümde yok
  (reg_check onu 0 bekliyor; FAIL olursa sebebi satırdan okunamaz). | `soc/timer_group_reg.h` + `soc/dport_reg.h`'i
  main.c'de içerip `_S` makrolarını kullan (bring-up `soc`'u REQUIRES'a ekler) ya da sürücüden alan çözümü
  döndür; dökümde `EDGE=` alanını da yaz.

## 8. Ekip onayı bekleyen kararlar

- (firmware-dev) K1: TG0 T0 ISR'inde `ALARM_EN` yeniden set etme kısa bir spinlock içinde (T0CONFIG RMW'si
  start/stop ile yarışmasın). İstekteki ISR iş listesine yalnızca bu kilit eklendi.
- (firmware-dev) K4: bring-up ölçüm görevi çekirdek 1, öncelik 20 (`configMAX_PRIORITIES - 5`); ürün
  `sampling_task` değerleri kendi işinde `app_config.h`'e girecek.

- (yönetici) Kabul sınırı önerisi: 10 s'de N = 2000 ± 1, MISS = 0, TO = 0, aralık 4800–5200 µs.
- (yönetici) İnceleme notları (KÜÇÜK):
  - C1: DÜZELTİLDİ (kullanıcı isteği, merge öncesi): sabitin adı `PD_TIMEBASE_ALARM_COUNT` (1 MHz sayımda,
    = PD_TICK_MS × 1000). Bring-up µs penceresi `ALARM_PERIOD_US = ALARM_COUNT × DIVIDER / APB_MHZ`'ten
    hesaplanıyor (bölen değişse de doğru); `# TB CFG` satırı artık `ALARM_CNT=` ve `PERIOD_US=` yazıyor.
  - C2: main.c dökümündeki bit konumları elle yazılmış; `_S` makrolarına geçilmeli ve `EDGE=` alanı yazdırılmalı.

## 9. Sonuç

- Son doğrulama (yönetici): `idf.ps1 -C bringup\tick_reg build` → Project build complete, uyarı yok;
  `idf.ps1 build` → Project build complete; `ctest --test-dir build_host` → 12/12 geçti.
  Python araçları değişmedi (reviewer ayrıca çalıştırdı: 51 OK).
- İnceleme: tur 1, 0 KRİTİK, 0 ÖNEMLİ, 2 KÜÇÜK (bölüm 8'e not).
- Kart testi (2026-12-09, COM9): REG CHECK=OK; 5 özet × N=2000, T_US=10000000, MISS=0, TO=0, MIN=MAX=5000 µs → GEÇTİ. Kayıt: `docs/test_records/2026-12-09_tick_reg.txt`.
- Özet: TG0 T0 tamamen register seviyesinde, kaynak `esp_intr_alloc` ile; ISR IRAM'de; TG0'daki esp_timer/TWDT
  ile yalnızca INT_ENA (kilitli RMW) ve INT_CLR (W1C) paylaşılıyor.

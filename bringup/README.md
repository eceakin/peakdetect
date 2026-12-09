# bringup/: sürücü deneme programları (yol haritası Adım 5)

Her sürücü, ürün firmware'ine girmeden önce burada tek başına çalışan küçük bir programla
kartta denenir. Bir sorun çıkarsa yalnızca o parçaya bakılır.

## Yapı

```
bringup/<ad>/
  CMakeLists.txt        ayrı ESP-IDF projesi; bileşenler firmware/components'ten gelir
  sdkconfig.defaults    bu bring-up'ın ayarları (commit'lenir)
  main/CMakeLists.txt   REQUIRES ile yalnızca gereken bileşenler
  main/main.c           tek kod dosyası
```

- Her bring-up **ayrı bir ESP-IDF projesidir**. Kök `CMakeLists.txt`:
  ```cmake
  cmake_minimum_required(VERSION 3.16)
  set(EXTRA_COMPONENT_DIRS "${CMAKE_CURRENT_LIST_DIR}/../../firmware/components")
  set(COMPONENTS main)
  include($ENV{IDF_PATH}/tools/cmake/project.cmake)
  project(<ad>)
  ```
  `set(COMPONENTS main)` sayesinde projenin kendi bileşenlerinden (`firmware/components`) yalnızca
  `main` ve onun `REQUIRES` ile istedikleri derlenir (ör. blink_idf'te `drivers` ve onun istediği `core`;
  `app`, `services` derlenmez). ESP-IDF'in ortak bileşenleri (freertos, esp_system, newlib, log, … ve
  `REQUIRES` ile istenen `esp_driver_gpio` gibi sürücüler) her zaman derlenir.
- Bring-up klasöründe **yalnızca `main.c`** vardır. Sürücü kodu `firmware/components/drivers/`
  içine yazılır; bring-up onu `REQUIRES drivers` ile kullanır. Böylece kartta denenen kod, ürün
  firmware'inin kullanacağı kodun aynısıdır.
  - İstisna: 5.1 (`blink_idf`) yalnızca yükleme zincirini kanıtlar; ESP-IDF'in hazır GPIO sürücüsünü
    doğrudan `main.c`'den çağırır (görev dosyası D2). 5.2'den itibaren sürücü kodu `drivers/`'tadır.
- `set(COMPONENTS main)` yüzünden bring-up'lar `firmware/main/Kconfig.projbuild`'deki `CONFIG_PD_*`
  seçeneklerini (ör. `CONFIG_PD_LOG_MODE_ENABLE`, `CONFIG_PD_WIFI_ENABLE`) görmez; bu Kconfig ortak bir
  bileşende değil, `firmware/main`'dedir. Bir sürücü ya da servis bu seçeneklere bağlanırsa (`#ifdef`),
  o bring-up'ta bu durum ayrıca ele alınmalıdır; yoksa seçenek orada sessizce kapalı derlenir.
- Pinler yalnızca `board_pins.h`'ten, ürün firmware'inde de kullanılacak sayılar `app_config.h`'ten
  gelir. Yalnızca o bring-up'a özel sabitler (ör. `BLINK_PERIOD_MS`) `main.c` başında adlandırılmış ve
  birimli olarak durur.
- Her bring-up'ın **commit'lenen bir `sdkconfig.defaults`'u** vardır; içinde en az
  `CONFIG_ESPTOOLPY_FLASHSIZE_4MB=y` bulunur (ESP32-WROOM-32, 4 MB flash). Derlemenin ürettiği
  `sdkconfig` ve `sdkconfig.old` commit'lenmez (`.gitignore`); bir ayar değişecekse `sdkconfig.defaults`
  değiştirilir.
- **`sdkconfig.defaults` değişirse** o bring-up'ın üretilmiş `bringup/<ad>/sdkconfig` dosyası silinir
  ve proje yeniden derlenir. ESP-IDF var olan `sdkconfig`'teki değerin üzerine `sdkconfig.defaults`'u
  yazmaz (`fullclean` da `sdkconfig`'i silmez); silinmezse yeni ayar sessizce etkisiz kalır.
- Derleme çıktısı `bringup/<ad>/build/` klasörüne gider (commit'lenmez).

## Port yalnızca protokol satırlarını taşır (5.3'ten itibaren)

`uart_link` kullanan her bring-up'ta (5.3 `uart_boot` ve sonrası) seri port yalnızca
`docs/protocol.md` satırlarını taşır. Bunun için:

- `sdkconfig.defaults`'ta şu iki satır bulunur:
  ```
  CONFIG_BOOTLOADER_LOG_LEVEL_NONE=y
  CONFIG_LOG_DEFAULT_LEVEL_NONE=y
  ```
  İlki 2. aşama bootloader'ın `I (29) boot: ...` satırlarını, ikincisi uygulamanın bütün
  `ESP_LOGx` / açılış log'larını derleme zamanında kapatır.
- Konsol varsayılan yerinde, UART0'da kalır (`CONFIG_ESP_CONSOLE_UART_DEFAULT`; görev D3).
  Sürücü, servis ve uygulama kodunda **`printf` kullanılmaz**; porta yalnızca `uart_link` yazar
  (her satır tek `uart_write_bytes` çağrısıyla, bölünmeden).
- Çöküşte panik çıktısı (`Guru Meditation ...`) porta düşebilir; ardından gelen
  `BOOT,...,PANIC` satırı sebebi taşır. Alıcı tanımadığı satırı atlar.
- ESP32'nin ROM açılış metni (`ets Jun  8 2016 ... rst:0x1 ...`) yazılımla kapatılamaz (D5);
  her reset'te birkaç satır gelir. `event_check` bu satırları bozuk saymaz, `atlanan satir`
  sayacına yazar (kalıplar `pdproto.ROM_BOOT_PREFIXES`). `uart_link` ilk satırdan önce tek `\n` gönderir, böylece
  `BOOT` satır başında başlar (D4).
- 5.1 `blink_idf` bu kuralın dışındadır (yalnızca yükleme zincirini kanıtlar, `printf` kullanır).
- **5.2 `led_reg` istisnası:** register dökümünü `#` ile başlayan, protokolde olmayan satırlarla
  yazar (`# REG ...`, `# LED ...`; kullanıcı kararı, görev `2026-12-08_bringup-led_reg` bölüm 3).
  Kalan kurallar geçerlidir: log seviyeleri NONE, `printf` yok, porta yalnızca `uart_link` yazar,
  biçimlendirme yalnızca `bringup/led_reg/main/main.c`'dedir. `docs/protocol.md` değişmez;
  `event_check` bu satırları bozuk sayar, bu yüzden 5.2 monitörle doğrulanır.
- **5.4 `i2c_scan` istisnası:** aynı kural, tarama sonucunu `# I2C ...` satırlarıyla yazar
  (kullanıcı kararı, görev `2026-12-08_bringup-i2c_scan`). Biçimlendirme yalnızca
  `bringup/i2c_scan/main/main.c`'dedir; `i2c_bus` sürücüsü yazdırma yapmaz. 5.4 de monitörle
  doğrulanır.
- **5.5 `imu_raw` istisnası:** aynı kural, `# IMU`, `# RAW`, `# SI`, `# D2` satırları
  (kullanıcı isteği, görev `2026-12-08_bringup-imu_raw`). Biçimlendirme yalnızca
  `bringup/imu_raw/main/main.c`'dedir; `mpu6500` sürücüsü yazdırma yapmaz. `BOOT` satırı
  protokoldeki gibidir (`imu_id` gerçek WHO_AM_I). 5.5 monitörle doğrulanır.
- **5.10 `stream` LOG modundadır, istisna değildir:** açılışta tek `BOOT` satırı, sonra yalnızca
  16 byte'lık ikili çerçeveler (`docs/protocol.md` Bölüm 2). Hiçbir `# ` satırı ya da başka metin
  yazılmaz; IMU init hatası da porta yazılmaz (çerçeveler flags bit 5 ile gider). Monitörle değil,
  `tools/record.py` + `tools/decode.py` ile doğrulanır.
- **5.6 `tick_reg` istisnası:** aynı kural, `# TB`, `# REG`, `# TICK` satırları (görev
  `2026-12-09_bringup-tick_reg`). Biçimlendirme yalnızca `bringup/tick_reg/main/main.c`'dedir;
  `timebase` sürücüsü yazdırma yapmaz. 5.6 monitörle (ve GPIO23'te mantık analizörüyle) doğrulanır.
- **5.7 `button_reg` istisnası:** aynı kural, `# BTN`, `# REG` satırları (görev
  `2026-12-09_bringup-button_reg`). Biçimlendirme ve gruplama yalnızca `bringup/button_reg/main/main.c`'dedir;
  `button` sürücüsü yazdırma yapmaz. 5.7 monitörle doğrulanır.
- **5.8 `tones` istisnası:** aynı kural, `# BUZZ`, `# REG`, `# PCNT`, `# TONE` satırları.
  Biçimlendirme yalnızca `bringup/tones/main/main.c`'dedir; `buzzer` sürücüsü yazdırma yapmaz.
  5.8 monitörle ve kulakla doğrulanır.
- **5.9 `wdt_test` istisnası:** aynı kural, `# WDT`, `# REG` satırları. Biçimlendirme yalnızca
  `bringup/wdt_test/main/main.c`'dedir; `wdt` sürücüsü yazdırma yapmaz. 5.9 monitörle doğrulanır.
- **6.1/6.2 `svc_demo` istisnası:** aynı kural, `# SVC`, `# BTN` satırları. Biçimlendirme yalnızca
  `bringup/svc_demo/main/main.c`'dedir; `svc_button`, `svc_feedback` ve `svc_report` yazdırma
  yapmaz (`BOOT` satırı `svc_report` ile protokol biçiminde gider). Monitör, göz ve kulakla
  doğrulanır.
- **6.3 `nvs_test` istisnası:** aynı kural, `# NVS ...` satırları. Biçimlendirme yalnızca
  `bringup/nvs_test/main/main.c`'dedir; `svc_settings` yazdırma yapmaz (`BOOT` satırı `svc_report`
  ile protokol biçiminde gider). Monitörle doğrulanır.

## Komutlar (normal PowerShell, depo kökünde)

`-C` ile proje klasörü verilir; `tools\idf.ps1` `-C` görünce depo kökünde çalışır, yani yol depo
köküne göredir. `-C` verilmezse eskisi gibi `firmware/` derlenir.

Derleme:

```
powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\blink_idf build
```

Karta yükleme (kartın portu **COM9**; başka bilgisayarda numara farklı olabilir, Aygıt
Yöneticisi → Bağlantı noktaları (COM ve LPT) altından kontrol edin):

```
powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\blink_idf -p COM9 flash
```

Seri monitör (etkileşimlidir; kullanıcı kendi terminalinde çalıştırır, ajanlar çalıştırmaz):

```
powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\blink_idf -p COM9 monitor
```

- Monitörden çıkmak için **Ctrl + ]**.
- Yükleme "Connecting..." aşamasında takılırsa kartın **BOOT** tuşunu basılı tutun, yükleme
  başlayınca bırakın.
- Durum (2026-12-08): derleme, yükleme ve monitör komutları kartta (COM9) denendi ve çalıştı
  (`docs/test_records/2026-12-08_blink_idf.txt`).

## Liste ve durum

| Sıra | Bring-up | Bitti kriteri (kısaca) | Durum |
|---|---|---|---|
| 5.1 | `blink_idf` | GPIO2 LED'i 1 s aralıkla yanıp sönüyor; monitörde satırlar | **Bitti** (2026-12-08): GPIO2'deki harici sarı LED ile; kanıt `docs/test_records/2026-12-08_blink_idf.txt` |
| 5.2 | `led_reg` | Dört LED sırayla; ENABLE register'ında 2, 25, 26, 27. bitler 1 | **Bitti** (2026-12-08): yeşil → mavi → kırmızı → sarı, `GPIO_ENABLE=0x0E000F84`, `CHECK=OK`, EN sonrası normal açılış; kanıt `docs/test_records/2026-12-08_led_reg.txt` |
| 5.3 | `uart_boot` | EN tuşunda yeni `BOOT,...` satırı, reset sebebi doğru | **Bitti** (2026-12-08): EN = POWERON, `r` = SW, ESP-IDF log satırı yok; kanıt `docs/test_records/2026-12-08_uart_boot.txt` |
| 5.4 | `i2c_scan` | 0x08–0x77 taramasında yalnızca 0x68 cevap veriyor | **Bitti** (2026-12-08): 17 turun hepsinde `FOUND 0x68`, `TOTAL=1 ERR=0`, `CHECK=OK`; kanıt `docs/test_records/2026-12-08_i2c_scan.txt` |
| 5.5 | `imu_raw` | WHO_AM_I kayıtlı; düzken az ≈ 4096, ters ≈ −4096 | **Bitti** (2026-12-08): WHO_AM_I = 0x68 (beklenen 0x70 değil; `PD_WHO_AM_I_EXPECTED` 0x68 yapıldı), düz az ort 4089, ters −4242; D2 pitch doğrudan, yaw çıkarımla doğrulandı (doğrudan kontrol M3'te); kanıt `docs/test_records/2026-12-08_imu_raw.txt` |
| 5.6 | `tick_reg` | 10 s'de tam 2000 bildirim; GPIO23'te 100 Hz kare dalga | Bitti (5 × 10 s, hepsi CHECK=OK; `docs/test_records/2026-12-09_tick_reg.txt`) |
| 5.7 | `button_reg` | Her basışta sayıcı 1'den fazla artıyor (debounce kanıtı) | **Bitti** (2026-12-09): RUE=1 RDE=0, REG CHECK=OK; zıplama 2 bırakmada (3 kenar/266 µs, 2 kenar/272 µs), en uzun 0.27 ms < 30 ms; kanıt `docs/test_records/2026-12-09_button_reg.txt` |
| 5.8 | `tones` | Her ton duyuluyor; GPIO18'de frekans hedefin ±%5 içinde | **Bitti** (2026-12-09): `REG CHECK=OK`, 6 ton duyuldu ve giderek tizleşti; PCNT ölçümü 500..2400 Hz hepsi sapma `+0.00%` (`PASS=6/6`); kanıt `docs/test_records/2026-12-09_tones.txt` |
| 5.9 | `wdt_test` | ~500 ms'de reset; yeni BOOT satırı watchdog'u gösteriyor | **Bitti** (2026-12-09): `REG CHECK=OK`, 50 besleme (5 s) sorunsuz, HANG'den ~500 ms sonra `TG0WDT_SYS_RESET` ve yeni `BOOT,...,TASK_WDT`; kanıt `docs/test_records/2026-12-09_wdt_test.txt` |
| 5.10 | `stream` | decode.py: ~24 000 çerçeve, 0 checksum hatası, kayıp < %0.1 | **Bitti** (2026-12-09): 23 938 çerçeve, 0 checksum, kayıp %0.067 (15'i EN reseti, gerçek 1), düz az ort 4093; kanıt `docs/test_records/2026-12-09_stream.txt` |
| 6.1/6.2 | `svc_demo` | 50 kısa basışta 50 SHORT, 10 uzun basışta 10 LONG; 11 desen sırayla doğru | **Bitti** (2026-12-09): `SHORT=50` (105 kenar, 5 zıplama elendi), `LONG=10`, `HELD_AT_BOOT` doğrulandı; 11 desen sırayla göz/kulak doğru; kanıt `docs/test_records/2026-12-09_svc_demo.txt` |
| 6.3 | `nvs_test` | Yaz-oku eşit; bozuk CRC/yanlış sürüm → varsayılan; sens=7 → MED + calib korunur; sonda temiz kayıt | **Bitti** (2026-12-10): 5/5 adım OK (`# NVS CHECK=OK`); ana firmware'de `CFG,HIGH` 10 güç kesmede korundu, kilitlenme yok; kanıt `docs/test_records/2026-12-10_settings_store.txt` |

Ayrıntılı kriterler: `docs/yol-haritasi.md` Adım 5.

### 5.2 `led_reg`: kartta deneme

Derleme ve yükleme:

```
powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\led_reg build
powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\led_reg -p COM9 flash
```

Monitör (kullanıcı kendi terminalinde; çıkış **Ctrl + ]**):

```
powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\led_reg -p COM9 monitor
```

Beklenen çıktı (ROM açılış metninden sonra; `x` ile gösterilen bitler LED dışı pinlerdir, ne olduğu
önemli değildir):

```
BOOT,0.1.0,POWERON,0x00
# REG GPIO_ENABLE=0x0E00000x b2=1 b25=1 b26=1 b27=1
# REG GPIO_OUT=0x...        (2, 25, 26, 27. bitler 0: dört LED sönük)
# REG IO_MUX_GPIO25=0x00002800 MCU_SEL=2
# REG GPIO_FUNC25_OUT_SEL_CFG=0x00000100 OUT_SEL=256
  ... (26, 27, 2 için aynı iki satır)
# REG CHECK=OK
# LED WEB (25) ON GPIO_OUT=0x02000000
# LED ICE (26) ON GPIO_OUT=0x04000000
# LED FIRE (27) ON GPIO_OUT=0x08000000
# LED ERR (2) ON GPIO_OUT=0x00000004
# LED WEB (25) ON ...       (döngü sürer)
```

- `IO_MUX` değeri `0x00002800` beklenir: MCU_SEL = 2 (`0x2000`) ve varsayılan sürüş gücü FUN_DRV = 2
  (`0x0800`); FUN_IE, FUN_PU, FUN_PD sürücü tarafından 0 yapılır. Değer farklı ama `MCU_SEL=2` ise
  sorun değildir; kontrol `# REG CHECK` satırındadır.
- `GPIO_OUT` değerlerinde LED dışı bitler 1 olabilir (ör. başka bir çıkış); önemli olan o adımdaki
  LED'in biti.
- Her LED 500 ms yanar, sonra sıradaki: yeşil (25) → mavi (26) → kırmızı (27) → sarı (2).

**Bitti kriteri:** dört LED gözle sırayla yanıyor; `# REG GPIO_ENABLE` satırında `b2=1 b25=1 b26=1
b27=1`; `# REG CHECK=OK`. Monitör çıktısı ve gözlem `docs/test_records/2026-12-08_led_reg.txt`'ye yazılır.

### 5.3 `uart_boot`: kartta deneme

Yükleme:

```
powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\uart_boot -p COM9 flash
```

Beklenen: açılışta (ROM metninden sonra) tek satır `BOOT,0.1.0,POWERON,0x00`
(`0x00`: IMU kimliği bu bring-up'ta sabit 0, görev D1; 5.5'te gerçek WHO_AM_I gelir).

- **EN tuşu:** yeni bir `BOOT,0.1.0,POWERON,0x00` satırı gelir (ESP32'de EN çipi baştan başlatır).
- **Yazılım reset'i:** monitörde `r` tuşuna basın (ya da porta `r` byte'ı gönderin); program
  `esp_restart()` çağırır ve `BOOT,0.1.0,SW,0x00` gelir.
- Porta `I (...)`, `W (...)`, `E (...)` biçiminde hiçbir ESP-IDF log satırı düşmemelidir.

Monitör yerine `event_check` ile doğrulama (monitör kapalıyken; port aynı anda tek programa açılır):

```
python tools/event_check.py --port COM9 --seconds 30 --expect BOOT=3
```

30 s içinde EN'e **tam 3 kez** basın (`event_check` DTR/RTS'yi düşük tutar, port açılışı kartı
reset'lemez). Ölçüt:

- Raporda `beklenen BOOT: 3, gelen: 3  [tamam]`.
- `bozuk satir : 0`: hiçbir `BOOT` satırı ve hiçbir `I (`/`W (`/`E (` satırı bozuk değil.
- `atlanan satir : 27`: ROM açılış satırları (`ets Jun  8 2016 ...`, `rst:...`, `configsip:...`
  vb.) bozuk sayılmaz, bu sayaca gider (3 reset × 9 satır; kalıplar `pdproto.ROM_BOOT_PREFIXES`).
- `SONUC : TAMAM`, çıkış kodu 0.

### 5.4 `i2c_scan`: kartta deneme

Derleme ve yükleme:

```
powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\i2c_scan build
powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\i2c_scan -p COM9 flash
```

Monitör (kullanıcı kendi terminalinde; çıkış **Ctrl + ]**):

```
powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\i2c_scan -p COM9 monitor
```

Beklenen çıktı (ROM açılış metninden sonra; tarama 5 s'de bir tekrarlanır, sayaç artar):

```
BOOT,0.1.0,POWERON,0x00
# I2C CFG SDA=21 SCL=22 HZ=400000 TIMEOUT_MS=20
# I2C INIT ESP_OK
# I2C SCAN 1 0x08-0x77
# I2C FOUND 0x68
# I2C TOTAL=1 ERR=0
# I2C CHECK=OK
# I2C SCAN 2 0x08-0x77
  ...
```

- `TIMEOUT_MS=20`: `PD_I2C_TIMEOUT_MS` (2 ms) FreeRTOS tick'ine (100 Hz, 10 ms) yukarı yuvarlanıp
  1 tick eklenmiş hâlidir (`i2c_bus.c` dosya başı). Yalnızca hata durumunda beklenir.
- Tarama `i2c_master_probe` ile 100 kHz'de yapılır (ESP-IDF böyle yapar); 400 kHz cihaz
  işlemlerinde (5.5) kullanılır.
- `# I2C FOUND` hiç yoksa (`TOTAL=0`): SDA/SCL kabloları, modülün 3.3 V/GND beslemesi, pull-up'lar.
  `# I2C ERR ... ESP_ERR_TIMEOUT` satırları: hat düşükte takılı ya da pull-up yok.
  `0x69` görünürse AD0 GND'ye değil 3.3 V'a bağlıdır.
- Kablo çıkarılıp takılarak bir sonraki taramada `CHECK=FAIL` → `CHECK=OK` geçişi görülebilir.

**Bitti kriteri:** her taramada yalnızca `# I2C FOUND 0x68`, `# I2C TOTAL=1 ERR=0`, `# I2C CHECK=OK`.
Monitör çıktısı `docs/test_records/2026-12-08_i2c_scan.txt`'ye yazılır.

### 5.5 `imu_raw`: kartta deneme

Sensör: MPU-6050 etiketli modül (WHO_AM_I 0x68).

`mpu6500` sürücüsü (`drivers/mpu6500.c`): öneri Bölüm 14 ayarları (yazılır, geri okunup doğrulanır),
0x3B'den 14 byte'lık tek burst. 5.5'ten itibaren bring-up'larda FreeRTOS tick **1000 Hz**'dir
(S1, `sdkconfig.defaults`). Satırlar `# IMU`/`# RAW`/`# SI`/`# D2` önekli, protokol dışıdır
(5.2/5.4 ile aynı istisna; biçimlendirme yalnızca `bringup/imu_raw/main/main.c`'de). Monitörle
doğrulanır.

Derleme ve yükleme:

```
powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\imu_raw build
powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\imu_raw -p COM9 flash
```

Monitör (kullanıcı kendi terminalinde; çıkış **Ctrl + ]**):

```
powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\imu_raw -p COM9 monitor
```

Beklenen çıktı (ROM açılış metninden sonra; kart masada düz, MPU yazılı yüzü yukarı):

```
BOOT,0.1.0,POWERON,0x70
# IMU CFG ADDR=0x68 HZ=400000 TIMEOUT_MS=3 TICK_HZ=1000
# IMU INIT ESP_OK
# IMU WHO_AM_I=0x70 EXPECTED=0x70
# RAW 1 a=-30,52,4110 g=12,-8,5
# SI a=-7,12,1003 w=1,-1,0 sat=0
# D2 yaw=0 pitch=1 ax=-7
# RAW 2 ...                 (10 Hz, her örnek üç satır)
```

- Alanlar: `# RAW` ham LSB (a: 4096 LSB = 1 g, g: 65.5 LSB = 1 °/s); `# SI` `imu_convert` çıktısı
  (a: mg, w: 0.1 °/s; kalibrasyon yok, bias 0); `# D2 yaw` = −w_z × `PD_AIM_YAW_SIGN`,
  `pitch` = −w_y × `PD_AIM_PITCH_SIGN` (0.1 °/s, `aim_tracker` ile aynı yön), `ax` = a_x (mg).
- Duran kartta jiroskop tam 0 olmaz (bias, birkaç yüz LSB'ye kadar normal; kalibrasyon sonra gelir).
- `WHO_AM_I` 0x70'ten farklıysa (ör. 0x71 MPU-9250, 0x68 MPU-6050) değeri kaydedin;
  `PD_WHO_AM_I_EXPECTED` değişikliği ekip onayıyla yapılır.
- `BOOT,...,NONE` ve `# IMU WHO_AM_I=NONE ...`: cihaz okunamadı (kablolar; 5.4'e dönün).
  `# IMU INIT` hatalıysa program 1 s'de bir yeniden dener. `ESP_ERR_INVALID_RESPONSE`: bir ayar
  register'ı geri okumada farklı çıktı. Okuma hatasında `# IMU READ ERR=<toplam> <ad>`.

Adımlar:

1. **Düz:** kart masada, MPU yüzü yukarı: `# RAW` a_z ≈ 4096 (`# SI` a_z ≈ 1000 mg), a_x, a_y ≈ 0.
2. **Ters:** kartı ters çevirin: a_z ≈ −4096 (≈ −1000 mg).
3. **Döndürme:** kartı elle çevirin: `g=` değerleri belirgin değişiyor, durunca ~0'a dönüyor.
4. **D2 (yön işaretleri):** sensör elin sırtında, **X ekseni parmaklara doğru, Z yukarı**
   (modül üzerindeki eksen işaretine bakın). Her hareketi birkaç kez, yavaş ve belirgin yapın:
   - **Sağa dönüş** (yukarıdan bakınca saat yönünde, bilek/kol dikey eksende): `# D2 yaw` **+**.
   - **Parmak uçlarını yukarı kaldırma** (bilekten yukarı bükme): `# D2 pitch` hareket sırasında
     **+**; el yukarı eğik dururken `ax` **+** (≈ +1000 mg'a doğru).
   - Ters yönler (sola dönüş, parmak uçları aşağı) işaretleri tersine çevirmeli.

**Bitti kriteri:** `WHO_AM_I` kaydedildi; düzken a_z ≈ 4096, ters ≈ −4096; elle çevirince jiroskop
değerleri değişiyor; D2'de sağa dönüş → yaw +, parmak uçları yukarı → pitch + ve ax +.
Bir işaret ters çıkarsa `PD_AIM_*_SIGN` değişikliği ekip onayıyla yapılır. Monitör çıktısı ve
gözlem `docs/test_records/2026-12-08_imu_raw.txt`'ye yazılır.

### 5.6 `tick_reg`: kartta deneme

`timebase` sürücüsü (`drivers/timebase.c`): TG0 Timer 0 register seviyesinde (gptimer API'si yok),
DIVIDER = 80 (1 MHz), alarm = 5000 sayım (5 ms), AUTORELOAD; kesme kaynağı `esp_intr_alloc` ile
bağlanır, ISR IRAM'de: INT_CLR, ALARM_EN yeniden set, GPIO23 değişimi, görev bildirimi. Ölçüm görevi
çekirdek 1'de, öncelik 20.

Derleme ve yükleme:

```
powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\tick_reg build
powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\tick_reg -p COM9 flash
```

Monitör (kullanıcı kendi terminalinde; çıkış **Ctrl + ]**):

```
powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\tick_reg -p COM9 monitor
```

Beklenen çıktı (ROM açılış metninden sonra; sayılar örnektir):

```
BOOT,0.1.0,POWERON,0x00
# TB INIT ESP_OK
# TB CFG DIV=80 ALARM_CNT=5000 PERIOD_US=5000 HZ=200 CORE=1 TICK_HZ=1000
# REG TG0_CLK=1 WAS_ON=1 PERIP_CLK_EN=0x........
# REG T0CONFIG=0xE00A0C00 DIV=80
# REG EN=1 INC=1 AR=1 LVL=1 ALARM_EN=1
# REG T0ALARMLO=0x00001388 (5000) T0ALARMHI=0x00000000
# REG INT_ENA=0x0000000. T0=1
# REG CHECK=OK
# TICK 1 N=200 MIN=4985 MAX=5015 MISS=0
  ...                       (her ~1 s bir satır; N 200 ya da 201)
# TICK 10 N=200 ...
# TICK SUM N=2000 T_US=10000005 MISS=0 TO=0
# TICK CHECK=OK MIN=4980 MAX=5020
```

- `T0CONFIG=0xE00A0C00`: EN, INCREASE, AUTORELOAD (bit 31..29), DIVIDER = 80 (`80 << 13`),
  LEVEL_INT_EN (bit 11), ALARM_EN (bit 10).
- `INT_ENA`: bit 0 (T0) 1 olmalı; bit 3 (LACT, esp_timer) de 1 görünür, bu normaldir.
- `WAS_ON=1`: TG0 saati esp_timer tarafından açılışta açılmıştır (beklenen). 0 ise sürücü açmıştır.
- Pencereler esp_timer ile ölçülür ve bir bildirimde kapanır; N = 2000 ya da 2001 olabilir
  (kabul 2000 ± 1). `T_US` ≈ 10 000 000.
- `MISS` > 0: görev bir tiki zamanında alamadı (ulTaskNotifyTake > 1 döndü). `TO` > 0: 20 ms
  (`PD_LOOP_TIMEOUT_MS`) içinde hiç tik gelmedi.
- Mantık analizörü / osiloskop varsa GPIO23: 100 Hz kare dalga (her kenar 5 ms).

**Bitti kriteri:** `# REG CHECK=OK`; her `# TICK SUM` satırında N = 2000 ± 1, MISS = 0, TO = 0 ve
`# TICK CHECK=OK` (en kısa aralık ≥ 4800 µs, en uzun ≤ 5200 µs); en az 3 özet (30 s) art arda OK.
Monitör çıktısı `docs/test_records/YYYY-MM-DD_tick_reg.txt`'ye yazılır.

### 5.7 `button_reg`: kartta deneme

`button` sürücüsü (`drivers/button.c`): GPIO4 register seviyesinde (`gpio_*`/`rtc_gpio_*` API'si yok).
GPIO4 bir RTC pini (TOUCH_PAD0) olduğu için dahili pull-up IO_MUX'tan değil `RTC_IO_TOUCH_PAD0_REG`'den
açılır: RUE = 1, RDE = 0 (RDE açılışta 1'dir, yani pin açılışta pull-down'dadır). Her iki kenarda kesme
(`GPIO_PIN4_REG.INT_TYPE = 3`), INT_ENA = APP CPU (görev çekirdek 1'de). ISR IRAM'de: kendi status
bitini temizler, kenar sayacını artırır, halka tampona (128 kayıt) `esp_timer_get_time()` ve seviyeyi
yazar. Debounce yapılmaz; amaç zıplamayı görmek ve süresini ölçmektir.

Derleme ve yükleme:

```
powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\button_reg build
powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\button_reg -p COM9 flash
```

Monitör (kullanıcı kendi terminalinde; çıkış **Ctrl + ]**):

```
powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\button_reg -p COM9 monitor
```

Beklenen çıktı (ROM açılış metninden sonra, buton bırakılmışken; sayılar örnektir):

```
BOOT,0.1.0,POWERON,0x00
# BTN INIT ESP_OK
# BTN CFG PIN=4 PRESSED=0 CORE=1 BUF=128 QUIET_MS=200 TICK_HZ=1000
# REG IO_MUX_GPIO4=0x00002A00 MCU_SEL=2 IE=1 PU=0 PD=0
# REG RTC_TOUCH_PAD0=0x4A000000 RUE=1 RDE=0 MUX=0 XPD=0
# REG GPIO_PIN4=0x00002180 INT_TYPE=3 INT_ENA=0x01 CORE=1
# REG GPIO_ENABLE=0x........ b4=0
# REG GPIO_IN=0x........ b4=1
# REG CHECK=OK
# BTN LEVEL=1 RELEASED
# BTN 1 P EDGES=5 SPAN_US=1840          (basış)
# BTN MAX_US=1840 LT30=1 DROP=0 TOTAL=5
# BTN 2 R EDGES=1 SPAN_US=0             (bırakma)
# BTN MAX_US=1840 LT30=1 DROP=0 TOTAL=6
  ...
# BTN CHECK BOUNCE_SEEN=1 MAX_SPAN_US=4210 UNDER_30MS=1   (her 20 grupta)
# BTN SUM GROUPS=20 PR=20 TAPS=0 DROP=0
```

- `RTC_TOUCH_PAD0`: RUE (bit 27) = 1, RDE (bit 28) = 0, MUX (bit 19) = 0 (pad dijital GPIO'da).
  Değerin geri kalanı (ör. DRV = 2, DAC = 4) varsayılandır. IO_MUX'taki `PU`/`PD` 0'dır: ESP32'de
  RTC pinlerinde çekme dirençleri RTCIO'dan sürülür.
- `# REG GPIO_IN ... b4=1` ve `# BTN LEVEL=1 RELEASED`: buton bırakılmışken pin yüksek. Kartta harici
  pull-up yok ve RDE açılışta 1 olduğundan bu, RTCIO pull-up'ının gerçekten çektiğinin kanıtıdır.
  Açılışta butonu basılı tutarsanız `LEVEL=0 PRESSED` görülür (CHECK yine OK).
- `INT_ENA=0x01`: alan içi bit 0 = APP CPU kesmesi (register bit 13). `CORE=0` görülürse `0x04` olur.
- Grup: ilk kenar grubu açar, son kenardan 200 ms sessizlik kapatır. Tür kararlı seviyeden çıkar:
  `P` basış, `R` bırakma, `T` aynı seviyeye dönüş (200 ms'den kısa basış ya da gürültü). `T`
  gruplarının süresi basılı tutma süresini de içerdiği için `MAX_US`/`BOUNCE_SEEN`'e girmez.
- `EDGES` > 1 olan bir `P`/`R` grubu zıplamadır (bir basış + bırakma döngüsünde sayaç 2'den fazla
  arttı). `SPAN_US` ilk ile son kenar arası (µs, zıplama süresi); temiz kenarda 0.
- `LT30` / `UNDER_30MS`: en uzun P/R zıplaması `PD_DEBOUNCE_SAMPLES × PD_TICK_MS` = 30 ms altında mı.
  `UNDER_30MS=NA`: henüz P/R grubu yok.
- `DROP` > 0: 10 ms'lik boşaltma aralığında 128'den fazla kenar geldi (tampon taştı); `EDGES` yine
  doğrudur ama `SPAN_US` eksik olabilir.

Adımlar:

1. Kart açılırken butona dokunmayın: `# REG CHECK=OK`, `RUE=1 RDE=0`, `b4=1`, `# BTN LEVEL=1 RELEASED`.
2. Butona **20 kez** basın: her basışta butonu yaklaşık **0.5 s basılı tutun**, bıraktıktan sonra
   **0.5 s bekleyin** (basış ve bırakma ayrı gruplara düşsün; 200 ms'den kısa dokunuş `T` olur).
   Her basışta bir `P`, her bırakmada bir `R` satırı gelmeli.
3. 20 grupta bir `# BTN CHECK ...` gelir; 20 basış = 40 grup = iki özet. İkinci özete kadar devam edin.
4. İsteğe bağlı: birkaç hızlı ve sert basış/bırakma deneyin (zıplama genelde artar); açılışta basılı
   tutup `LEVEL=0 PRESSED` görüldüğünü kontrol edin.

**Bitti kriteri:** `# REG CHECK=OK` ve bırakılmışken `b4=1`; 20 basışta en az bir `P`/`R` grubunda
`EDGES` > 1 (`BOUNCE_SEEN=1`); en uzun zıplama `MAX_SPAN_US` raporlanmış ve `UNDER_30MS` yazılmış
(1 ise 30 ms debounce yeterli; 0 ise değer kaydedilir, `PD_DEBOUNCE_SAMPLES` değişikliği ekip
onayıyla). Hiç zıplama görülmezse (`BOUNCE_SEEN=0`) bu da kaydedilir. Monitör çıktısı
`docs/test_records/YYYY-MM-DD_button_reg.txt`'ye yazılır.

### 5.8 `tones`: kartta deneme

`buzzer` sürücüsü (`drivers/buzzer.c`): LEDC LSTIMER0 + LSCH0 register seviyesinde (`driver/ledc.h`
ve `driver/gpio.h` kullanılmaz; öneri Bölüm 13 LEDC tablosu). DPORT üzerinden LEDC saati açılır,
`LEDC_CONF_REG.APB_CLK_SEL = 1` (80 MHz), 10 bit çözünürlük, 10.8 sabit noktalı `DIV_NUM`
(`80 MHz / (1024 · f)`), %50 görev oranı (`512 << 4`), `PARA_UP` ile kilitleme; GPIO18 GPIO matrisi
üzerinden `LEDC_LS_SIG_OUT0_IDX` (79) çıkışına bağlanır.

Mantık analizörü olmadığı için frekansı kart kendisi ölçer: `bringup/tones` yalnızca ölçüm aracı
olarak ESP-IDF `esp_driver_pcnt` sürücüsünü kullanır. `pcnt_new_channel` GPIO18'in giriş yolunu
(`FUN_IE=1`) açarken LEDC çıkış yönlendirmesini ve `GPIO_ENABLE` bitini korur; böylece her ton için
1 saniyedeki yükselen kenar sayısı ölçülür.

Derleme ve yükleme:

```
powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\tones build
powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\tones -p COM9 flash
```

Monitör (kullanıcı kendi terminalinde; çıkış **Ctrl + ]**):

```
powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\tones -p COM9 monitor
```

Beklenen çıktı (ROM açılış metninden sonra; sayılar örnektir):

```
BOOT,0.1.0,POWERON,0x00
# BUZZ INIT ESP_OK
# REG CLK_EN=0x........ b11=1 LEDC_CONF=0x00000001
# REG LSTIMER0_CONF=0x0280000A RES=10 TICK=1
# REG LSCH0_CONF0=0x00000000 HPOINT=0 DUTY=0
# REG GPIO_EN=0x........ b18=1 OUT_SEL=79 MUX=0x00002800
# REG CHECK=OK
# PCNT INIT ESP_OK PIN=18
# TONE ROUND 1
# TONE hedef=500 olculen=500 sapma=+0.00%
# TONE hedef=1000 olculen=1000 sapma=+0.00%
# TONE hedef=1200 olculen=1200 sapma=+0.00%
# TONE hedef=1500 olculen=1500 sapma=+0.00%
# TONE hedef=2000 olculen=2000 sapma=+0.00%
# TONE hedef=2400 olculen=2400 sapma=+0.00%
# TONE CHECK=OK PASS=6/6
```

**Bitti kriteri:** `# REG CHECK=OK`, altı tonun hepsi (500, 1000, 1200, 1500, 2000, 2400 Hz)
kulakla duyuluyor ve her birinde ölçülen frekans hedefin ±%5 içinde (`# TONE CHECK=OK PASS=6/6`).
Monitör çıktısı `docs/test_records/YYYY-MM-DD_tones.txt`'ye yazılır.

### 5.9 `wdt_test`: kartta deneme

`wdt` sürücüsü (`drivers/wdt.c`): TG0 MWDT (Timer Group 0 Main Watchdog Timer) register seviyesinde
(`esp_task_wdt` API'si yok; öneri Bölüm 13 Watchdog tablosu). Yazma kilidi `0x50D83AA1` ile açılır,
saat bölücü `80` (80 MHz / 80 = 1 MHz, 1 sayım = 1 µs), Stage 0 zaman aşımı `PD_WDT_TIMEOUT_MS`
(500 ms = 500 000 sayım) → doğrudan sistem reset'i (`WDT_STG0 = 3`, `TG0WDT_SYS_RESET`), ardından
yazma koruması tekrar kilitlenir.

ESP-IDF'in kendi Task Watchdog'u (TWDT) da TG0 MWDT'yi kullandığı için `bringup/wdt_test/sdkconfig.defaults`
içinde `CONFIG_ESP_TASK_WDT_EN=n` ile kapatılır (buna bağlı `ESP_TASK_WDT_INIT` ve IDLE izlemeleri de
kapanır). Interrupt Watchdog (TG1 MWDT) açık kalır.

Derleme ve yükleme:

```
powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\wdt_test build
powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\wdt_test -p COM9 flash
```

Monitör (kullanıcı kendi terminalinde; çıkış **Ctrl + ]**):

```
powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\wdt_test -p COM9 monitor
```

Beklenen çıktı (ROM açılış metninden sonra; sayılar örnektir):

```
BOOT,0.1.0,POWERON,0x00
# WDT INIT ESP_OK TIMEOUT_MS=500
# REG TG0_CLK=1 WAS_ON=1 PERIP_CLK_EN=0x........
# REG WDTCONFIG0=0xE01F8000 EN=1 STG0=3
# REG WDTCONFIG1=0x00500000 PRESCALE=80
# REG WDTCONFIG2=0x0007A120 HOLD_US=500000
# REG WDTWPROTECT=0x00000000 LOCKED=1
# REG CHECK=OK
# WDT FEED 1
  ...                       (100 ms arayla 50 kez, toplam 5 s)
# WDT FEED 50
# WDT HANG t_us=5012345
  ... (~500 ms sonra TG0 MWDT sistem reset'i ve ROM açılış metni) ...
BOOT,0.1.0,TASK_WDT,0x00
# WDT INIT ESP_OK TIMEOUT_MS=500
  ...
```

- `WDTCONFIG0=0xE01F8000`: `WDT_EN=1` (bit 31), `STG0=3` (bit 30:29, sistem reset'i),
  `CPU_RESET_LENGTH=7` ve `SYS_RESET_LENGTH=7` (3.2 µs), `FLASHBOOT_MOD_EN=0`.
- `BOOT,0.1.0,TASK_WDT,0x00`: TG0 MWDT sistem reset'i (`RESET_REASON_CORE_MWDT0`) ESP-IDF'te
  `ESP_RST_TASK_WDT` olarak raporlanır (`sysinfo_reset_name()` → `TASK_WDT`).
- HANG'den sonra program sürekli aynı 5 s besleme + ~500 ms reset döngüsünü tekrarlar.

**Bitti kriteri:** `# REG CHECK=OK`, 5 s boyunca 50 beslemede (`# WDT FEED 1..50`) reset olmadan
çalışıyor; `# WDT HANG` satırından ~500 ms sonra reset oluyor ve yeni `BOOT` satırında reset sebebi
`TASK_WDT` görünüyor. Monitör çıktısı `docs/test_records/YYYY-MM-DD_wdt_test.txt`'ye yazılır.

### 5.10 `stream`: kartta deneme

Not: Artık ana firmware'in LOG modu (`raw_logger`, butona basılı açılış) da aynı 16 byte'lık ikili akışı üretir; ek olarak buton işareti (bit 2), yerçekimi donuk bayrağı (bit 4) ve hareket kararı (bit 1:0) taşır.

Program: `mpu6500` (14 byte burst) + `timebase` (TG0 T0, 200 Hz) + core `frame_codec`. Akış görevi
çekirdek 1'de, öncelik 20; her 5 ms bildiriminde bir çerçeve: `frame_from_raw` → `frame_pack` →
`uart_link_write_bytes` (beklemez, yer yoksa atar). `seq` her çerçevede +1 (8 bit sarar).
I²C okuma hatasında eksenler önceki başarılı örnek, flags bit 5 (`PD_FLAG_SENSOR_ERR`); doymuş
örnekte bit 3. Görev tik kaçırırsa `seq` kaçan tik kadar atlar (alıcı kayıp sayar). Hat yükü
16 B × 200 Hz = 3200 B/s, 115200 baud 8N1'in ~%28'i.

Derleme ve yükleme:

```
powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\stream build
powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\stream -p COM9 flash
```

Kayıt (monitör kapalı olmalı; port aynı anda tek programa açılır). Kayıt ve CSV depoya girmesin
diye `build/` altına yazılır (`.gitignore`: `build/`). `record.py` çıktı dosyası varsa durur;
her denemede yeni ad verin:

```
python tools/record.py --port COM9 -o build/stream/stream_120s.bin --seconds 120
```

1. Kartı masaya **düz** koyun (MPU yazılı yüzü yukarı), komutu çalıştırın.
2. `record.py` DTR/RTS'yi düşük tutar, port açılışı kartı reset'lemez. `BOOT` satırını da kayda
   almak için kayıt başladıktan sonra **EN**'e bir kez basın (ROM açılış metni `atlanan byte`
   sayacına gider; sorun değildir).
3. İlk birkaç saniye kartı oynatmayın (az ≈ 4096 kontrolü), sonra elle hafifçe çevirebilirsiniz.
4. Ekranda saniyede bir satır: `~200 cerceve/s`, `kayip` ve `checksum` 0 kalmalı.
5. 120 s sonunda `record.py` `decode.py`'yi kendisi çalıştırır: CSV
   `build/stream/stream_120s.csv`'ye yazılır ve rapor basılır. Ayrıca elle:
   ```
   python tools/decode.py build/stream/stream_120s.bin -o build/stream/stream_120s.csv
   ```
6. az kontrolü: CSV'nin ilk satırlarında (`seq,flags,ax,ay,az,gx,gy,gz`) `az` ≈ 4096,
   `ax`, `ay` ≈ 0, `flags` 0.

Beklenen rapor (sayılar örnektir):

```
cerceve          : 24000        (EN'e basıldıysa birkaç yüz eksik olabilir)
sure             : 120.0 s
checksum hatasi  : 0
kayip cerceve    : 0 (%0.000)
sensor hatasi    : 0
metin satiri     : BOOT,0.1.0,POWERON,0x68
SONUC            : TAMAM
```

- `sensor hatasi` > 0: I²C okuma hatası (kablolar, 5.4/5.5'e dönün). Bu çerçeveler kayıp sayılmaz.
- `BOOT,...,NONE`: IMU okunamadı; bütün çerçeveler bit 5'li ve eksenler 0 olur.
- `kayip` > 0 ama `checksum` 0: TX tamponu dolup çerçeve atıldı ya da görev tik kaçırdı.

**Bitti kriteri:** decode raporu ≈ 24 000 çerçeve, `checksum hatasi : 0`, kayıp < %0.1
(`SONUC : TAMAM`); düzken ilk saniyelerde az ≈ 4096. Kanıt
`docs/test_records/YYYY-MM-DD_stream.txt`'ye **yalnızca rapor metni** olarak yazılır; `.bin` ve
`.csv` depoya girmez.

### 6.1/6.2 `svc_demo`: kartta deneme

Program: `svc_button` (ürün kipi `button_init(false)` + core `button_handler`), `svc_feedback`
(`led` + `buzzer` + core `feedback_player`) ve `svc_report` (`uart_link` + core `event_reporter`)
servislerini `timebase`'in 200 Hz (5 ms) bildirimiyle dönen tek görevde (çekirdek 1, öncelik 20)
birleştirir.

Derleme ve yükleme:

```
powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\svc_demo build
powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\svc_demo -p COM9 flash
```

Monitör (kullanıcı kendi terminalinde; çıkış **Ctrl + ]**):

```
powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\svc_demo -p COM9 monitor
```

Beklenen çıktı (ROM açılış metninden sonra; sayılar örnektir):

```
BOOT,0.1.0,POWERON,0x00
# SVC READY HZ=200 BTN_PIN=4 CORE=1 TICK_HZ=1000
# BTN SHORT 1 PAT=WEB
# BTN SHORT 2 PAT=ICE
...
# BTN SHORT 10 PAT=BOOT
# BTN SUM TOTAL=10 SHORT=10 LONG=0 EDGES=20
# BTN SHORT 11 PAT=FAULT
# BTN SHORT 12 PAT=WEB
...
# BTN LONG 1
```

Adımlar:

1. **Açılış (buton bırakılmış):** `BOOT,0.1.0,POWERON,0x00` ve `# SVC READY ...` gelir; açılışta
   `PAT_BOOT` çalar (yeşil → mavi → kırmızı kısa LED sırası + 1500 Hz kısa bip).
2. **Desen sırası (ilk 11 kısa basış):** her kısa basışta (< 1 s) sıradaki desen çalar ve
   `# BTN SHORT <n> PAT=<ad>` yazılır:
   `WEB` → `ICE` → `FIRE` → `SENS_LOW` → `SENS_MED` → `SENS_HIGH` → `CAL_START` → `CAL_OK` →
   `CAL_FAIL` → `BOOT` → `FAULT` → 12. basışta tekrar `WEB`.
   Her birinin LED rengini (yeşil/mavi/kırmızı/sarı) ve ton sırasını gözle/kulakla doğrulayın.
3. **50 kısa basış testi (6.1):** toplam **50 kısa basış** yapın; her 10 basışta `# BTN SUM ...`
   özeti gelir. 50. kısa basışta `SHORT=50` olmalı (çift algılama ya da kaçırma yok).
4. **10 uzun basış testi (6.1):** butonu **10 kez** en az 1 s basılı tutun (1 s dolduğu anda,
   henüz bırakmadan `PAT_CAL_START` çalar ve `# BTN LONG <n>` yazar; bırakınca ayrıca `SHORT`
   gelmemeli). 10. uzun basışta `LONG=10` olmalı.
5. **Açılışta basılı testi (6.1):** butonu basılı tutup **EN** tuşuna basın, kart açılınca
   `# BTN HELD_AT_BOOT` geldiğini ve basılı tutmaya devam edince `LONG`, bırakınca `SHORT`
   üretmediğini doğrulayın.

**Bitti kriteri:** 50 kısa basışta tam 50 `SHORT`, 10 uzun basışta tam 10 `LONG`, açılışta basılı
tutunca `HELD_AT_BOOT`; 11 desenin tamamı sırayla çalınıp kulağa ve LED'lere doğru geliyor.
Monitör çıktısı ve gözlem `docs/test_records/YYYY-MM-DD_svc_demo.txt`'ye yazılır.

## Kanıt

Her kartlı denemenin monitör çıktısı ve gözlemi
`docs/test_records/YYYY-MM-DD_<bringup>.txt` dosyasına yazılır
(ör. `docs/test_records/2026-12-08_blink_idf.txt`).

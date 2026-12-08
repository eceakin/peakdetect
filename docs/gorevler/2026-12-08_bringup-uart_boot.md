# Görev: Adım 5.3 bring-up: uart_boot (uart_link + sysinfo)

**Durum:** BİTTİ · **Dal:** `bringup/uart_boot` · **Açılış:** 2026-12-08 · **Uygulayıcı:** firmware-dev

## 1. İstek

> Yol haritası Adım 5.3: bringup/uart_boot. drivers/ içinde uart_link ve sysinfo sürücüleri; açılışta
> frame_codec ile BOOT satırını gönder (firmware sürümü, reset sebebi, imu_id şimdilik 0). Kartın portu
> COM9. Port yalnızca protokol satırlarını taşısın; ESP-IDF loglarının bu satırlarla karışmaması için ne
> yapılacağını planda yaz.

Yol haritası bitti kriteri (5.3): "Kartın EN tuşuna basınca yeni bir BOOT,... satırı geliyor ve reset
sebebi doğru yazıyor." Öneri belgesi Bölüm 14: "ESP-IDF boot and log messages are disabled in the
release build so the port carries only these lines." AGENTS.md: UART ESP-IDF sürücüsüyle yazılır.

## 2. Kapsam ve kabul kriterleri

- Değişecek / eklenecek dosyalar:
  - `firmware/components/drivers/include/uart_link.h`, `drivers/uart_link.c` (yeni)
  - `firmware/components/drivers/include/sysinfo.h`, `drivers/sysinfo.c` (yeni)
  - `firmware/components/drivers/CMakeLists.txt`: yeni kaynaklar; `REQUIRES core` (yalnızca
    `app_config.h` / `frame_codec.h` başlıkları için) + `PRIV_REQUIRES esp_driver_uart esp_system`
    (adlar ESP-IDF v5.5'e göre uygulayıcı doğrular). `drivers.c` placeholder'ı kalabilir.
  - `firmware/components/core/include/app_config.h`: yalnızca ekleme, `PD_UART_RX_BUF` (byte;
    ESP-IDF RX tamponu donanım FIFO'sundan, 128 B, büyük olmalı)
  - `bringup/uart_boot/` : `CMakeLists.txt`, `sdkconfig.defaults`, `main/CMakeLists.txt`
    (`REQUIRES drivers core`), `main/main.c`
  - `bringup/README.md`: 5.3 satırı ve log/konsol ayarlarının bring-up'lardaki kuralı
- Dokunulmayacaklar: core'un `.c` dosyaları (frame_codec yalnızca kullanılır), `protocol.md`,
  `tools/*.py`, `firmware/main`, `firmware/sdkconfig` (ürün firmware'inin ayarı `sampling_task` / `app`
  görevinde aynı kurallarla yapılır), `blink_idf`.
- `app_config.h`'e eklenecek sabitler: `PD_UART_RX_BUF 256` (byte). Var olanlar kullanılır:
  `PD_UART_BAUD`, `PD_UART_TX_BUF`, `PD_LINE_MAX`, `PD_FW_VERSION`; port `board_pins.h`'teki `PD_UART_PORT`.
- Protokol değişikliği: yok (BOOT satırı `protocol.md` Sürüm 2'deki gibi).
- Kartın portu: COM9.
- Bitti sayılması için:
  - [ ] `tools\idf.ps1 -C bringup\uart_boot build` → çıkış 0, uyarı yok
  - [ ] `tools\idf.ps1 build` (ana firmware) ve `-C bringup\blink_idf build` hâlâ geçiyor
        (drivers'a eklenen dosyalar onları bozmuyor)
  - [ ] Host ve Python testleri değişmeden geçiyor
  - [ ] Üretilen `bringup/uart_boot/sdkconfig`'te log/konsol ayarları (aşağıda) gerçekten var
  - [ ] Kart (kullanıcı, COM9): açılışta tek `BOOT,0.1.0,POWERON,0x00`; EN'e basınca yeni BOOT satırı
        (ESP32'de EN = chip reset → `POWERON` beklenir); `r` gönderilince `esp_restart()` → `BOOT,…,SW,0x00`;
        porta ESP-IDF log satırı (`I (…)`, `W (…)`) hiç düşmüyor; `event_check` ile BOOT satırları
        geçerli sayılıyor → `docs/test_records/2026-12-08_uart_boot.txt`

### Port yalnızca protokol satırlarını taşısın: ne yapılacak

| Kaynak | Ne basar | Önlem |
|---|---|---|
| 2. aşama bootloader | `I (29) boot: ESP-IDF …` satırları | `CONFIG_BOOTLOADER_LOG_LEVEL_NONE=y` |
| Uygulama log'u (`ESP_LOGx`, `cpu_start`, `heap_init`, sürücü hataları) | `I (…) …`, `E (…) …` | `CONFIG_LOG_DEFAULT_LEVEL_NONE=y` (derleme zamanında kapanır) |
| `printf` / stdout | serbest metin | Sürücü ve uygulama kodunda `printf` yok; porta tek yazan `uart_link` (kural README'ye ve AGENTS-uyumlu yorumlara yazılır) |
| Konsol / panik çıktısı | `Guru Meditation …` | Konsol kararı aşağıda (D3); çöküşte bir sonraki `BOOT` satırı reset sebebini (`PANIC`) zaten taşır |
| ROM açılış metni (`ets Jun  8 2016 … rst:0x1 …`) | Her reset'te birkaç satır | ESP32'de yazılımla kapatılamaz (yalnızca GPIO15 strap ya da geri dönüşsüz eFuse). eFuse'a dokunulmaz. Alıcı `BOOT`'tan önceki ve tanımadığı satırları atlar (`protocol.md` genel kural). `uart_link` ilk satırdan önce tek `\n` gönderir; böylece `BOOT` satır başında başlar (D4) |
| Aynı porta iki yazıcı | karışık byte'lar | UART0'a yalnızca ESP-IDF UART sürücüsü (`uart_driver_install`) üzerinden `uart_link` yazar; satır tek `uart_write_bytes` çağrısıyla gider, bölünmez |

## 3. Plan

1. `uart_link` (ESP-IDF UART sürücüsü, AGENTS.md):
   - `esp_err_t uart_link_init(void)`: `PD_UART_PORT`, `PD_UART_BAUD` 8N1, akış kontrolü yok, TX tamponu
     `PD_UART_TX_BUF`, RX `PD_UART_RX_BUF`; pinler değişmez (UART0 = GPIO1/3); başta tek `\n`.
   - `bool uart_link_write_line(const char *line, size_t len)`: **beklemez**. TX tamponunda yer yoksa
     (`uart_get_tx_buffer_free_size`) satırı atar, sayacı artırır, `false` döner (öneri Bölüm 13: tampon
     doluysa çerçeve atılır, görev beklemez). Satır tek parça yazılır.
   - `int uart_link_read_byte(void)`: beklemeden bir byte ya da -1 (bring-up'ın `r` komutu için).
   - `uint32_t uart_link_dropped(void)`: atılan satır sayısı (ileride `STAT` için).
2. `sysinfo`:
   - `const char *sysinfo_reset_name(void)`: `esp_reset_reason()` → `protocol.md` adları
     (`POWERON, EXT, SW, PANIC, INT_WDT, TASK_WDT, WDT, BROWNOUT`, geri kalan her şey `OTHER`).
   - `const char *sysinfo_fw_version(void)`: `PD_FW_VERSION`.
3. `bringup/uart_boot/main/main.c`: `uart_link_init` → `line_boot(buf, sizeof buf, sysinfo_fw_version(),
   sysinfo_reset_name(), BOOT_IMU_ID_PLACEHOLDER)` → `uart_link_write_line`. Sonra döngü: RX'ten `r`
   gelirse `esp_restart()` (SW reset denemesi); döngü `vTaskDelay` ile uyur (bring-up, örnekleme yolu değil).
   `BOOT_IMU_ID_PLACEHOLDER 0` bring-up'a özel sabit (D1, 5.5'te gerçek WHO_AM_I gelir).
4. `bringup/uart_boot/sdkconfig.defaults`: `CONFIG_ESPTOOLPY_FLASHSIZE_4MB=y`,
   `CONFIG_BOOTLOADER_LOG_LEVEL_NONE=y`, `CONFIG_LOG_DEFAULT_LEVEL_NONE=y` + D3'e göre konsol ayarı.
5. `bringup/README.md`: 5.3 durumu, "port yalnızca protokol satırı" ayar kuralı, `r` ile SW reset denemesi,
   monitör yerine `python tools/event_check.py --port COM9 --seconds 30` ile doğrulama seçeneği.
6. Doğrulama: üç derleme + host + Python; sonuç bölüm 4'e. Kart adımları kullanıcıya.

Onay: Ece Akın, 2026-12-08 (plan olduğu gibi; D3 = konsol UART0'da kalır).

## 4. Uygulama (uygulayıcı)

### Değişen dosyalar

- Yeni: `firmware/components/drivers/include/uart_link.h`, `firmware/components/drivers/uart_link.c`
- Yeni: `firmware/components/drivers/include/sysinfo.h`, `firmware/components/drivers/sysinfo.c`
- `firmware/components/drivers/CMakeLists.txt`: `SRCS drivers.c uart_link.c sysinfo.c`, `REQUIRES core`,
  `PRIV_REQUIRES esp_driver_uart esp_system` (ad doğrulandı: `C:\esp\v5.5.6\esp-idf\components\esp_driver_uart`,
  `components\esp_system`). `drivers.c` placeholder'ı duruyor.
- `firmware/components/core/include/app_config.h`: yalnızca ekleme, `PD_UART_RX_BUF 256` (byte).
- Yeni: `bringup/uart_boot/CMakeLists.txt`, `bringup/uart_boot/sdkconfig.defaults`,
  `bringup/uart_boot/main/CMakeLists.txt` (`REQUIRES drivers core`), `bringup/uart_boot/main/main.c`
- `bringup/README.md`: "Port yalnızca protokol satırlarını taşır" bölümü (iki sdkconfig satırı, konsol
  UART0'da, kodda `printf` yok, panik ve ROM metni notları), 5.3 durumu, "5.3 `uart_boot`: kartta deneme"
  (yükleme komutu, beklenen satırlar, `r` ile SW reset, `event_check --port COM9 --seconds 30`).
  Ayrıca `set(COMPONENTS main)` açıklamasındaki "blink_idf'te `core` derlenmez" cümlesi düzeltildi:
  `drivers` artık `core`'u istediği için blink_idf'te `core` da derleniyor.

### Verilen kararlar

- `uart_link_write_line` beklemez: önce `uart_get_tx_buffer_free_size` ile yer bakılır, yer
  `len + UART_LINK_TX_OVERHEAD` (32 B) değilse satır atılır, `s_dropped++`, `false`. Neden ek pay:
  ESP-IDF v5.5.6 `uart_tx_all` her `uart_write_bytes` çağrısında halka tampona **iki öğe** koyar
  (12 B'lık `uart_tx_data_t` açıklama öğesi + veri öğesi, her biri 8 B başlık, 4'e hizalı) ve yer yoksa
  `portMAX_DELAY` ile bekler / döner. `uart_get_tx_buffer_free_size` yalnızca bir başlığı düşer; kalan
  12 + 8 + 3 = 23 B'ı 32'ye yuvarladım. Sayı ESP-IDF'in iç düzenine bağlı olduğu için `app_config.h`'e değil
  `uart_link.c`'ye adlı sabit olarak kondu (bölüm 8, D6).
- Geçersiz girdi (`NULL`, `len == 0`, `len > PD_LINE_MAX`) ve sürücü kurulmadan çağrı da "atılan satır"
  sayılır.
- `uart_link_init`: `uart_driver_install(PD_UART_PORT, PD_UART_RX_BUF, PD_UART_TX_BUF, 0, NULL, 0)` →
  `uart_param_config` (8N1, akış kontrolü yok, `UART_SCLK_DEFAULT`); `uart_set_pin` çağrılmaz (GPIO1/3).
  `uart_param_config` başarısızsa sürücü silinir. İkinci çağrı `ESP_OK` döner, bir şey yapmaz.
  D4'teki `\n` de `uart_link_write_line` üzerinden gider (beklememe kuralı onda da geçerli).
- `uart_link_read_byte`: `uart_read_bytes(..., 1, 0)`, byte yoksa ya da sürücü kurulu değilse -1.
- `sysinfo_reset_name`: `switch` ile `protocol.md`'deki 8 ad; `UNKNOWN`, `DEEPSLEEP`, `SDIO`, `USB`,
  `JTAG`, `EFUSE`, `PWR_GLITCH`, `CPU_LOCKUP` ve gelecekteki değerler `OTHER` (`default`).
- `main.c`: bring-up'a özel adlı sabitler `BOOT_IMU_ID_PLACEHOLDER 0`, `RESTART_CMD 'r'`,
  `RX_POLL_MS 50`. `line_boot` -1 dönerse (geçerli girdiyle olmaz) `abort()`: `printf` yok, bir sonraki
  BOOT satırı `PANIC` taşır. `uart_link_init` hatası `ESP_ERROR_CHECK` (o da panik → `PANIC`).
- Sürücü ve uygulama kodunda `printf` yok; `uart_link.h` başında "porta yalnızca bu modül yazar,
  yazan görev tektir" kuralı yazılı.

### Doğrulama

| Komut | Sonuç |
|---|---|
| `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\uart_boot build` | çıkış 0; `Project build complete`; `uart_boot.bin binary size 0x26bf0 bytes ... 0xd9410 bytes (85%) free`; günlükte `warning:` sayısı 0 (`uart_link.c`, `sysinfo.c`, `main.c` derlendi) |
| `grep -nE "CONFIG_BOOTLOADER_LOG_LEVEL\|CONFIG_LOG_DEFAULT_LEVEL\|CONFIG_LOG_MAXIMUM_LEVEL\|CONFIG_ESP_CONSOLE_UART" bringup/uart_boot/sdkconfig` | `CONFIG_BOOTLOADER_LOG_LEVEL_NONE=y`, `CONFIG_BOOTLOADER_LOG_LEVEL=0`, `CONFIG_LOG_DEFAULT_LEVEL_NONE=y`, `CONFIG_LOG_DEFAULT_LEVEL=0`, `CONFIG_LOG_MAXIMUM_LEVEL=0`, `CONFIG_ESP_CONSOLE_UART_DEFAULT=y`, `CONFIG_ESP_CONSOLE_UART_NUM=0`, `CONFIG_ESP_CONSOLE_UART_BAUDRATE=115200`, `# CONFIG_ESP_CONSOLE_UART_NONE is not set`, `CONFIG_ESPTOOLPY_FLASHSIZE_4MB=y` |
| `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\blink_idf build` | çıkış 0; `Project build complete`; `blink_idf.bin binary size 0x22fb0 bytes ... (86%) free`; `warning:` sayısı 0 (`drivers` → `core` bağımlılığıyla `core` da derlendi) |
| `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 build` (ana firmware) | çıkış 0; `Project build complete`; `firmware.bin binary size 0x27a10 bytes ... (85%) free`; `warning:` sayısı 0 |
| `cmake --build build_host` | `[100%] Built target gen_signals` (app_config.h değiştiği için yeniden derlendi) |
| `ctest --test-dir build_host --output-on-failure` | `100% tests passed out of 11` |
| `python -m unittest discover tools/tests` | `Ran 41 tests ... OK` |

### Düzeltme turu (C1–C5, G1–G2)

Değişen dosyalar: `firmware/components/drivers/uart_link.c` (C1, G1, C3), `drivers/include/uart_link.h`
(sözleşme yorumları), `drivers/CMakeLists.txt` (C2), `bringup/uart_boot/main/main.c` (G2),
`bringup/README.md` (C5), bu dosyanın bölüm 4 adım 5'i (C5), bölüm 7 yanıtları, bölüm 8 (D2, D6 güncellemeleri, yeni D7).
Not: ESP-IDF kaynağı bu bilgisayarda `C:\Espressif` altında değil, `C:\esp\v5.5.6\esp-idf` altında
(`C:\Espressif` yalnızca araçları içeriyor); C1 türetmesi oradaki v5.5.6 kaynağından yapıldı.

| Komut | Sonuç |
|---|---|
| `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\uart_boot build` | çıkış 0; `Project build complete`; `uart_boot.bin binary size 0x26bf0 bytes ... (85%) free`; `uart_link.c.obj` ve `main.c.obj` yeniden derlendi; `warning:` sayısı 0 |
| `compile_commands.json` içinde `uart_link.c` derleme bayrakları | `-Wall -Werror=all ... -Wextra -Wno-error=extra ...` (uyarısız derlendi) |
| `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\blink_idf build` | çıkış 0; `Project build complete`; `blink_idf.bin binary size 0x22fb0 bytes ... (86%) free`; `warning:` 0 |
| `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 build` (ana firmware) | çıkış 0; `Project build complete`; `firmware.bin binary size 0x27a10 bytes ... (85%) free`; `warning:` 0 |
| `cmake --build build_host` | `[100%] Built target gen_signals` |
| `ctest --test-dir build_host --output-on-failure` | `100% tests passed out of 11` |
| `python -m unittest discover tools/tests` | `Ran 41 tests in 0.349s` / `OK` |

C6 / G3 (yalnızca `uart_link.c` yorumu, koşul ve kod aynı):

| Komut | Sonuç |
|---|---|
| `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\uart_boot build` | çıkış 0; `uart_link.c.obj` yeniden derlendi; `Project build complete`; `uart_boot.bin binary size 0x26bf0 bytes ... (85%) free`; `warning:` 0 |
| `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 build` (ana firmware) | çıkış 0; `uart_link.c.obj` yeniden derlendi; `Project build complete`; `firmware.bin binary size 0x27a10 bytes ... (85%) free`; `warning:` 0 |

`sdkconfig.defaults` bu turda değişmedi; üretilen `bringup/uart_boot/sdkconfig`'teki log/konsol ayarları
yukarıdaki tablodaki gibi.

### Açık sorular / kart gerektiren adımlar

Kart adımları (kullanıcı, COM9; ajan yüklemez ve monitör açmaz). Kanıt →
`docs/test_records/2026-12-08_uart_boot.txt`.

1. Yükle:
   `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\uart_boot -p COM9 flash`
   ("Connecting..." takılırsa BOOT tuşunu basılı tutun). Bitti: `Hard resetting via RTS pin...`.
2. Monitör (kullanıcının terminalinde):
   `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\uart_boot -p COM9 monitor`.
   Beklenen: ROM metninden (`ets Jun  8 2016 ...`, `rst:0x1 (POWERON_RESET)` vb.) sonra **tek** satır
   `BOOT,0.1.0,POWERON,0x00`. `I (...)`, `W (...)`, `E (...)` biçiminde hiçbir satır yok
   (`boot:`, `cpu_start:`, `heap_init:` dahil).
3. EN tuşuna basın → yeni ROM metni + tek `BOOT,0.1.0,POWERON,0x00` (ESP32'de EN = chip reset).
   Not: monitör de açılışta kartı DTR/RTS ile resetler; bu da `POWERON` gösterir.
4. Monitörde `r` tuşuna basın → `BOOT,0.1.0,SW,0x00`. Başka bir tuş bir şey yapmamalı.
5. Monitörü kapatın (Ctrl + ]), sonra
   `python tools/event_check.py --port COM9 --seconds 30 --expect BOOT=3` ve 30 s içinde EN'e **tam 3 kez**
   basın (`event_check` DTR/RTS'yi düşük tutar, port açılışı kartı reset'lemez). Ölçüt (README ile aynı,
   düzeltme turu C5):
   - Raporda `beklenen BOOT: 3, gelen: 3  [tamam]`.
   - `bozuk satir` listesinde yalnızca ROM açılış satırları var; hiçbir `BOOT` satırı ve hiçbir
     `I (`/`W (`/`E (` satırı yok (liste ilk 20 bozuk satırı gösterir).
   - ROM satırları D5 gereği bozuk sayıldığı için `SONUC : SORUN VAR` ve çıkış kodu 1 olabilir; bu ölçütü bozmaz.
   - Ek (G2): monitörde `r`'den önce başka tuşlara basmak (ör. `abc` sonra `r`) yeniden başlatmayı
     geciktirmemeli; `r` en geç ~50 ms içinde `BOOT,0.1.0,SW,0x00` üretmeli.
6. Monitör ve `event_check` çıktısını test kaydına yapıştırın.

Açık soru: yok. (`STAT` satırına `uart_link_dropped()` bağlanması ürün firmware'inin işi.)

## 5. İnceleme – Claude (reviewer)

### Tur 1
Test: `cmake --build build_host` + `ctest --test-dir build_host --output-on-failure` → 11/11 geçti;
`python -m unittest discover tools/tests` → 41 test OK; `tools\idf.ps1 -C bringup\uart_boot build` → çıkış 0,
`uart_boot.bin 0x26bf0`; `tools\idf.ps1 -C bringup\blink_idf build` → çıkış 0, `warning:` 0;
`tools\idf.ps1 build` (ana firmware) → çıkış 0, `warning:` 0. Üretilen `bringup/uart_boot/sdkconfig`:
`CONFIG_BOOTLOADER_LOG_LEVEL_NONE=y`, `CONFIG_LOG_DEFAULT_LEVEL_NONE=y`, `CONFIG_LOG_MAXIMUM_LEVEL=0`,
`CONFIG_ESP_CONSOLE_UART_NUM=0` var; `sdkconfig` ve `build/` `.gitignore`'da. Reset adları `protocol.md` ve
`pdproto.py` BOOT düzenli ifadesiyle birebir; `BOOT,0.1.0,POWERON,0x00` `pdproto.parse_line`'a uyar.

- C1 | ÖNEMLİ | firmware/components/drivers/uart_link.c:13-21, 79-80 (ve bölüm 4 / D6 gerekçesi) | `+32` payının
  gerekçesi ESP-IDF v5.5.6 koduyla uyuşmuyor ve pay her durumda beklemeyi önlemiyor. (a) v5.5.6
  `uart_get_tx_buffer_free_size` (`esp_driver_uart/src/uart.c:1718-1796`) her parçadan 8 B başlığı düşüyor **ve**
  açıklama öğesinin bedelini (`8 + ALIGN4(sizeof(uart_tx_data_t)=12)` = 20 B) de zaten düşüyor; yorumdaki
  "yalnızca bir başlığı düşer, kalan 12+8+3" hesabı yanlış. (b) Asıl risk başka: halka tampon NOSPLIT; boş yer
  ikiye bölündüğünde (kuyruk + baş) fonksiyon iki parçanın **toplamını** döndürüyor, ama `uart_tx_all`
  (`uart.c:1567-1628`) veri parçasını `xRingbufferGetCurFreeSize` (en büyük **bitişik** parça) kadar koyuyor;
  parça kuyruğa sığmazsa kuyruk "dummy" olur, baş dolar, kalan byte'lar için `while (size > 0)` döngüsü ISR yer
  açana kadar **meşgul döngüde döner**. Somut örnek (1024 B tampon): kuyrukta gerçek 76 B, başta 68 B boş →
  fonksiyon (60 + 60) − 20 = 100 döndürür; `len = 64` için 64 + 32 ≤ 100 kontrolü geçer; açıklama öğesi
  kuyruğa (kalan 56), 60 B'lık ilk veri parçası başa sarar (baş dolar), son 4 B için görev bekler. Bu durum
  yalnızca tampon ~%85 doluyken (tam da atma mantığının işe yaradığı tıkanıklıkta) ve `len` ≳ 56 iken olur;
  BOOT (24 B) için sorun yok, ama "uart_link hiç beklemez" sözleşmesi (öneri Bölüm 13, `uart_link.h:11`) genel
  olarak doğru değil. | Kontrolü `free_bytes >= 2 * len` ya da yeni sabit gerektirmeyen
  `free_bytes >= len + PD_LINE_MAX` (len ≤ PD_LINE_MAX olduğundan ≥ 2·len) yap; analizime göre en kötü
  bölünmede bitişik parça ≥ toplam/2 olduğundan bu bekleme olmadan sığmayı garanti eder (kartta
  doğrulanmadı, kaynak okumasına dayanıyor). Yorumu ve D6 metnini v5.5.6'nın gerçek davranışına göre düzelt.
- C2 | KÜÇÜK | firmware/components/drivers/CMakeLists.txt:2, 6 | `drivers`'ın genel başlıkları
  (`uart_link.h`, `sysinfo.h`, `board_pins.h`, `drivers.h`) hiçbir core başlığı içermiyor; `app_config.h`
  yalnızca `.c` dosyalarında. `REQUIRES core` gereksiz yere core'un include yolunu her `drivers` kullanıcısına
  (ör. blink_idf) yayıyor. Ayrıca yorumdaki "frame_codec adları için" doğru değil: drivers frame_codec'i hiç
  kullanmıyor (onu `bringup/uart_boot/main` kendi `REQUIRES core`'u ile kullanıyor). | `PRIV_REQUIRES core
  esp_driver_uart esp_system` yeterli; yorumu "yalnızca app_config.h sabitleri için" diye düzelt (D2 metni de).
  Plan `REQUIRES` dediği için yönetici kararı.
- C3 | KÜÇÜK | firmware/components/drivers/uart_link.c:62-63 | `uart_link_init` başarıda `s_dropped = 0`
  yapıyor; init'ten önce yapılan `uart_link_write_line` çağrılarının saydığı atmalar siliniyor, oysa başlık
  "Açılıştan beri atılan satır sayısı" diyor. `static` sıfır başlangıcı zaten 0. | Satırı kaldır ya da başlık
  yorumunu "init'ten beri" yap.
- C4 | KÜÇÜK | bringup/uart_boot/main/main.c:27-29 | `BOOT_IMU_ID_PLACEHOLDER` D1'de yazılı, ama
  `RESTART_CMD` ve `RX_POLL_MS` (ve `uart_link.c`'deki `UART_LINK_EVENT_QUEUE_LEN` vb.) AGENTS.md kural 4'ün
  ("sabitler app_config.h'te, `PD_` önekli") istisnası olarak bölüm 8'de anılmıyor. Bring-up'a özel olmaları
  makul. | Bölüm 8'e (D1 ya da D6'ya) "bring-up'a ve ESP-IDF API parametrelerine özel adlı sabitler dosya içinde
  kalır" diye tek cümle ekle, ekip onayına girsin.
- C5 | KÜÇÜK | bringup/README.md:139-143, görev bölüm 4 adım 5 | README "BOOT sayısı basış sayısına eşit (port
  açılırken reset'lenirse bir fazla)" diyor, görev dosyası "= 3" diyor; ölçüt tek olsun. `event_check` zaten
  `--expect BOOT=3` destekliyor (`by_type`'a bakıyor), ama ROM satırları bozuk sayıldığı için SONUC yine
  "SORUN VAR" çıkar. | İki yerde aynı ifadeyi kullan; komuta `--expect BOOT=3` ekleyip "bozuk listede yalnızca ROM
  satırları, `beklenen BOOT` satırı [tamam]" diye ölçüt ver.

Notlar (bulgu değil): reset adı eşlemesi doğru (ESP32'de EN = `POWERON_RESET` → `ESP_RST_POWERON`,
`esp_restart` → `ESP_RST_SW`). `uart_read_bytes(..., 0)` `rx_mux`'u 0 tick ile alıyor, beklemiyor. Konsol UART0'da
kalırken VFS stdout sürücü modunda değil (FIFO'ya doğrudan yazar); kodda `printf` olmadığından çakışma yalnızca
panik / `ESP_ERROR_CHECK` / `abort` çıktısında olur, D3 bunu kabul ediyor. `uart_param_config` sürücü kurulumundan
sonra çağrılabiliyor. Log'ların porta gerçekten düşmediği kart denemesiyle doğrulanacak (doğrulanmadı).

### Tur 2
Test: `cmake --build build_host` + `ctest --test-dir build_host --output-on-failure` → 11/11 geçti;
`python -m unittest discover tools/tests` → `Ran 41 tests` OK; `tools\idf.ps1 -C bringup\uart_boot build` → çıkış 0,
`warning:` 0, `uart_boot.bin 0x26bf0`; `tools\idf.ps1 -C bringup\blink_idf build` → çıkış 0, `warning:` 0 (`PRIV_REQUIRES
core` ile); `tools\idf.ps1 build` (ana firmware) → çıkış 0, `warning:` 0. Karta yükleme yapılmadı.

Eski bulgular:
- C1 | KAPANDI | `free_bytes >= 2 * (len + UART_LINK_RB_ITEM_HDR)` v5.5.6 kaynağına karşı yeniden türetildi
  (`uart.c` `uart_tx_all` 1567-1628, `uart_get_tx_buffer_free_size` 1718-1796; `ringbuf.c` `prvCheckItemFitsDefault`,
  `prvAcquireItemNoSplit`, `prvReturnItemDefault`, `prvGetCurMaxSizeNoSplit`). S = tampon, T = kuyruk, H = baş boşluğu:
  (a) bitişik boşluk: `free <= seg - 28`, gereken `seg >= 28 + ALIGN4(len)` → `free >= len + 3` yeter;
  (b) bölünmüş, açıklama kuyrukta: `free <= T + H - 36` (`buf_size_min` ve `max_item` sınırı yalnızca küçültür),
  `max(T-20, H) >= (free+16)/2` → `free >= 2*len` yeter; T−20 < 8 ise acquire başa sarar ve `H >= free + 8` yeter;
  (c) T < 20 (açıklama dummy): `p1 <= 8` → `H >= free + 20` → `free >= len + 11` yeter;
  (d) **tampon boş ama işaretçi ortada** (`off_acq == off_free`, `items_waiting == 0`; ringbuf boşalınca işaretçileri
  başa almıyor, BOOT'tan sonra olağan durum): fonksiyon `S - 28` döndürür, gerçekte T + H = S bölünmüş;
  `max(T-20, H) >= (S-20)/2` → `free >= 2*len + 8` gerekir. En sıkı gerçek koşul (d): `2*len + 8`; seçilen
  `2*len + 16` her durumda yeterli (8 B pay). ISR yalnızca `pucFree`'yi ilerletir, boşluk kontrol ile yazma arasında
  küçülmez; tek yazıcıda `tx_mux` beklemez. Yorum ve D6 güncel. Yorumdaki durum dökümünde küçük yanlışlar var → C6.
- C2 | KAPANDI | `PRIV_REQUIRES core esp_driver_uart esp_system`; genel başlıklarda core başlığı yok; yorum ve D2 güncel;
  blink_idf derleniyor.
- C3 | KAPANDI | `s_dropped = 0` kalktı; başlık "init'ten önceki çağrılar dahil" diyor.
- C4 | KAPANDI | D7 eklendi; `main.c` ve `uart_link.c`'deki adlı sabitlerin hepsi listede.
- C5 | KAPANDI | README ve bölüm 4 adım 5 aynı ölçütü veriyor (`--expect BOOT=3`, ROM satırları, çıkış kodu 1 notu).
- G1 | KAPANDI | `line[len - 1] != '\n'` kontrolü `len == 0`'dan sonra (dizin güvenli); D4'teki `"\n"` geçer.
- G2 | KAPANDI | `while ((ch = uart_link_read_byte()) >= 0)` RX'i her turda boşaltıyor; `uart_read_bytes(..., 0)` beklemiyor.

Yeni bulgular:
- C6 | KÜÇÜK | firmware/components/drivers/uart_link.c:28-33 | Koşul doğru, ama türetme yorumu iki yerde kaynağa
  uymuyor: (1) satır 28 "tampon boş" durumunu "tek parça, free + 28 B bitişik" sayıyor; v5.5.6 ringbuf boşalınca
  işaretçileri başa almadığı için boş tampon genelde kuyruk + baş olarak bölünmüştür (bitişik en büyük parça ≥ S/2) ve
  bu durum `free >= 2*len + 8` ister; (2) satır 31-33'teki "açıklama kuyruğa sığmıyor" durumunda `H >= free + 20` ise
  gereken yalnızca `free >= len + 11`; "2*len + 16 yeter / en sıkı koşul sonuncusu" ifadesi yanlış. Sonuç olarak
  `2*(len+8)` gerçek en sıkı koşuldan (`2*len + 8`) 8 B fazlasıyla güvenli. | Yorumda boş tampon durumunu bölünmüş
  durum olarak yaz, "en sıkı" cümlesini "en sıkı gerçek koşul 2*len + 8 (boş tampon, işaretçi ortada); 2*(len+8)
  8 B pay bırakır" diye düzelt. Davranış değişikliği gerekmez.

## 6. İnceleme – Gemini (gemini-reviewer)

### Tur 1

G1 | ÖNEMLİ | firmware/components/drivers/uart_link.c:73 | `uart_link.h` sözleşmesi satırın `'\n'` ile bitmesini ve geçersiz girdinin atılmasını belirtiyor ancak `uart_link_write_line` `line[len - 1] != '\n'` kontrolü yapmıyor; `\n` eksik bir çağrı sonraki satırla birleşip iki protokol satırını birden bozar | Koşula `|| line[len - 1] != '\n'` ekleyerek satır sonu olmayan girdiyi at ve `s_dropped` sayacını artır
G2 | ÖNEMLİ | bringup/uart_boot/main/main.c:46 | RX döngüsü her 50 ms'de en fazla 1 byte okuyor (`if`), bu yüzden `'r'` öncesi gelen ek karakterler (ör. `\r\n`, gürültü veya toplu girdi) yeniden başlatmayı geciktirir ve 20 B/s üstü akışta RX tamponunu doldurur | `if` yerine `int ch; while ((ch = uart_link_read_byte()) >= 0)` döngüsüyle her uyandırmada RX tamponundaki tüm byte'ları boşaltıp `'r'` görülünce `esp_restart()` çağır

### Tur 2

G1 | KÜÇÜK | firmware/components/drivers/uart_link.c:31-33 | 3. durum türetmesinde `baş >= free + 20` ve gereken `28 + ALIGN4(len)` eşitsizliğinden `free >= 8 + ALIGN4(len)` (≤ `len + 11`) çıkar; yorumda bu durumun `free >= 2 * len + 16` gerektirdiği ve "en sıkı koşul" olduğu yazılmış (kod koşulu güvenli olsa da gerekçe tutarsız) | 3. durumun sınırını `free >= 8 + ALIGN4(len)` (≤ `len + 11`) olarak düzeltip `2 * (len + 8)` ifadesinin üç durumu birden kapsayan güvenli üst sınır olduğunu belirt

## 7. Karar ve düzeltmeler

| Bulgu | Yönetici kararı | Uygulayıcı yanıtı |
|---|---|---|
| C1 (ÖNEMLİ) | DÜZELT: Boş yer kontrolü, NOSPLIT halka tamponda boş alan ikiye bölünse bile en büyük bitişik parçanın satırı alacağını garanti etsin (ör. `free_bytes >= 2 * (len + öğe başlığı)` ya da kaynaktan türetilen eşdeğeri). Payın gerekçesi ESP-IDF v5.5.6 kaynağına (`uart_get_tx_buffer_free_size`, `uart_tx_all`, ringbuf NOSPLIT) göre yorumda yeniden yazılsın; D6 buna göre güncellensin. | DÜZELTİLDİ: `C:\esp\v5.5.6\esp-idf` kaynağından (`uart.c` `uart_tx_all` 1567-1628, `uart_get_tx_buffer_free_size` 1718-1796; `esp_ringbuf/ringbuf.c` `prvCheckItemFitsDefault`, `prvAcquireItemNoSplit`, `prvGetCurMaxSizeNoSplit`) koşul türetildi: `free_bytes >= 2 * (len + UART_LINK_RB_ITEM_HDR)`, `UART_LINK_RB_ITEM_HDR 8` (ItemHeader_t). Üç durum: tek parça boşluk → `free >= len + 3` yeter; bölünmüş + açıklama öğesi kuyruğa sığıyor → `free >= 2*len`; bölünmüş + açıklama kuyruğa sığmıyor (kuyruk dummy) → `free >= 2*len + 16`. En sıkısı sonuncusu. İnceleyicinin `free >= len + PD_LINE_MAX` önerisi de üç durumda yeterli; `2*(len+8)` seçildi çünkü doğrudan kaynaktan geliyor ve `PD_LINE_MAX`'ın büyüklüğüne bağlı değil (kısa satırda daha az, 64 B'lık satırda 144 vs 128 B ile biraz daha çok yer ister). Eski `UART_LINK_TX_OVERHEAD 32` ve yanlış "12+8+3" gerekçesi kaldırıldı; yorum `uart_link.c` başında, D6'ya "Güncelleme" eklendi. Kartta doğrulanmadı (kaynak okumasına dayanır). |
| G1 (ÖNEMLİ) | DÜZELT: `uart_link_write_line` sonu `\n` olmayan satırı atar ve sayar (başlıkta yazılı sözleşme). | DÜZELTİLDİ: giriş kontrolüne `line[len - 1] != '\n'` eklendi (`len == 0` kontrolünden sonra, dizin güvenli); bu durumda `s_dropped++`, `false`. `uart_link.h`'te geçersiz girdi listesi açıkça yazıldı. D4'teki tek `\n` bu kontrolden geçer. |
| G2 (ÖNEMLİ) | DÜZELT: Bring-up döngüsü her turda RX'teki bütün byte'ları boşaltsın; `r` görülünce `esp_restart()`. | DÜZELTİLDİ: `main.c` döngüsü `while ((ch = uart_link_read_byte()) >= 0)` ile RX'i her turda boşaltıyor, `ch == RESTART_CMD` ise `esp_restart()`; sonra `vTaskDelay(RX_POLL_MS)`. Kart adımı 5'e "önce başka tuşlar, sonra `r`" denemesi eklendi. |
| C2 (KÜÇÜK) | DÜZELT: genel başlıklar core'u içermiyorsa `PRIV_REQUIRES core`; CMake yorumundaki "frame_codec adları" ifadesi düzeltilsin; D2 metni buna göre. | DÜZELTİLDİ: genel başlıklar (`uart_link.h`, `sysinfo.h`, `board_pins.h`, `drivers.h`) core başlığı içermiyor (kontrol edildi); `drivers/CMakeLists.txt` → `PRIV_REQUIRES core esp_driver_uart esp_system`, `REQUIRES` kalktı. Yorum "yalnızca .c dosyalarındaki app_config.h sabitleri için" oldu. `bringup/uart_boot/main` frame_codec için kendi `REQUIRES core`'unu kullanıyor. D2'ye "Güncelleme" alt maddesi eklendi (eski metin duruyor). |
| C3 (KÜÇÜK) | DÜZELT: `uart_link_init`'te `s_dropped = 0` kaldırılsın (sayaç açılıştan beri). | DÜZELTİLDİ: satır kaldırıldı, yerine "s_dropped sıfırlanmaz" yorumu; `uart_link.h`'te `uart_link_dropped` açıklaması "init'ten önceki çağrılar dahil" oldu. |
| C4 (KÜÇÜK) | DÜZELT: bölüm 8'e "AGENTS.md kural 4 istisnası: bring-up ve ESP-IDF iç düzenine bağlı yerel sabitler" maddesi (D1/D6 ile ilişkili). | DÜZELTİLDİ: bölüm 8'e D7 eklendi (`BOOT_IMU_ID_PLACEHOLDER`, `RESTART_CMD`, `RX_POLL_MS`, `UART_LINK_RB_ITEM_HDR`, `UART_LINK_EVENT_QUEUE_LEN`, `UART_LINK_INTR_FLAGS`, `UART_LINK_NO_WAIT`, `UART_LINK_READ_ONE`). |
| C5 (KÜÇÜK) | DÜZELT: README ve görev dosyasındaki `event_check` ölçütü tek ve aynı olsun; komut `--expect BOOT=N` ile verilsin, ROM satırlarının "bozuk" sayılması (D5) yüzünden çıkış kodunun 1 olabileceği yazılsın. | DÜZELTİLDİ: README ("5.3 `uart_boot`: kartta deneme") ve bölüm 4 adım 5 aynı ölçütü veriyor: `python tools/event_check.py --port COM9 --seconds 30 --expect BOOT=3`, EN'e tam 3 kez; `beklenen BOOT: 3, gelen: 3  [tamam]`; bozuk listede yalnızca ROM satırları; D5 yüzünden `SONUC : SORUN VAR` / çıkış kodu 1 olabilir. |
| — Tur 2 — | Gemini tur 2 çıktısı yine "G1" diye numaralanmış; yönetici bunu **G3** olarak ele alır. Açık KRİTİK/ÖNEMLİ yok. | |
| C6 / G3 (KÜÇÜK) | DÜZELT (yalnızca yorum): `uart_link.c` türetme yorumu düzeltilsin. Tampon boşken işaretçi ortada kalabildiği için "boş" durumu bölünmüş sayılır ve `2*len + 8` ister; açıklama öğesi kuyruğa sığmayan durumda `len + 11` (= `8 + ALIGN4(len)` + pay) yeter; `2*(len+8)` bütün durumları kapsayan güvenli üst sınırdır. Koşul değişmez. 3. inceleme turu açılmaz; yönetici diff'i okur ve derler. | DÜZELTİLDİ: yalnızca `uart_link.c` başındaki türetme yorumu değişti. (1) "Tampon boş" ayrı durum oldu: ringbuf boşalınca işaretçi ortada kalabilir, fonksiyon S − 28 döndürür ama boşluk kuyruk + baş olarak bölünmüştür → `free >= 2*len + 8` (kaynakta yeniden kontrol edildi: boş tamponda `prvCheckItemFitsDefault` TRUE, açıklama `pucAcquire`'a yazılır, sonra en büyük bitişik parça >= (S − 20)/2). (2) Açıklama kuyruğa sığmayan durum `free >= 8 + ALIGN4(len)` (<= `len + 11`) oldu. (3) Son cümle: "en sıkı gerçek koşul boş tampon (2*len + 8); seçilen `2*(len+8)` bütün durumları kapsayan güvenli üst sınır, 8 B pay". Koşul ve kod değişmedi; uart_boot ve ana firmware derlemeleri bölüm 4'te. |

## 8. Ekip onayı bekleyen kararlar

- D1 (yönetici): `imu_id` bu bring-up'ta `0` → satırda `0x00` (kullanıcı isteği). Protokolde `0x00` geçerli
  biçimdir ama "IMU okunamadı" anlamı `NONE`'dur; 5.5 `imu_raw`'dan sonra gerçek WHO_AM_I yazılır.
- D2 (yönetici): `drivers` bileşeni `core`'a bağlanır (`REQUIRES core`), yalnızca `app_config.h` sabitleri ve
  `frame_codec` adları için. AGENTS.md bağımlılık kuralı: "app → services → core + drivers"; drivers → core
  yönü yazılı değil ama aşağı doğru ve döngü oluşturmuyor.
  - Güncelleme (düzeltme turu, C2): bağ `PRIV_REQUIRES core` oldu ve yalnızca `drivers/*.c` içindeki
    `app_config.h` sabitleri için; drivers `frame_codec`'i kullanmıyor (onu `bringup/uart_boot/main` kendi
    `REQUIRES core`'u ile kullanıyor). Genel başlıklar core başlığı içermediği için core'un include yolu
    drivers kullanıcılarına yayılmaz; core yine de derlenir (blink_idf dahil).
- D3 (Ece seçti, 2026-12-08): ESP-IDF konsolu UART0'da kalır (varsayılan `CONFIG_ESP_CONSOLE_UART_DEFAULT`);
  log seviyesi NONE, kodda `printf` yok. Çöküşte panik çıktısı porta düşebilir; alıcı atlar, ardından
  `BOOT,…,PANIC` gelir. `CONFIG_ESP_CONSOLE_NONE` kullanılmaz.
- D4 (yönetici): `uart_link` açılışta ilk satırdan önce tek `\n` gönderir (ROM metninin son satırı yarım
  kalsa bile `BOOT` satır başında başlar). Boş satırı `pdproto` / `event_check` zaten atlıyor.
- D5 (yönetici): ESP32'nin ROM açılış metni yazılımla kapatılamaz; eFuse yakılmaz. Not: `event_check`
  tanımadığı satırı bozuk sayıyor, `protocol.md` ise "atlar" diyor; canlı kartta ROM satırları `event_check`'te
  bozuk görünecek. Bu ayrı bir `tools` görevinde ele alınmalı (bu görevde `tools/*.py`'a dokunulmaz).
- D6 (firmware-dev): `uart_link.c` içinde `UART_LINK_TX_OVERHEAD 32` (byte) adlı sabit: satır ancak TX
  tamponunda `len + 32` B yer varsa yazılır. ESP-IDF v5.5.6 `uart_write_bytes` her çağrıda tampona açıklama
  öğesi + veri öğesi koyar (~23 B ek yer) ve yer yoksa içeride bekler; pay beklemeyi önler. Sayı ESP-IDF'in iç
  düzenine bağlı, ayar değeri değil; bu yüzden `app_config.h`'e değil sürücüye kondu (AGENTS.md "sabitler
  app_config.h'te" kuralına istisna). ESP-IDF sürümü değişirse yeniden bakılmalı.
  - Güncelleme (düzeltme turu, C1): yukarıdaki "~23 B" gerekçesi yanlıştı ve `+32` pay her durumda beklemeyi
    önlemiyordu. ESP-IDF v5.5.6'da `uart_get_tx_buffer_free_size` açıklama öğesinin 20 B'ını ve her parçanın
    8 B başlığını zaten düşer, ama NOSPLIT halka tamponda boşluk ikiye bölündüğünde iki parçanın **toplamını**
    döndürür; `uart_tx_all` ise veriyi en büyük **bitişik** boşluk kadar parçalarla koyar ve yer kalmazsa
    meşgul döngüde bekler. Yeni koşul kaynaktan türetildi: `free_bytes >= 2 * (len + UART_LINK_RB_ITEM_HDR)`,
    `UART_LINK_RB_ITEM_HDR 8` (byte, ringbuf `ItemHeader_t`). Bu, açıklama öğesi kuyrukta da başta da olsa
    satırın tek parça olarak bitişik boşluğa sığmasını garanti eder (türetme `uart_link.c` başındaki yorumda).
    `len <= 64` için en çok 144 B ister. `UART_LINK_TX_OVERHEAD` kaldırıldı. Kartta doğrulanmadı; tıkanıklık
    altındaki davranış 5.10 `stream` bring-up'ında görülecek.
- D7 (firmware-dev, düzeltme turu C4): AGENTS.md kural 4 ("sabitler `app_config.h`'te, `PD_` önekli")
  istisnası: (a) yalnızca o bring-up'a özel sabitler bring-up'ın `main.c` başında adlı ve birimli durur
  (`BOOT_IMU_ID_PLACEHOLDER` (D1), `RESTART_CMD`, `RX_POLL_MS`; `bringup/README.md`'deki kuralla aynı);
  (b) ESP-IDF API parametrelerine ya da iç düzenine bağlı, ayar değeri olmayan sabitler sürücünün `.c`
  dosyasında adlı durur (`uart_link.c`: `UART_LINK_RB_ITEM_HDR` (D6), `UART_LINK_EVENT_QUEUE_LEN`,
  `UART_LINK_INTR_FLAGS`, `UART_LINK_NO_WAIT`, `UART_LINK_READ_ONE`). Ürün davranışını ayarlayan her sayı
  yine `app_config.h`'e girer.

## 9. Sonuç

- Son doğrulama (yönetici, C6/G3 yorum düzeltmesinden sonra):
  - `tools\idf.ps1 -C bringup\uart_boot build` → "Project build complete", çıkış 0, uyarı yok
  - `tools\idf.ps1 -C bringup\blink_idf build` → çıkış 0, uyarı yok
  - `tools\idf.ps1 build` (ana firmware) → çıkış 0, uyarı yok
  - `ctest --test-dir build_host` → 11/11 geçti; `python -m unittest discover tools/tests` → Ran 41 tests, OK
  - C6/G3 düzeltmesinde `uart_link.c`'de yalnızca yorum satırları değişti (yönetici diff'i okudu)
- İnceleme: 2 tur. Tur 1: Claude 1 ÖNEMLİ + 4 KÜÇÜK, Gemini 2 ÖNEMLİ → hepsi düzeltildi.
  Tur 2: Claude ve Gemini aynı yorum hatasını buldu (C6/G3, KÜÇÜK) → düzeltildi, 3. tur açılmadı.
- Kart testi (5.3 bitti kriteri): GEÇTİ (kullanıcı, COM9) → `docs/test_records/2026-12-08_uart_boot.txt`.
  Açılış ve EN = `BOOT,0.1.0,POWERON,0x00`, `r` = `SW`, ESP-IDF log satırı yok; `event_check --expect BOOT=3` tamam
  (bozuk satırlar yalnızca ROM metni, D5). Not: `SW` satırı yapıştırılan çıktıda yok, kullanıcı gözlemi olarak kaydedildi.
- Commit: kullanıcı onayıyla (2026-12-08), dal `bringup/uart_boot`.
- Özet: `drivers/`'a ilk gerçek sürücüler (`uart_link`, `sysinfo`) girdi; `bringup/uart_boot` açılışta
  `line_boot` ile BOOT satırı gönderiyor, `r` ile SW reset deniyor. Bootloader ve uygulama log'u NONE, konsol UART0'da.

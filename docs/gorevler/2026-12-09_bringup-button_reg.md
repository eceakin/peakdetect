# Görev: bringup/button_reg (yol haritası 5.7) – register seviyesinde buton sürücüsü

**Durum:** BİTTİ · **Seviye:** HIZLI (reviewer yok, kullanıcı inceler) · **Dal:** `bringup/button_reg` · **Açılış:** 2026-12-09 · **Uygulayıcı:** firmware-dev

## 1. İstek

drivers/ içinde register seviyesinde button sürücüsü (ESP-IDF gpio_* API'si yok). Pin board_pins.h'ten
(PD_PIN_BUTTON = GPIO4, basınca GND'ye çekiliyor). Dahili pull-up açık. DİKKAT: GPIO4 bir RTC pini (TOUCH0);
5.2'de GPIO2'de görüldüğü gibi çekme direnci IO_MUX'tan değil RTCIO register'larından sürülüyor olabilir,
ESP-IDF v5.5.6 kaynağından doğrula ve pull-up'ın gerçekten açıldığını register dökümüyle göster. Her iki kenarda
kesme (GPIO_PIN4_REG INT_TYPE); kaynak esp_intr_alloc ile bağlanabilir. ISR yalnızca sayacı artırır ve kenarın
zamanını (esp_timer_get_time) küçük bir halka tampona yazar.

bringup/button_reg ("# " önekli): açılışta register dökümü + "# REG CHECK". Her basış-bırakma grubundan sonra
(son kenardan 200 ms sessizlik) bir satır: gruptaki kenar sayısı ve ilk–son kenar arası süre (µs, zıplama
süresi). Süreler 30 ms'lik debounce seçiminin (PD_DEBOUNCE_SAMPLES) kanıtı.

Bitti: 20 basışta en az birinde sayaç 2'den fazla artıyor; en uzun zıplama süresi raporlanıyor ve 30 ms'nin
altında olup olmadığı yazılıyor. Karta yükleme ve monitör kullanıcıda; çıktı docs/test_records/'a, README 5.7.

## 3. Plan

1. `drivers/include/button.h` + `drivers/button.c`: GPIO4 giriş (IO_MUX MCU_SEL=GPIO, FUN_IE=1, ENABLE_W1TC),
   pull-up: ESP-IDF v5.5.6'da GPIO4 için çekme dirençleri `RTC_IO_TOUCH_PAD0_REG` (RDE/RUE) üzerinden mi
   sürülüyor (`gpio_ll`/`rtc_io_ll`, `rtc_io_desc`) kaynakta doğrulanır; doğru register'a yazılır. RTC mux
   (`MUX_SEL`) digital GPIO'da kalır.
2. Kesme: `GPIO_PIN4_REG` INT_TYPE = 3 (her iki kenar), INT_ENA = PRO/APP CPU (görevin çekirdeği);
   `esp_intr_alloc(ETS_GPIO_INTR_SOURCE, ESP_INTR_FLAG_IRAM, ...)`; ISR IRAM'de: `GPIO_STATUS_W1TC` ile yalnızca
   bit 4 temizlenir, sayaç++ ve halka tampona `esp_timer_get_time()` (+ seviye). Beklemesiz okuma API'si
   (sayaç, tampon) çok-üreten/tek-tüketen, kritik bölge ile. ISR'de başka iş yok. GPIO kesme kaynağı ileride
   başka pinlerle paylaşılabilir; sürücü yalnızca kendi bitine bakar.
3. Sabitler: halka tampon boyu ve gruplama sessizliği bring-up'a özel (main.c); ürün debounce'u zaten
   `PD_DEBOUNCE_SAMPLES` (değişmez).
4. `bringup/button_reg/`: `# REG` dökümü (IO_MUX PIN4, RTCIO TOUCH_PAD0, GPIO_PIN4, ENABLE, IN seviyesi) +
   `# REG CHECK=OK/FAIL`; grup satırı `# BTN <n> EDGES=<k> SPAN_US=<t>`; her grupta `MAX_SPAN_US` ve
   `<30ms` durumu, 20 grupta özet `# BTN CHECK BOUNCE_SEEN=... MAX_SPAN_US=... UNDER_30MS=...`.
   FREERTOS_HZ=1000, log NONE.
5. Doğrulama: bring-up derlemesi + `drivers/` değiştiği için ana firmware ve host testleri.

## 4. Uygulama (uygulayıcı)

**Uygulayıcı:** firmware-dev · **Tarih:** 2026-12-09

### Değişen / eklenen dosyalar

| Dosya | Ne |
|---|---|
| `firmware/components/drivers/include/button.h` (yeni) | API: `button_init`, `button_is_pressed`, `button_edge_count`, `button_dropped_count`, `button_read_edges`, `button_read_regs`, `button_reg_check`; `button_edge_t` (t_us, level), `button_regs_t` |
| `firmware/components/drivers/button.c` (yeni) | Register seviyesinde sürücü; `gpio_*`/`rtc_gpio_*` API'si yok. Dosya başında kaynak gerekçesi (aşağıda) |
| `firmware/components/drivers/CMakeLists.txt` | `button.c` eklendi; `PRIV_REQUIRES`'a `esp_timer` (ISR'de `esp_timer_get_time`) |
| `firmware/components/core/include/app_config.h` | **Yalnızca ekleme:** `PD_BUTTON_EDGE_BUF_LEN 128` + 2'nin kuvveti `#error` kontrolü. Var olan satır değişmedi, `PD_DEBOUNCE_SAMPLES` değişmedi |
| `bringup/button_reg/` (yeni) | `CMakeLists.txt`, `sdkconfig.defaults` (4 MB, log NONE, `FREERTOS_HZ=1000`), `main/CMakeLists.txt` (`REQUIRES drivers core esp_timer`), `main/main.c` |
| `bringup/README.md` | "Port yalnızca protokol satırlarını taşır" altına 5.7 istisna maddesi; tabloda 5.7 = "Kod hazır, kart testi bekliyor"; "5.7 `button_reg`: kartta deneme" bölümü (beklenen çıktı, adımlar, bitti kriteri) |

`board_pins.h`'e dokunulmadı (`PD_PIN_BUTTON`, `PD_BUTTON_PRESSED_LEVEL` zaten vardı).

### GPIO4 pull-up: IO_MUX mı RTCIO mu? (ESP-IDF v5.5.6 kaynağı, `C:\esp\v5.5.6\esp-idf\components\`)

Sonuç: **RTCIO.** GPIO4'ün çekme dirençleri `RTC_IO_TOUCH_PAD0_REG`'deki RUE (bit 27) / RDE (bit 28)
bitlerinden sürülür; IO_MUX'taki `FUN_PU`/`FUN_PD` bu pinde kullanılmaz. Ayrıca **RDE açılışta 1'dir**:
pin reset sonrası pull-down'dadır, yalnızca RUE'yu açmak yetmez, RDE de temizlenmelidir.

| Kaynak satırı | Ne söylüyor |
|---|---|
| `soc/esp32/include/soc/soc_caps.h:177-179` | `SOC_GPIO_SUPPORT_RTC_INDEPENDENT` ESP32'de tanımlı değil: "On ESP32 those PADs which have RTC functions must set pullup/down/capability via RTC register." |
| `esp_driver_gpio/src/gpio.c:83-97` (`gpio_pullup_en`) | `if (!rtc_gpio_is_valid_gpio(n) \|\| SOC_GPIO_SUPPORT_RTC_INDEPENDENT)` → IO_MUX (`gpio_hal_pullup_en`); değilse `rtc_gpio_pullup_en(n)`. GPIO4 RTC pini → RTCIO yolu |
| `soc/esp32/rtc_io_periph.c:15` | `rtc_io_num_map[4] = RTCIO_GPIO4_CHANNEL` (`rtc_io_channel.h:41`: = 10) |
| `soc/esp32/rtc_io_periph.c:66` | `rtc_io_desc[10] = {RTC_IO_TOUCH_PAD0_REG, RTC_IO_TOUCH_PAD0_MUX_SEL_M, …, pullup RTC_IO_TOUCH_PAD0_RUE_M, pulldown RTC_IO_TOUCH_PAD0_RDE_M, …}` // 4 |
| `esp_driver_gpio/src/rtc_io.c:147-155` → `hal/esp32/include/hal/rtc_io_ll.h:174-179` | `rtcio_ll_pullup_enable`: `SET_PERI_REG_MASK(rtc_io_desc[ch].reg, rtc_io_desc[ch].pullup)` |
| `soc/esp32/register/soc/rtc_io_reg.h:1108-1119` | `RTC_IO_TOUCH_PAD0_RDE` bit 28 "default: 1'd1" (pull-down), `RUE` bit 27 "default: 1'd0" |
| `rtc_io_reg.h:1144-1149`, `1180-1185` | `MUX_SEL` bit 19 (0 = pad dijital GPIO'da), `TO_GPIO` bit 12 ("0 is available GPIO4") |
| `hal/esp32/include/hal/rtc_io_ll.h:57-65` | dijital yol = `MUX_SEL` temizlenir (`rtc_gpio_deinit`'in yaptığı) |
| `esp_driver_gpio/src/gpio.c:206-210` → `gpio_ll.h:363-366` | giriş etkinliği RTC pininde de IO_MUX `FUN_IE` |
| `hal/esp32/include/hal/gpio_ll.h:39-41`, `323-330` | `GPIO_PINn.INT_ENA` alanında bit 0 = APP CPU, bit 2 = PRO CPU |
| `esp_timer/src/esp_timer_impl_lac.c:126,131` + `esp_timer/Kconfig` `ESP_TIMER_IN_IRAM` (default y) | `esp_timer_get_time` = `esp_timer_impl_get_time` takma adı, IRAM'de: IRAM ISR'den çağrılabilir |

Sürücünün yazdığı: `TOUCH_PAD0`: `MUX_SEL = TO_GPIO = RDE = 0`, `RUE = 1`; IO_MUX: `FUN_PU = FUN_PD = 0`,
`FUN_IE = 1`, `MCU_SEL = 2`. Pull-up'ın gerçekten çektiğinin kanıtı bring-up dökümünde: `# REG
RTC_TOUCH_PAD0=… RUE=1 RDE=0 MUX=0`, `# REG GPIO_IN=… b4=1` ve `# BTN LEVEL=1 RELEASED` (kartta harici
pull-up yok; RDE açılışta 1 olduğu için sürücü çalışmasaydı bırakılmış pin 0 okunurdu).

### Sürücü (`button.c`) özeti

- `button_init()` sırası: `GPIO_PIN4` INT_ENA/WAKEUP = 0, INT_TYPE = 0 → `GPIO_ENABLE_W1TC` bit 4 →
  RTCIO pad (yukarıda) → IO_MUX → sayaç/tampon sıfırla → `esp_intr_alloc(ETS_GPIO_INTR_SOURCE,
  ESP_INTR_FLAG_IRAM, …)` (çağıranın çekirdeğine) → `INT_TYPE = 3` → `GPIO_STATUS_W1TC` bit 4 →
  `INT_ENA` = çağıranın çekirdeğinin biti (core 1 → `0x01` APP CPU, core 0 → `0x04` PRO CPU).
  INT_TYPE pull-up ayarından ve `esp_intr_alloc`'tan sonra kurulur: açılıştaki pull-down → pull-up
  geçişi sahte kenar sayılmaz.
- ISR (`IRAM_ATTR`): `GPIO_STATUS_REG` bit 4 değilse döner (başka pinin bayrağına dokunmaz); bit 4'ü
  W1TC ile **önce** temizler (işlem sırasında gelen kenar bayrağı yeniden kurar), `esp_timer_get_time()`
  ve `GPIO_IN` bit 4'ü okur, spinlock içinde sayaç++ ve halka tampona yazar (doluysa `dropped`++).
  Başka iş yok, bekleme yok.
- Tüketici: `button_read_edges()` aynı spinlock ile en eskiden başlayarak boşaltır (tek üreten / tek
  tüketen). `button_reg_check()`: IO_MUX, TOUCH_PAD0, GPIO_PIN4 (INT_TYPE = 3, INT_ENA = bağlı çekirdek,
  WAKEUP = 0), ENABLE bit 4 = 0. Pin seviyesi kontrol edilmez.
- Sabitler: pin/seviye `board_pins.h`, tampon boyu `app_config.h`; register alan değerleri (INT_TYPE 3,
  INT_ENA bitleri) dosyada adlandırılmış ve TRM/`gpio_ll.h` kaynaklı. `_Static_assert(PD_PIN_BUTTON == 4)`:
  `TOUCH_PAD0` register'ı GPIO4'e özgü.

### Bring-up (`bringup/button_reg/main/main.c`)

- Görev çekirdek 1'de (APP CPU, öneri Bölüm 13), öncelik 5; `button_init` oradan çağrılır.
- Döküm: `# BTN INIT`, `# BTN CFG …`, `# REG IO_MUX_GPIO4 / RTC_TOUCH_PAD0 / GPIO_PIN4 / GPIO_ENABLE /
  GPIO_IN`, `# REG CHECK=OK/FAIL`, `# BTN LEVEL=…`.
- Her 10 ms tampon boşaltılır (önce `now` okunur, sonra tampon: ISR aynı çekirdekte olduğundan `now`'dan
  önceki her kenar tampondadır). İlk kenar grup açar, son kenardan 200 ms sessizlik kapatır.
- Grup satırları: `# BTN <n> <P|R|T> EDGES=<k> SPAN_US=<µs>` ve `# BTN MAX_US=<µs> LT30=<0|1>
  DROP=<n> TOTAL=<toplam kenar>`. Tür, gruptan önceki ve sonraki kararlı seviyeden: P basış, R bırakma,
  T aynı seviyeye dönüş. T'nin süresi basılı tutmayı da içerdiğinden zıplama istatistiğine girmez (D6).
- Her 20 grupta: `# BTN CHECK BOUNCE_SEEN=<0|1> MAX_SPAN_US=<µs> UNDER_30MS=<0|1|NA>` ve `# BTN SUM
  GROUPS PR TAPS DROP`. 30 ms eşiği `PD_DEBOUNCE_SAMPLES × PD_TICK_MS`'ten türetilir. Bütün satırlar
  ≤ 64 byte (`PD_LINE_MAX`), en uzun durumda (32 bit sayılar) bile.

### Doğrulama (komut → sonuç)

- `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\button_reg build` →
  `Project build complete`, `button_reg.bin` 0x27410 byte; `button.c` ve `main.c` için uyarı yok
  (bayraklar `compile_commands.json`'dan: `-Wall -Werror=all … -Wextra`).
- `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 build` → `Project build complete`,
  `firmware.bin` 0x27a00 byte, uyarı yok.
- `cmake --build build_host` + `ctest --test-dir build_host --output-on-failure` (normal PowerShell,
  ESP-IDF ortamı yok) → 12/12 geçti (`app_config.h`'e ekleme yapıldığı için).
- `python -m unittest discover tools/tests` → 57 test, OK.
- Karta yükleme yapılmadı, commit atılmadı.

### Açık sorular / kart gerektiren adımlar

Ayrıntılı hâli `bringup/README.md` → "5.7 `button_reg`: kartta deneme". Kısaca (port COM9):

1. `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\button_reg -p COM9 flash`
2. `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\button_reg -p COM9 monitor`
   (kullanıcının terminalinde; çıkış Ctrl + ]).
3. Açılışta butona dokunmadan: `# BTN INIT ESP_OK`, `# REG RTC_TOUCH_PAD0=… RUE=1 RDE=0 MUX=0`,
   `# REG IO_MUX_GPIO4=0x00002A00 MCU_SEL=2 IE=1 PU=0 PD=0` (FUN_DRV farklıysa değer değişebilir),
   `# REG GPIO_PIN4=0x00002180 INT_TYPE=3 INT_ENA=0x01 CORE=1`, `# REG GPIO_ENABLE … b4=0`,
   `# REG GPIO_IN … b4=1`, `# REG CHECK=OK`, `# BTN LEVEL=1 RELEASED`.
   → Bitti: CHECK=OK ve b4=1 (pull-up kanıtı).
4. 20 basış: her basışta ~0.5 s basılı tut, bıraktıktan sonra ~0.5 s bekle (basış ve bırakma ayrı
   gruplara düşsün). Her basışta bir `P`, her bırakmada bir `R` satırı. 40 grup = iki `# BTN CHECK`.
   → Bitti: `BOUNCE_SEEN=1` (en az bir P/R grubunda `EDGES` > 1), `MAX_SPAN_US` ve `UNDER_30MS` yazılı.
   `UNDER_30MS=0` ya da `BOUNCE_SEEN=0` çıkarsa değer olduğu gibi kaydedilir (debounce değişikliği
   ekip kararı).
5. İsteğe bağlı: açılışta butonu basılı tut → `# BTN LEVEL=0 PRESSED`, CHECK yine OK.
6. Monitör çıktısı + gözlem → `docs/test_records/2026-12-09_button_reg.txt` (ya da test günü).

Gözlem (değişiklik yapılmadı): aynı ESP32 kuralı 5.2'deki LED pinleri için de geçerli. GPIO2 (TOUCH_PAD2),
25/26 (PDAC1/2), 27 (TOUCH_PAD7) RTC pinleridir; `led.c` IO_MUX `FUN_PD`'yi temizliyor ama RTCIO'daki
RDE'ye dokunmuyor. Push-pull çıkışta ~45 kΩ'luk açık pull-down işlevi bozmaz (5.2 kartta geçti), yalnızca
yüksekte ~70 µA (3.3 V, 45 kΩ) fazladan akım demektir. İstenirse ayrı bir küçük işte `led.c` RTCIO RDE'yi de
temizleyebilir.

## 8. Ekip onayı bekleyen kararlar

| # | Karar | Öneri belgesinde | Gerekçe |
|---|---|---|---|
| D1 | GPIO4 pull-up `RTC_IO_TOUCH_PAD0_REG` RUE = 1 ve RDE = 0 ile; IO_MUX `FUN_PU`/`FUN_PD` = 0 | Bölüm 13 tablo: "GPIO4: FUN_IE = 1, FUN_WPU = 1 (pull-up)" (IO_MUX) | ESP32'de RTC pinlerinin çekmesi RTCIO'dan (bölüm 4 kaynak tablosu); RDE açılışta 1. Öneri tablosundaki "FUN_WPU" satırı "RTC_IO_TOUCH_PAD0_REG.RUE = 1, RDE = 0" olarak düzeltilmeli |
| D2 | `INT_TYPE = 3` (her iki kenar) | Bölüm 13: "INT_TYPE = 2 (falling edge)" | Görev isteği: zıplamayı iki kenarda ölçmek. Ürün sürücüsünde (6.1 `button_handler`) her iki kenar mı kalsın (bırakmayı da hızlı yakalar) yoksa 2'ye mi dönülsün, ekip kararı; şimdilik sürücüde sabit 3 |
| D3 | `INT_ENA` = `button_init`'i çağıran görevin çekirdeği (`esp_intr_alloc` de o çekirdeğe bağlar) | Bölüm 13: "INT_ENA = APP CPU" | Kesme ile CPU bağlantısı aynı çekirdekte olmalı. Bring-up çekirdek 1'den çağırır → APP CPU, öneriyle aynı. Ürün firmware'inde de çekirdek 1'deki görevden çağrılmalı |
| D4 | ISR bayrak yerine sayaç + halka tampona (zaman damgası, seviye) yazar; tampon boyu `PD_BUTTON_EDGE_BUF_LEN = 128` `app_config.h`'te | Bölüm 11/13: "GPIO4 ISR sets a flag"; plan madde 3: tampon boyu main.c'de | ISR yine beklemez ve kısa kalır (görev isteği). Tampon sürücüde durduğu için boyu main.c'de olamaz; `app_config.h`'e yalnızca ekleme yapıldı |
| D5 | `esp_intr_alloc(ETS_GPIO_INTR_SOURCE, ESP_INTR_FLAG_IRAM)`, `ESP_INTR_FLAG_SHARED` yok | Bölüm 13'te yok | GPIO kaynağı tek; şu an başka GPIO kesmesi yok. İleride başka bir pin ya da ESP-IDF `gpio_install_isr_service` gerekirse tek dağıtıcı ISR'e geçilir |
| D6 | Bring-up grup türü P/R/T; T (200 ms'den kısa dokunuş) zıplama istatistiğine girmez; denemede ~0.5 s basılı tutma | Görev bölüm 1: "her basış-bırakma grubu" | Kısa dokunuşta basış ve bırakma tek gruba düşer, SPAN basılı tutma süresini de içerir ve zıplama ölçümü olmaz |

### Ekip kararları (kullanıcı, 2026-12-09)

- D1: **Onay.** Raporda öneri belgesinin Bölüm 13 satırı RTCIO (TOUCH_PAD0 RUE = 1, RDE = 0) olarak düzeltilecek.
- D2: **Ürün sürücüsünde de her iki kenar kalır.** Kısa/uzun basış için bırakma da gerekli; debounce 200 Hz seviye
  örneklemesiyle (`PD_DEBOUNCE_SAMPLES`) yapılır.
- D3: değişiklik yok (öneriyle aynı).
- D4: **Onay, yalnızca bring-up için.** Ürün ISR'ı yalnızca bayrak kaldıracak; `PD_BUTTON_EDGE_BUF_LEN` yorumuna
  bring-up'a özel olduğu yazıldı.
- D5, D6: **Onay.**
- Yan bulgu (not olarak kalır): LED pinleri (GPIO2, 25, 26, 27) RTC pini; `led.c` RDE'yi temizlemiyor, açılıştaki
  pull-down açık kalıyor (çıkışı bozmuyor, yüksekte ~70 µA).

## 9. Sonuç

- İnceleme: kullanıcı isteğiyle `reviewer` çağrılmadı; ekip inceledi.
- Son doğrulama (yönetici): `idf.ps1 -C bringup\button_reg build` → Project build complete, uyarı yok;
  `idf.ps1 build` → Project build complete; `ctest --test-dir build_host` → 12/12 geçti.
- Kart testi (2026-12-09, COM9): REG CHECK=OK (RUE=1 RDE=0, INT_TYPE=3, GPIO_IN b4=1); 48 grup;
  zıplama 2 bırakmada (3 kenar/266 µs, 2 kenar/272 µs); `BOUNCE_SEEN=1 MAX_SPAN_US=272 UNDER_30MS=1` → GEÇTİ.
  Kayıt: `docs/test_records/2026-12-09_button_reg.txt`.

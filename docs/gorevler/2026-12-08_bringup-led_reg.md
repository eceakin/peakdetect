# Görev: 5.2 led_reg – register seviyesinde LED sürücüsü

**Durum:** BİTTİ · **Seviye:** HIZLI · **Dal:** `bringup/led_reg` · **Açılış:** 2026-12-08 · **Uygulayıcı:** firmware-dev

## 1. İstek

> hızlı bringup/led_reg (yol haritası 5.2): drivers/ içinde register seviyesinde led sürücüsü yaz
> (ESP-IDF gpio_* API'si yok; IO_MUX ile GPIO fonksiyonu, GPIO_ENABLE_W1TS, GPIO_OUT_W1TS/W1TC).
> Pinler board_pins.h'ten: 25/26/27 ve hata LED'i 2 (harici sarı). bringup/led_reg programı açılışta
> ilgili register'ları okuyup yazdırsın ve dört LED'i sırayla yaksın. Bitti kriteri: dört LED sırayla
> yanıyor, ENABLE register'ında 2, 25, 26, 27. bitler 1. Register dökümü protokolde olmayan bir satır;
> nasıl yazdıracağına karar vermeden önce bana sor, protocol.md'yi değiştirme. Karta yükleme ve
> monitör bende; çıktıyı yapıştırınca docs/test_records/'a kaydet ve bringup/README.md'deki durum
> tablosunu güncelle.

## 3. Plan

1. `firmware/components/drivers/`: yeni `led.c` + `include/led.h`. Register seviyesinde
   (`soc/gpio_reg.h`, `soc/io_mux_reg.h`, `REG_WRITE`/`REG_READ`/`PIN_FUNC_SELECT` gibi düşük seviye
   makrolar serbest; `driver/gpio.h` ve `gpio_*` API'si **yok**):
   - `led_init()`: dört pin için IO_MUX'ta GPIO fonksiyonunu seç (MCU_SEL = 2 / `PIN_FUNC_GPIO`),
     GPIO matrisinde çıkışı basit GPIO çıkışına bağla (`GPIO_FUNCn_OUT_SEL_CFG` = 256 gerekiyorsa),
     `GPIO_ENABLE_W1TS` ile çıkış yap, `GPIO_OUT_W1TC` ile söndür (`PD_LED_ON_LEVEL`'e göre).
   - `led_set(led_id, bool on)`: `GPIO_OUT_W1TS` / `GPIO_OUT_W1TC` (aktif seviye `PD_LED_ON_LEVEL`).
   - `led_read_regs(...)`: döküm için GPIO_ENABLE, GPIO_OUT ve dört pinin IO_MUX register'ını okuyup
     döndürür (biçimlendirme yapmaz).
   - Pinler yalnızca `board_pins.h`'ten; `board_pins.h` değişmez. Sürücüde `printf` yok.
2. `bringup/led_reg/` (`main.c`, `CMakeLists.txt`, `sdkconfig.defaults`; 5.3 `uart_boot` yapısıyla aynı,
   log seviyeleri NONE). Açılışta `uart_link` ile `BOOT` satırı (5.3'teki gibi), ardından register dökümü,
   sonra dört LED sırayla (WEB 25 → ICE 26 → FIRE 27 → ERR 2), sürekli döngü. Adım süresi `main.c` başında
   adlandırılmış, birimli bring-up sabiti.
3. **Döküm satırı biçimi (kullanıcı kararı, 2026-12-08):** satırlar `#` önekiyle başlar ve porta
   `uart_link` ile yazılır; biçimlendirme yalnızca `bringup/led_reg/main.c`'de. Örnek:
   ```
   # REG GPIO_ENABLE=0x0E000004 b2=1 b25=1 b26=1 b27=1
   # REG GPIO_OUT=0x00000000
   # REG IO_MUX_GPIO25=0x00002B00 MCU_SEL=2
   # LED WEB (25) ON
   ```
   `docs/protocol.md` değişmez. `event_check` bu satırları bozuk sayar; 5.2'de event_check kullanılmaz.
   `bringup/README.md`'ye bu bring-up için istisna notu girer ("port yalnızca protokol satırı" kuralı).
4. `bringup/README.md`: 5.2 bölümü (komutlar, beklenen çıktı, bitti kriteri) ve `#` istisnası. Durum
   tablosu kart çıktısı gelince yönetici tarafından güncellenir.
5. Doğrulama: `tools\idf.ps1 -C bringup\led_reg build`; `drivers/` değiştiği için ana firmware
   `tools\idf.ps1 build` ve host testleri. Karta yükleme ve monitör kullanıcıda.

Onay: HIZLI seviye; döküm biçimi kullanıcı tarafından seçildi (2026-12-08).

## 4. Uygulama (uygulayıcı)

### Değişen dosyalar

- Yeni: `firmware/components/drivers/include/led.h`, `firmware/components/drivers/led.c`
  (`led_init`, `led_set`, `led_pin`, `led_name`, `led_read_regs`; `led_id_t` = WEB/ICE/FIRE/ERR,
  `led_regs_t` ham register değerleri).
- Değişti: `firmware/components/drivers/CMakeLists.txt` (`led.c` eklendi, `PRIV_REQUIRES`'a `soc`).
- Yeni: `bringup/led_reg/CMakeLists.txt`, `bringup/led_reg/sdkconfig.defaults`,
  `bringup/led_reg/main/CMakeLists.txt` (`REQUIRES drivers core`), `bringup/led_reg/main/main.c`.
- Değişti: `bringup/README.md`: "Port yalnızca protokol satırlarını taşır" bölümüne 5.2 `#`
  istisnası, yeni "5.2 `led_reg`: kartta deneme" bölümü (komutlar, beklenen çıktı, bitti kriteri).
  Durum tablosuna dokunulmadı.
- Dokunulmayanlar: `docs/protocol.md`, `board_pins.h`, `app_config.h`, core.

### Verilen kararlar

- **F1 – Register sırası (`led_init`, pin başına):** (1) `GPIO_OUT_W1TC` ile sönük seviye (çıkış açılınca
  kısa yanma olmasın), (2) `GPIO_FUNCn_OUT_SEL_CFG = SIG_GPIO_OUT_IDX (256)`, OEN_SEL = 0 / ters çevirme
  yok, (3) `GPIO_PINn.PAD_DRIVER = 0` (push-pull), (4) IO_MUX'ta `FUN_PU`, `FUN_PD`, `FUN_IE` = 0 ve
  `PIN_FUNC_SELECT(..., PIN_FUNC_GPIO)` (MCU_SEL = 2), (5) `GPIO_ENABLE_W1TS`. Sürüş gücü FUN_DRV
  varsayılanında (2) bırakıldı. Aktif seviye `PD_LED_ON_LEVEL`'e göre (`_Static_assert` 0/1).
- **F2 – Doğrulama, ESP-IDF v5.5.6 kaynağından:**
  - `soc/esp32/register/soc/io_mux_reg.h`: `MCU_SEL` bit 14:12 (`MCU_SEL_S 12`), `PIN_FUNC_GPIO 2`,
    `FUNC_GPIO2_GPIO2 = FUNC_GPIO25_GPIO25 = ... = 2`; `FUN_IE` bit 9, `FUN_PU` bit 8, `FUN_PD` bit 7,
    `FUN_DRV` bit 11:10.
  - `soc/esp32/register/soc/gpio_reg.h`: `GPIO_FUNC0_OUT_SEL_CFG_REG` = base + 0x530, pin başına +4;
    `OUT_SEL` bit 8:0, `OEN_SEL` bit 10. `GPIO_PIN0_REG` = base + 0x88, pin başına +4, `PAD_DRIVER` bit 2.
    `soc/gpio_sig_map.h`: `SIG_GPIO_OUT_IDX 256`.
  - `OUT_SEL = 256` gerekli mi: evet; ESP-IDF'in kendi `gpio_output_enable()`'ı
    (`esp_driver_gpio/src/gpio.c`) sırasıyla `gpio_ll_matrix_out_default` (= `REG_WRITE(FUNC0_OUT_SEL_CFG
    + 4n, SIG_GPIO_OUT_IDX)`), `output_enable` (`enable_w1ts`) ve `func_sel(PIN_FUNC_GPIO)` yapar; yorumu
    "otherwise the oe can only be controlled by peripheral". Reset değeri "x" (tanımsız) olarak
    belgelenmiş, bu yüzden açıkça yazıldı.
  - GPIO numarası → IO_MUX adresi `soc/gpio_periph.h`'teki `GPIO_PIN_MUX_REG[]` tablosundan
    (IO_MUX sırası GPIO sırasıyla aynı değil: GPIO2 = +0x40, GPIO25 = +0x24, GPIO26 = +0x28,
    GPIO27 = +0x2C). Yalnızca adres tablosu; `gpio_*` API'si ve `driver/gpio.h` kullanılmadı.
  - **GPIO2 strapping:** açılışta örneklenir (indirme modu için GPIO0 = 0 iken GPIO2 düşük/boşta olmalı).
    Sürücü pini yalnızca uygulama başladıktan sonra çıkış yapar, açılışta dokunmaz. 220 Ω + LED'in GND'ye
    bağlı olması pini yüksek çekmez; strapping'i bozmaz (öneri Bölüm 6 notuyla uyumlu). IO_MUX'ta GPIO2'nin
    açılış pull-down'ı (FUN_PD) çıkış için kapatılır.
  - `GPIO_ENABLE_REG`/`GPIO_OUT_REG` yalnızca GPIO0–31'i kapsar; dört pinin ≤ 31 olduğu
    `_Static_assert` ile derleme zamanında denetlenir.
- **F3 – `led_set` tek yazma:** `GPIO_OUT_W1TS`/`W1TC`; okuma-değiştirme-yazma yok, başka pinleri
  etkilemez, ISR'den de güvenli. `led_init`'teki IO_MUX/PAD_DRIVER yazmaları okuma-değiştirme-yazmadır,
  yalnızca açılışta bir kez çağrılır.
- **F4 – Döküm içeriği (main.c):** plandaki örnek biçim korundu, iki satır türü eklendi:
  `# REG GPIO_FUNCn_OUT_SEL_CFG=0x... OUT_SEL=256` (matris ayarının kanıtı) ve özet
  `# REG CHECK=OK|FAIL` (ENABLE'da dört bit 1, dört pinde MCU_SEL = 2 ve OUT_SEL = 256). LED satırına
  o anki `GPIO_OUT` eklendi: `# LED WEB (25) ON GPIO_OUT=0x02000000` (W1TS'in etkisinin kanıtı).
  ENABLE satırındaki bitler artan pin sırasıyla (b2 b25 b26 b27, örnekle aynı). Hepsi ≤ 64 byte.
- **F5 – Bring-up sabitleri `main.c` başında:** `LED_STEP_MS 500`, `DUMP_LINE_GAP_MS 10` (döküm
  satırları arasında; `uart_link` beklemeyen yazma yer yoksa satırı atar, 64 B ≈ 5.6 ms) ve beklenen
  değer/maske sabitleri. `app_config.h`'e ekleme gerekmedi.
- **F6 – `PRIV_REQUIRES soc`:** `soc` zaten her projede derlenen ortak bileşen; açıkça yazıldı.
  `esp_driver_gpio` istenmedi (`esp_driver_uart` onu dolaylı çekebilir, `led.c` kullanmaz).

### Doğrulama

| Komut | Sonuç |
|---|---|
| `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\led_reg build` | `Project build complete`; derleme log'unda (`bringup/led_reg/build/log/`) `warning` yok |
| `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 build` | `Project build complete`; `warning:`/`error:` satırı yok; `led.c.obj` ana firmware'de de derlendi |
| `cmake --build build_host` + `ctest --test-dir build_host --output-on-failure` | 12/12 geçti (core değişmedi) |

### Açık sorular / kart gerektiren adımlar

Kart adımları (kullanıcı çalıştırır; ajan yüklemez, monitör açmaz):

1. Yükleme: `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\led_reg -p COM9 flash`
   ("Connecting..." takılırsa BOOT tuşunu basılı tutun).
2. Monitör: `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\led_reg -p COM9 monitor`
3. Görülmesi gereken (ROM metninden sonra):
   - `BOOT,0.1.0,POWERON,0x00`
   - `# REG GPIO_ENABLE=0x...  b2=1 b25=1 b26=1 b27=1`
   - `# REG GPIO_OUT=0x...` (2, 25, 26, 27. bitler 0)
   - Dört pin için `# REG IO_MUX_GPIOn=0x00002800 MCU_SEL=2` (beklenen; değer farklı olsa da
     `MCU_SEL=2` yeterli) ve `# REG GPIO_FUNCn_OUT_SEL_CFG=0x00000100 OUT_SEL=256`
   - `# REG CHECK=OK`
   - Sonra 500 ms arayla döngüde: `# LED WEB (25) ON GPIO_OUT=0x02000000`, `# LED ICE (26) ON
     GPIO_OUT=0x04000000`, `# LED FIRE (27) ON GPIO_OUT=0x08000000`, `# LED ERR (2) ON GPIO_OUT=0x00000004`
     (LED dışı bitler 1 olabilir).
   - Porta `I (...)`/`W (...)`/`E (...)` log satırı düşmemeli.
4. Gözle: yeşil → mavi → kırmızı → sarı, her biri ~0.5 s, aynı anda tek LED.
5. EN tuşu: döngü baştan başlar (yeni `BOOT` + döküm); kart normal açılır (GPIO2 strapping'in
   LED'den etkilenmediğinin kanıtı).
6. **Bitti:** 3 ve 4 tutuyor, özellikle `b2=1 b25=1 b26=1 b27=1` ve `CHECK=OK`. Çıktı
   `docs/test_records/2026-12-08_led_reg.txt`'ye.

Açık soru: yok. `CHECK=FAIL` ya da bir LED yanmazsa: ilgili `# REG` satırlarını ve kablolamayı
(LED yönü, direnç) yapıştırın.

## 5. İnceleme – Claude (reviewer)

### Tur 1
Test: `cmake --build build_host` + `ctest --test-dir build_host --output-on-failure` → 12/12 geçti;
`python -m unittest discover tools/tests` → 51 test OK. (Firmware/bring-up derlemesi yöneticide geçti, yeniden
derlenmedi.)

Register doğruluğu ESP-IDF v5.5.6 başlıklarına göre denetlendi: MCU_SEL bit 14:12 ve `PIN_FUNC_GPIO = 2`,
`GPIO_FUNCn_OUT_SEL_CFG` = 256 (OEN_SEL/ters çevirme bitleri de 0 yazılıyor), `PAD_DRIVER` bit 2, W1TS/W1TC tek
yazma, `GPIO_PIN_MUX_REG[]` adresleri, aktif seviye mantığı (`led_init` sönük seviye ve `led_set`) doğru. Init
sırası (önce OUT_W1TC, en son ENABLE_W1TS) yanıp sönmeyi önlüyor. Satır uzunlukları ≤ 53 B < `PD_LINE_MAX`.

- C1 | KÜÇÜK | firmware/components/drivers/led.c:92-94 (ayrıca görev F2 "GPIO2 strapping" maddesi) | ESP32'de
  GPIO2/25/26/27 RTC pad'leridir; bu pad'lerde çekme dirençleri IO_MUX `FUN_PU/FUN_PD`'den değil RTCIO
  register'larından sürülür (ESP-IDF `gpio_pulldown_dis()` RTC pin için `rtc_gpio_pulldown_dis()`'e gider).
  GPIO2'nin açılış pull-down'ı `RTC_IO_TOUCH_PAD2_RDE` (bit 28, varsayılan 1) ile açıktır ve `FUN_PD`
  temizlenince kapanmaz. Push-pull çıkışta işlevsel etkisi yok (yüksekte ~45 kΩ'a küçük akım), ama yorum ve F2'deki
  "pull-down kapatılır" iddiası yanlış. | Yorumu düzeltin ("RTC pad'lerinde çekme RTCIO'dadır; GPIO2 pull-down
  açık kalır, push-pull çıkışı etkilemez") ya da gerçekten kapatmak isteniyorsa `RTC_IO_TOUCH_PAD2_RDE`'yi register
  seviyesinde temizleyin. README 158'deki "FUN_PD sürücü tarafından 0 yapılır" doğru (yalnızca IO_MUX biti), ona dokunmayın.
- C2 | KÜÇÜK | bringup/led_reg/main/main.c:91,109,118 | `CHECK` bitti kriterini (ENABLE'da 2/25/26/27 = 1) ve
  MCU_SEL/OUT_SEL'i doğru sınıyor; ama README ve plan "GPIO_OUT'ta 2, 25, 26, 27. bitler 0" bekliyor ve bu
  `CHECK`'e girmiyor (gözle bakılıyor). Ayrıca `PAD_DRIVER` okunmuyor. | `CHECK`'e init sonrası LED bitlerinin
  sönük seviyede olduğunu ekleyin (aktif seviyeye göre); isteğe bağlı `GPIO_PINn` değerini de `led_regs_t`'ye alın.
- C3 | KÜÇÜK | bringup/README.md:144 | `0x0E00000x` gösterimi kendi açıklamasıyla çelişiyor: `x` tek bir hex hane,
  oysa LED dışı pinler diğer hanelerde de 1 olabilir (yalnızca en düşük hane değil). LED satırları (150-153) da tam
  değer gösteriyor, altındaki not "LED dışı bitler 1 olabilir" diyor. | Görev bölüm 4'teki gibi `0x...` yazın ya da
  "(LED dışı bitler farklı olabilir)" notunu kod bloğundaki satırların yanına koyun.
- C4 | KÜÇÜK | bringup/led_reg/main/main.c:37-41 | `EXPECTED_MCU_SEL`, `EXPECTED_OUT_SEL`, `MCU_SEL_SHIFT`,
  `MCU_SEL_MASK`, `OUT_SEL_MASK` ESP-IDF'te zaten var (`PIN_FUNC_GPIO`, `SIG_GPIO_OUT_IDX`, `MCU_SEL_S`, `MCU_SEL_V`,
  `GPIO_FUNC0_OUT_SEL_V`); elle kopya, sürücünün yazdığı değerle ayrışma riski taşır (`soc` ortak bileşen, main'den
  erişilebilir). | Ya soc makrolarını kullanın ya da beklenen değerleri `led.h`'te sürücüden dışa verin.
- C5 | KÜÇÜK | bringup/led_reg/main/main.c:36 | Yorum 10 ms aralığın 5.6 ms'lik satır süresini aştığını varsayıyor;
  `CONFIG_FREERTOS_HZ=100` ile `pdMS_TO_TICKS(10)` = 1 tick ve `vTaskDelay(1)` 0–10 ms arası bekler, yani garanti
  yok. Pratikte 1024 B TX tamponu (~11 satır × ~60 B) dökümün tamamını aralıksız da alır, satır atılmaz
  (doğrulanmadı, kartta görülecek). | Yorumu "TX tamponu dökümü zaten alır; aralık yalnızca pay" diye düzeltin ya da
  aralıkları kaldırın.

## 7. Karar ve düzeltmeler

| Bulgu | Yönetici kararı | Uygulayıcı yanıtı |
|---|---|---|
| C1–C5 | KÜÇÜK: HIZLI seviyede düzeltilmez, bölüm 8'e not. KRİTİK/ÖNEMLİ bulgu yok, düzeltme turu yok | — |

## 8. Ekip onayı bekleyen kararlar

- **Not (KÜÇÜK bulgular, düzeltilmedi):** C1 GPIO2/25/26/27 RTC pad'i; çekme dirençlerini IO_MUX
  `FUN_PD/PU` değil RTCIO sürer, GPIO2 açılış pull-down'ı açık kalıyor (push-pull çıkışta etkisiz;
  `led.c` yorumu ve F2'deki "pull-down kapatılır" ifadesi yanlış). C2 `CHECK` init sonrası LED
  bitlerinin 0 olmasını ve `PAD_DRIVER`'ı sınamıyor. C3 README'deki `0x0E00000x` gösterimi ve kesin
  `GPIO_OUT` değerleri "LED dışı bitler 1 olabilir" notuyla çelişiyor. C4 `main.c`'de beş soc makrosunun
  elle kopyası. C5 `vTaskDelay(pdMS_TO_TICKS(10))` 100 Hz'de 0–10 ms bekler; "5.6 ms'den uzun" garantisi yok.
- **Döküm ek satırları (F4):** `# REG GPIO_FUNCn_OUT_SEL_CFG=...`, `# REG CHECK=OK|FAIL` ve LED satırı
  sonundaki `GPIO_OUT=...` kullanıcının seçtiği örnek biçime uygulayıcının eklemesi.

- **Register dökümü `#` önekli satır:** 5.2 `led_reg` register dökümünü `#` ile başlayan, protokolde
  olmayan satırlarla `uart_link` üzerinden yazar. "Port yalnızca protokol satırı taşır" kuralına bu
  bring-up için istisna; `event_check` bu satırları bozuk sayar. (Kullanıcı Ece Akın seçti.)

## 9. Sonuç

- Son doğrulama (yönetici): `tools\idf.ps1 -C bringup\led_reg build` → çıkış 0, uyarı yok;
  `tools\idf.ps1 build` → çıkış 0, uyarı yok; `ctest --test-dir build_host` → 12/12 geçti.
- Kart testi (kullanıcı, COM9): dört LED yeşil → mavi → kırmızı → sarı sırayla, aynı anda tek LED;
  `GPIO_ENABLE=0x0E000F84` (2, 25, 26, 27. bitler 1; 7–11. bitler flash pinleri), `CHECK=OK`; EN sonrası
  normal açılış ve yeni döküm. Kanıt: `docs/test_records/2026-12-08_led_reg.txt`. `bringup/README.md`
  durum tablosu güncellendi.
- Kart testindeki açık not: bir satırın başı okunamayan byte dizisiyle bozuk geldi; sebep doğrulanmadı,
  LED kriterini etkilemiyor (test kaydında not edildi).
- Commit: `bringup: led_reg (5.2) + register seviyesinde led sürücüsü` (2026-12-08, kullanıcı onayıyla). `AGENTS.md` "Şu anki durum" güncellendi.
- Özet: register seviyesinde LED sürücüsü (`drivers/led.c`, `gpio_*` API'si yok) ve `bringup/led_reg`;
  döküm `#` önekli satırlarla (kullanıcı kararı). Tek inceleme turu: 0 KRİTİK, 0 ÖNEMLİ, 5 KÜÇÜK (bölüm 8).
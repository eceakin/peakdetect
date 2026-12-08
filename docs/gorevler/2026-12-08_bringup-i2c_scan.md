# Görev: 5.4 i2c_scan – I²C master sürücüsü ve adres taraması

**Durum:** BİTTİ · **Seviye:** HIZLI · **Dal:** `bringup/i2c_scan` · **Açılış:** 2026-12-08 · **Uygulayıcı:** firmware-dev

## 1. İstek

> bringup/i2c_scan (yol haritası 5.4): drivers/ içinde i2c_bus sürücüsü yaz (ESP-IDF v5.5 I2C master
> sürücüsü, driver/i2c_master.h; port, SDA 21, SCL 22 board_pins.h'ten; hız PD_I2C_FREQ_HZ, zaman aşımı
> PD_I2C_TIMEOUT_MS app_config.h'ten). İleride mpu6500 sürücüsü de kullanacak, yalnızca taramaya özel
> yazma. bringup/i2c_scan programı 0x08–0x77 aralığını yoklasın, cevap verenleri ve toplam sayıyı
> bringup/README.md'deki "# " önek kuralıyla yazdırsın. Bitti kriteri: yalnızca 0x68 cevap veriyor.
> Karta yükleme ve monitör bende; çıktıyı yapıştırınca docs/test_records/'a kaydet ve README'deki 5.4
> satırını güncelle. HIZLI OL

## 3. Plan

1. `firmware/components/drivers/`: yeni `i2c_bus.c` + `include/i2c_bus.h`, `driver/i2c_master.h` ile
   (`i2c_new_master_bus`, `i2c_master_probe`, `i2c_master_bus_add_device`, `i2c_master_transmit` /
   `transmit_receive`). Genel API: `i2c_bus_init()`, `i2c_bus_probe(addr)`, bir cihaz ekleyip register
   okuma/yazma (`i2c_bus_read_regs(dev, reg, buf, len)`, `i2c_bus_write_reg(dev, reg, val)`) — mpu6500
   sürücüsü bunları kullanacak. Port/pinler `board_pins.h`'ten, hız ve zaman aşımı `app_config.h`'teki
   var olan `PD_I2C_FREQ_HZ`, `PD_I2C_TIMEOUT_MS`'ten (`PD_I2C_RETRIES` / `PD_I2C_ERRORS_TO_RECOVER`
   bu işte gerekmezse kullanılmaz). Sürücüde `printf` yok. `board_pins.h` ve `app_config.h` değişmez.
2. `bringup/i2c_scan/` (5.2 `led_reg` yapısıyla aynı; log NONE): `BOOT` satırı, ardından 0x08–0x77
   taraması; cevap veren her adres ve toplam `# ` önekli satırlarla `uart_link` üzerinden, ör.
   `# I2C FOUND 0x68`, `# I2C TOTAL=1`, ayrıca bitti kriterini özetleyen `# I2C CHECK=OK|FAIL`
   (yalnızca 0x68). Tarama bir kez (gerekirse belirli aralıkla tekrar).
3. `bringup/README.md`: `#` istisna notu 5.4'ü de kapsayacak şekilde genişletilir; 5.4 bölümü
   (komutlar, beklenen çıktı, bitti kriteri). Durum tablosu kart sonucu gelince yönetici günceller.
4. Doğrulama: `tools\idf.ps1 -C bringup\i2c_scan build`; `drivers/` değiştiği için ana firmware ve
   host testleri. Karta yükleme ve monitör kullanıcıda.

Onay: HIZLI seviye, paylaşılan dosyaya dokunulmuyor; plan onayı gerekmiyor.

## 4. Uygulama (uygulayıcı)

**Değişen dosyalar**

- Yeni: `firmware/components/drivers/include/i2c_bus.h`, `firmware/components/drivers/i2c_bus.c`
- Değişti: `firmware/components/drivers/CMakeLists.txt` (`i2c_bus.c`, `PRIV_REQUIRES esp_driver_i2c`)
- Yeni: `bringup/i2c_scan/` (`CMakeLists.txt`, `sdkconfig.defaults`, `main/CMakeLists.txt`, `main/main.c`)
- Değişti: `bringup/README.md` (`#` istisnası 5.4'ü kapsıyor; "5.4 `i2c_scan`: kartta deneme" bölümü).
  Durum tablosundaki 5.4 satırına dokunulmadı.
- `board_pins.h`, `app_config.h`, `protocol.md`, core: değişmedi.

**API** (`i2c_bus.h`; hepsi `esp_err_t` döner, yazdırma yok): `i2c_bus_init()` (tekrar çağrılabilir),
`i2c_bus_probe(addr)` (ESP_OK / ESP_ERR_NOT_FOUND / diğer), `i2c_bus_add_device(addr, &dev)`
(`PD_I2C_FREQ_HZ`), `i2c_bus_read_regs(dev, reg, buf, len)` (transmit_receive, tekrarlı START),
`i2c_bus_write_reg(dev, reg, val)`, `i2c_bus_recover()` (`i2c_master_bus_reset`; kararı çağıran verir),
`i2c_bus_timeout_ms()`. `i2c_bus_dev_t`, ESP-IDF'in `struct i2c_master_dev_t *` türüne ileri bildirimdir;
genel başlık ESP-IDF I²C başlığını içermez, `esp_driver_i2c` PRIV_REQUIRES kalır.

**Kararlar (ESP-IDF v5.5.6 başlık ve kaynağından doğrulandı)**

- K1 – Zaman aşımı: `i2c_master_probe(bus, uint16_t addr, int xfer_timeout_ms)` ve transmit
  fonksiyonları ms alır, içeride `pdMS_TO_TICKS()` ile tick'e çevirip olay kuyruğunu o kadar bekler
  (`i2c_master.c` `s_i2c_send_commands`). `CONFIG_FREERTOS_HZ=100`'de `pdMS_TO_TICKS(2) = 0` →
  her işlem bitmeden `ESP_ERR_TIMEOUT` olurdu. Sürücü bu yüzden `PD_I2C_TIMEOUT_MS`'i yukarı tick'e
  yuvarlayıp 1 tick ekler: 100 Hz'de **20 ms**, 1000 Hz'de 3 ms. Bekleme yalnızca hata durumunda tükenir.
  Bkz. açık soru S1.
- K2 – `glitch_ignore_cnt = 7` (başlıkta "typically 7", birim I²C modül saati çevrimi). `i2c_bus.c`
  içinde adlandırılmış yerel sabit `I2C_BUS_GLITCH_IGNORE_CNT` (led.c'deki yerel sabitler gibi). Bkz. S2.
- K3 – `enable_internal_pullup = 1`: ana pull-up modüldeki dirençler (öneri Bölüm 6); iç pull-up paralel
  ek olarak açık, zararsız.
- K4 – `i2c_master_probe` ESP-IDF içinde hızı **100 kHz**'e sabitler (kaynakta), cihaz işlemleri
  `PD_I2C_FREQ_HZ` (400 kHz) kullanır. `scl_wait_us = 0` (ESP-IDF varsayılanı), `trans_queue_depth = 0`
  (yalnızca eşzamanlı). `PD_I2C_RETRIES` / `PD_I2C_ERRORS_TO_RECOVER` bu işte kullanılmadı.
- K5 – Bring-up: `main.c` beklenen adres için `board_pins.h`'teki `PD_MPU_ADDR`'ı kullanır (yeni sayı yok).
  Yerel sabitler `main.c` başında: `SCAN_ADDR_FIRST 0x08`, `SCAN_ADDR_LAST 0x77`, `SCAN_PERIOD_MS 5000`,
  `LINE_GAP_MS 10`, `BOOT_IMU_ID_PLACEHOLDER 0`. Tarama 5 s'de bir tekrarlanır (kablo denemesi için).
  `CHECK=OK` ⇔ yalnızca 0x68 ACK verdi ve hiç NOT_FOUND dışı hata yok. `# I2C CFG` / `INIT` iki ayrı
  satır: tek satırda hata adı (`ESP_ERR_INVALID_STATE`) `PD_LINE_MAX` (64)'ü aşıp atılırdı.

**Doğrulama (komut → sonuç)**

| Komut | Sonuç |
|---|---|
| `tools\idf.ps1 -C bringup\i2c_scan build` | `Project build complete`, `i2c_scan.bin` 0x295d0 B (%84 boş), uyarı yok |
| `tools\idf.ps1 build` (ana firmware) | `Project build complete`, uyarı yok |
| `cmake --build build_host` + `ctest --test-dir build_host --output-on-failure` | `100% tests passed out of 12` |
| C1 düzeltmesi sonrası `tools\idf.ps1 -C bringup\i2c_scan build` | `Project build complete`, `i2c_scan.bin` 0x295d0 B, uyarı yok |
| C1 düzeltmesi sonrası `tools\idf.ps1 build` (ana firmware) | `Project build complete`, uyarı yok |

**Açık sorular / kart gerektiren adımlar**

- S1 – Ürün firmware'inde `CONFIG_FREERTOS_HZ` 100 kalacak mı? Kalırsa I²C zaman aşımı fiilen 20 ms'dir
  (200 Hz döngüde 4 örnek). Seçenekler: `CONFIG_FREERTOS_HZ=1000` (→ 3 ms) ya da `PD_I2C_TIMEOUT_MS`'in
  anlamını belgelemek. Ekip kararı; 5.5/5.6'dan önce.
- S2 – `I2C_BUS_GLITCH_IGNORE_CNT` `app_config.h`'e `PD_I2C_GLITCH_IGNORE_CNT` olarak taşınsın mı?
  (Ortak dosyaya ekleme; bu işte yapılmadı.)
- Kartta deneme (kullanıcı, COM9; ayrıntı `bringup/README.md` "5.4 `i2c_scan`: kartta deneme"):
  1. `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\i2c_scan -p COM9 flash`
  2. `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\i2c_scan -p COM9 monitor`
     (çıkış Ctrl + ])
  3. Beklenen (ROM metninden sonra):
     ```
     BOOT,0.1.0,POWERON,0x00
     # I2C CFG SDA=21 SCL=22 HZ=400000 TIMEOUT_MS=20
     # I2C INIT ESP_OK
     # I2C SCAN 1 0x08-0x77
     # I2C FOUND 0x68
     # I2C TOTAL=1 ERR=0
     # I2C CHECK=OK
     ```
     ardından 5 s'de bir `# I2C SCAN 2 ...` vb.
  4. Bitti: her taramada yalnızca `FOUND 0x68`, `TOTAL=1 ERR=0`, `CHECK=OK`. Çıktı
     `docs/test_records/2026-12-08_i2c_scan.txt`'ye. `TOTAL=0` → kablo/besleme/pull-up;
     `ERR ... ESP_ERR_TIMEOUT` → hat takılı ya da pull-up yok; `0x69` → AD0 3.3 V'ta.

## 5. İnceleme – Claude (reviewer)

### Tur 1
Test: `cmake --build build_host` + `ctest --test-dir build_host --output-on-failure` → 12/12 geçti;
`python -m unittest discover tools/tests` → 51 test, OK. Firmware derlemeleri yeniden çalıştırılmadı
(yönetici geçirdi).

- C1 | ÖNEMLİ | firmware/components/drivers/include/i2c_bus.h:11-12 | Hata kodu belgesi v5.5.6 kaynağıyla
  uyuşmuyor. `i2c_master_transmit` / `transmit_receive` (`s_i2c_transaction_start`, i2c_master.c:725-729)
  cihaz NACK'inde de donanım/yazılım zaman aşımında da `status != DONE` → **`ESP_ERR_INVALID_STATE`** döner;
  `ESP_FAIL` hiç dönmez, `ESP_ERR_TIMEOUT` yalnızca `bus_lock_mux` alınamazsa döner. Başlık ise
  `ESP_ERR_INVALID_STATE`'i "i2c_bus_init çağrılmadı" diye tanımlıyor. mpu6500 sürücüsü ve
  `PD_I2C_ERRORS_TO_RECOVER` kararı bu belgeye göre yazılırsa NACK/zaman aşımını "init yok" sanar. | Başlıkta
  read/write için gerçek kodları yaz (NACK ve zaman aşımı → `ESP_ERR_INVALID_STATE`); "init çağrılmadı"
  durumu için sürücüde ayırt edilebilir bir kod seç (ör. `s_bus == NULL` iken `read/write` zaten `dev`
  üzerinden gider; `probe/add_device/recover` için `ESP_ERR_INVALID_STATE` yerine ayrı anlam ya da en
  azından belgede bu çakışmayı açıkça yaz).
- C2 | KÜÇÜK | bringup/i2c_scan/main/main.c:70-77 | `i2c_master_probe` yazılım zaman aşımında
  (2 tick = 10-20 ms; probe'un donanım SCL zaman aşımı 20 ms olduğundan genelde önce bu dolar) FSM'i
  sıfırlamaz ve probe yolu, `transaction_start`'taki `i2c_ll_is_bus_busy` denetimini yapmaz. Hat bir kez
  takılırsa sonraki adresler de art arda `ERR` verebilir; tek bir takılmanın 112 `ERR` satırına yayılması
  teşhisi bulanıklaştırır (kartta doğrulanmadı). | `ERR` sonrası `i2c_bus_recover()` çağır (ve bunu bir
  `# I2C RECOVER <ad>` satırıyla yaz) ya da README'de bu davranışı not et.
- C3 | KÜÇÜK | firmware/components/drivers/include/i2c_bus.h:8-9 | "en fazla i2c_bus_timeout_ms() kadar
  bekler" tam doğru değil: ESP-IDF aynı tick süresini önce `bus_lock_mux`, sonra her komut parçası için
  `cmd_semphr` beklemesinde ayrı ayrı kullanır; üst sınır bunun katı olabilir. (Alt sınır, i2c_bus.c:11'deki
  "en az PD_I2C_TIMEOUT_MS" ifadesi doğru: 2 tick ≥ 1 tam tick.) | "işlem başına zaman aşımı; toplam bekleme
  birkaç katı olabilir" biçiminde düzelt; S1 kararında da hesaba kat.

Doğrulananlar (bulgu değil): K1 yuvarlaması (100 Hz → (2+9)/10+1 = 2 tick = 20 ms, `pdMS_TO_TICKS(20)=2`;
1000 Hz → 3 ms) doğru; probe imzası `(bus, uint16_t, int ms)` ve 100 kHz sabitleme kaynakla uyumlu;
`i2c_new_master_bus` hata durumunda tutamacı yazmadığı için `s_bus` NULL kalır, `init` tekrar denenebilir;
`i2c_bus_dev_t` ileri bildirimi `i2c_types.h:80` ile aynı tür; pinler/hız `board_pins.h`/`app_config.h`'ten;
`CHECK=OK` ⇔ `mpu_found && total == 1 && errors == 0` bitti kriterini (yalnızca 0x68) doğru sınar; README
beklenen çıktısı satır biçimleri ve `TIMEOUT_MS=20` ile kodla tutarlı, en uzun satır `PD_LINE_MAX`'ın altında.

## 7. Karar ve düzeltmeler

| Bulgu | Yönetici kararı | Uygulayıcı yanıtı |
|---|---|---|
| C1 | DÜZELT: `i2c_bus.h` hata kodlarını ESP-IDF v5.5.6'nın gerçek dönüşlerine göre belgele (NACK ve zaman aşımı → `ESP_ERR_INVALID_STATE`, kilit alınamazsa `ESP_ERR_TIMEOUT`); "init çağrılmadı" durumu ayrı bir kodla (ör. `ESP_ERR_INVALID_STATE` dışında bir kod) ayırt edilebilsin | DÜZELTİLDİ: "init çağrılmadı" artık `ESP_ERR_NOT_ALLOWED` (`i2c_bus.c` yerel `I2C_BUS_ERR_NOT_INIT`; probe/add_device/recover). Gerekçe: v5.5.6 `i2c_master.c`/`i2c_common.c` bu kodu hiç döndürmez, `ESP_ERR_INVALID_STATE` ise NACK/zaman aşımı, port dolu ve bus clear hatası için kullanılır. `i2c_bus.h` başı fonksiyon fonksiyon gerçek kodlarla yeniden yazıldı: read/write NACK ve zaman aşımı → `ESP_ERR_INVALID_STATE` (ayrılmaz), `ESP_ERR_TIMEOUT` yalnızca kilit; probe → `ESP_ERR_NOT_FOUND`/`ESP_ERR_TIMEOUT`; `ESP_FAIL` kaldırıldı. `main.c`/README değişmedi (init başarısızsa tarama yapılmıyor; probe için `ESP_ERR_TIMEOUT` notu doğru). İki derleme uyarısız. |
| C2, C3 | KÜÇÜK: HIZLI seviyede düzeltilmez, bölüm 8'e not | — |

## 8. Ekip onayı bekleyen kararlar

- **Not (KÜÇÜK, düzeltilmedi):** C2 probe zaman aşımında ESP-IDF hattı sıfırlamıyor; hat takılırsa
  sonraki adresler de `ERR` verebilir (`ERR` sonrası `i2c_bus_recover()` düşünülebilir; kartta
  doğrulanmadı). C3 `i2c_bus.h`'teki "en fazla `i2c_bus_timeout_ms()` kadar bekler" ifadesi tam değil;
  kilit + her komut parçası için ayrı bekleme, toplam birkaç katı olabilir (S1'de hesaba katılmalı).
- **Açık sorular (uygulayıcı, 5.5'ten önce karar):** S1 FreeRTOS tick hızı 100 Hz mi 1000 Hz mi
  (I²C zaman aşımı fiilen 20 ms / 3 ms). S2 `glitch_ignore_cnt` `app_config.h`'e
  `PD_I2C_GLITCH_IGNORE_CNT` olarak taşınsın mı.

- 5.4 `i2c_scan` de `#` önekli, protokolde olmayan satırlar kullanır (kullanıcı isteği; 5.2 istisnasının
  genişletilmesi).

## 9. Sonuç

- Son doğrulama (yönetici, C1 düzeltmesinden sonra): `tools\idf.ps1 -C bringup\i2c_scan build` → çıkış 0,
  uyarı yok; `tools\idf.ps1 build` → çıkış 0, uyarı yok; `ctest --test-dir build_host` → 12/12 geçti.
- Kart testi (kullanıcı, COM9): 17 tur, hepsinde `FOUND 0x68`, `TOTAL=1 ERR=0`, `CHECK=OK`. Kanıt:
  `docs/test_records/2026-12-08_i2c_scan.txt`. `bringup/README.md` 5.4 satırı "Bitti".
- `TIMEOUT_MS=20` (kullanıcı sorusu): `app_config.h`'teki `PD_I2C_TIMEOUT_MS` = 2 **değişmedi**. 20,
  `i2c_bus.c`'deki türetilmiş yerel sabitlerden gelir: `I2C_BUS_WAIT_TICKS` = `PD_I2C_TIMEOUT_MS`'in
  tick'e yukarı yuvarlanması + 1 tick, `I2C_BUS_WAIT_MS` = bunun ms karşılığı (K1). Gerekçe: ESP-IDF
  zaman aşımını `pdMS_TO_TICKS()` ile tick'e çevirir; `CONFIG_FREERTOS_HZ` = 100'de 2 ms = 0 tick olur
  ve her işlem bitmeden `ESP_ERR_TIMEOUT` döner. 100 Hz'de (2 + 9) / 10 + 1 = 2 tick = 20 ms; 1000 Hz'de
  3 ms. Kalıcı karar S1'e (tick hızı) bağlı.
- Açık bulgu: idf monitor'de 5. ve 6. turların başında 64'er bozuk karakter; pyserial ham okumada (60 s,
  836 byte) 0 ASCII dışı byte. Monitör kaynaklı görünüyor; 5.10'da checksum ve sıra numarasıyla
  yeniden bakılacak.
- Commit: `bringup: i2c_scan (5.4) + i2c_bus sürücüsü` (2026-12-08, kullanıcı onayıyla).
- Özet: ESP-IDF `i2c_master` üzerine genel amaçlı `i2c_bus` sürücüsü (init, probe, cihaz ekleme,
  register okuma/yazma, recover) ve `bringup/i2c_scan`. Tek inceleme turu: 1 ÖNEMLİ (C1, düzeltildi),
  2 KÜÇÜK (bölüm 8).
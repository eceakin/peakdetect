# Görev: bringup/stream (yol haritası 5.10) – ilk gerçek ham veri akışı

**Durum:** BİTTİ (ekip incelemesi bekliyor) · **Seviye:** HIZLI · **Dal:** `bringup/stream` · **Açılış:** 2026-12-09 · **Uygulayıcı:** core-dev (A), firmware-dev (B)

## 1. İstek

5.5'teki mpu6500, 5.6'daki timebase ve core'daki frame_codec'i birleştiren bringup/stream programı. Port LOG
modunda çalışır (protocol.md): açılışta tek BOOT satırı, sonra yalnızca 16 byte'lık ikili çerçeveler; "# " satırı
da dahil başka metin yok. Her 5 ms bildiriminde sensörü 14 byte burst ile oku, frame_from_raw ile seq (her
çerçevede +1, 8 bit sarar) ve flags'li çerçeve yap, frame_pack ile paketleyip uart_link ile gönder. I²C hatasında
çerçeve atlanmasın; flags ile işaretlensin. CONFIG_FREERTOS_HZ=1000. Hat kapasitesini planda hesapla.

Bitti: tools/record.py ile 2 dakikalık kayıt; decode.py raporu ≈ 24 000 çerçeve, 0 checksum hatası, kayıp < %0.1.
Kart düz dururken ilk saniyelerde az ≈ 4096. .bin ve .csv test kaydına girmez; yalnızca decode raporu metni.
Karta yükleme ve kayıt kullanıcıda.

**Kullanıcı kararı (2026-12-09):** I²C hatası için **Protokol Sürüm 3**: flags bit 5 = "sensör okunamadı".

## 3. Plan

Hat kapasitesi: 16 B × 200 Hz = 3200 B/s; 115200 baud 8N1 ≈ 11 520 B/s → %27.8. Bir çerçeve hatta
16 × 10 bit / 115200 ≈ 1.39 ms (5 ms periyodun %28'i). 1 KB TX tamponu 64 çerçeve = 320 ms'lik pay; normalde
tampon hiç dolmaz.

**A – Protokol Sürüm 3 (core-dev, önce):**
1. `docs/protocol.md`: flags bit 5 = I²C/sensör okuma hatası; bu çerçevede eksen değerleri bir önceki başarılı
   örnektir (hiç yoksa 0). Bit 7:6 ayrılmış. Sürüm tablosuna "3" satırı.
2. `frame_codec.h`: `PD_FLAG_SENSOR_ERR 0x20u`, `PD_FLAG_RESERVED_MASK` 0xE0 → 0xC0 (bitmiş modül; kullanıcı
   kararıyla onaylı). `test_frame_codec.c`'ye bit 5'in korunduğu, 7:6'nın temizlendiği testler.
3. `tools/pdproto.py`: `FLAG_SENSOR_ERR`, pack maskesi 0x1F → 0x3F, `sensor_err` özelliği; `decode.py` raporu
   sensör hatası sayısını yazsın. `event_check.py`'yi kontrol et (çerçeveyle ilgisi varsa güncelle). Python testleri.

**B – bringup/stream (firmware-dev, A'dan sonra):**
4. `uart_link`'e ikili yazma: `bool uart_link_write_bytes(const uint8_t *buf, size_t len)` (beklemez; yer yoksa
   atar, atılan sayacı). `write_line` değişmez.
5. `bringup/stream/`: app_main → uart_link_init, i2c_bus_init + mpu6500_init, WHO_AM_I ile tek `BOOT` satırı,
   görev (çekirdek 1) timebase_init/start; her bildirimde mpu6500_read_raw → başarısızsa önceki örnek +
   `PD_FLAG_SENSOR_ERR`; doymuş örnekte `PD_FLAG_SATURATED`; frame_from_raw(seq++) → frame_pack → write_bytes.
   Örnekleme yolunda bekleme yok; I²C kurtarma (`i2c_bus_recover`) gerekiyorsa beklemesiz ya da seyrek olmalı,
   bölüm 4'te gerekçelendir. Log NONE, FREERTOS_HZ=1000. Init hatasında da porta metin yazılmaz (yalnızca BOOT;
   imu_id = 0x00 ve çerçeveler bit 5'li gider).
6. `bringup/README.md` 5.10 satırı + LOG modu notu + kayıt komutları.

Doğrulama: host testleri, Python testleri, bring-up ve ana firmware derlemesi.

Onay: protokol değişikliği ve frame_codec dokunuşu kullanıcı tarafından seçildi (2026-12-09, AskUserQuestion).

## 4. Uygulama (uygulayıcı)

### A – Protokol Sürüm 3 (core-dev)

**Değişen dosyalar**

| Dosya | Değişiklik |
|---|---|
| `docs/protocol.md` | Sürüm 2 → 3. flags tablosuna bit 5 (sensör okuma hatası; eksenler önceki başarılı örnek, hiç yoksa 0; çerçeve atlanmaz, `seq` +1), ayrılmış 7:5 → 7:6. Tablonun altına alıcı notu (bit 5 kayıp sayılmaz, ayrı sayılır, eksenler ölçüm değildir). Sürüm geçmişine "3" satırı |
| `firmware/components/core/include/frame_codec.h` | `PD_FLAG_SENSOR_ERR 0x20u` eklendi; `PD_FLAG_RESERVED_MASK` 0xE0u → 0xC0u; `frame_pack` yorumu "7:6". `frame_codec.c` değişmedi (maskeyi zaten kullanıyor) |
| `host_tests/test_frame_codec.c` | `test_reserved_flag_bits_cleared` beklentisi 0x1F → 0x3F. Yeni: `test_sensor_err_flag_value` (0x20, 0xC0, çakışma yok, tanımlı + ayrılmış bitler byte'ı tam kaplar), `test_sensor_err_flag_roundtrip`, `test_sensor_err_with_other_flags_and_reserved` (ICE\|SAT\|ERR = 0x2A; bit 6 ve bit 7 ayrı ayrı temizlenir; yalnızca 0xC0 → 0x00 ve checksum tutar), `test_frame_from_raw_keeps_sensor_err` |
| `tools/pdproto.py` | `FLAG_SENSOR_ERR = 0x20`, `FLAG_RESERVED_MASK = 0xC0`; `pack` maskesi 0x1F → `~FLAG_RESERVED_MASK & 0xFF` (= 0x3F); `Frame.sensor_err`; `ParserStats.sensor_errors` (FrameParser sayar) |
| `tools/decode.py` | Rapora `sensor hatasi    : N` satırı; docstring |
| `tools/tests/test_tools.py` | Yeni: `test_sensor_err_constants_match_c` (sabitleri `frame_codec.h`'ten okuyup karşılaştırır), `test_sensor_err_property`, `test_pack_keeps_bit5_clears_7_6` (C testleriyle aynı vakalar), `test_sensor_err_roundtrip`, `test_sensor_errors_counted_not_lost`, `test_sensor_errors_byte_by_byte`; `test_flag_properties` ve `test_report_mentions_numbers` genişletildi |

`tools/event_check.py` kontrol edildi: yalnızca metin satırlarını işliyor, çerçeve/flags kullanmıyor, değişiklik gerekmedi.
`tools/record.py` `FrameParser` kullanıyor; yeni sayaç ona da otomatik geliyor, kod değişikliği gerekmedi.
`docs/proposal.md` (hocaya verilen öneri) flags'te yalnızca bit 1:0'ı anlatıyor; çelişki yok, dokunulmadı.

**Kararlar**

1. Sensör hatası sayısı `decode.py`'nin SONUC'unu (TAMAM/ŞÜPHELİ) **etkilemez**; yalnızca bilgi olarak yazılır.
   Gerekçe: görevin "bitti" kriteri checksum hatası ve kayıp oranı üzerine; bit 5'li çerçeve hatta sağlam geldi.
   (Yönetici isterse bölüm 8'e taşınabilir.)
2. Bit 5'li çerçeve `lost` sayılmaz, `frames`'e dahildir; CSV'de normal satır olarak yazılır (flags sütununda 32).
3. Python'da maske sayı yerine `FLAG_RESERVED_MASK`'tan türetildi; C ile tutarlılığı bir test `frame_codec.h`'ı okuyarak denetler.

**Doğrulama** (normal PowerShell, ESP-IDF ortamı yüklü değil, depo kökü)

| Komut | Sonuç |
|---|---|
| `cmake -S host_tests -B build_host -G "MinGW Makefiles" -DCMAKE_C_COMPILER=gcc` | yapılandırma tamam |
| `cmake --build build_host` | uyarısız derlendi (`-Wall -Wextra`) |
| `ctest --test-dir build_host --output-on-failure` | 12/12 geçti |
| `build_host\test_frame_codec.exe` | 28 test, 0 hata (önce 24) |
| `python -m unittest discover tools/tests -v` | 57 test, OK |
| `cmake -S host_tests -B build_werror ... -DCMAKE_C_FLAGS="-Werror"` + `cmake --build build_werror` | uyarısız/hatasız derlendi |
| `ctest --test-dir build_werror` | 12/12 geçti |
| `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 build` | "Project build complete", uyarı yok; firmware.bin 0x27a00 (%85 boş) |

Açık soru yok. Commit atılmadı.

### B – bringup/stream (firmware-dev)

**Değişen / yeni dosyalar**

| Dosya | Değişiklik |
|---|---|
| `firmware/components/drivers/include/uart_link.h`, `uart_link.c` | Yeni `bool uart_link_write_bytes(const uint8_t *buf, size_t len)`: beklemez, `write_line` ile aynı yer koşulu (`free >= 2 * (len + 8)`), `len` 1..`PD_LINE_MAX`, `'\n'` şartı yok; yer yoksa atar. Ayrı sayaç `s_dropped_bin` + `uart_link_dropped_bin()`. `write_line` ve `uart_link_dropped` değişmedi |
| `bringup/stream/CMakeLists.txt`, `main/CMakeLists.txt` | Yeni proje (`REQUIRES drivers core`) |
| `bringup/stream/sdkconfig.defaults` | 4 MB flash, bootloader + uygulama log NONE, `CONFIG_FREERTOS_HZ=1000` |
| `bringup/stream/main/main.c` | app_main: `uart_link_init` → `mpu6500_init` (sonucu yazılmaz) → WHO_AM_I → tek `BOOT` → `stream_task` (çekirdek 1, öncelik 20). Görev: `timebase_init/start`; her bildirimde `mpu6500_read_raw` → başarısızsa son başarılı örnek + `PD_FLAG_SENSOR_ERR`; başarılıysa doyma `imu_convert(&raw, NULL, &s).saturated` ile (core'daki hazır yardımcı) → `PD_FLAG_SATURATED`; `frame_from_raw(seq)` → `frame_pack` → `uart_link_write_bytes`; `seq++` |
| `bringup/README.md` | 5.10 satırı "Kod hazır, kart testi bekliyor"; LOG modu notu; "5.10 `stream`: kartta deneme" bölümü (derleme, yükleme, `record.py` 120 s, `decode.py`, beklenen rapor, bitti kriteri) |

**Kararlar ve gerekçeler**

1. **I²C kurtarma örnekleme yolunda, seyrek.** `i2c_bus_recover` (ESP-IDF `i2c_master_bus_reset`):
   ESP32'de `SOC_I2C_SUPPORT_HW_CLR_BUS` yok, yazılım yolu çalışır: FSM reset + en çok 9 SCL darbesi,
   `esp_rom_delay_us(5)` ile (v5.5.6 `i2c_master.c` `s_i2c_master_clear_bus`). Toplam meşgul bekleme
   ≈ (1 + 9×2 + 1) × 5 µs ≈ 0.1 ms; 5 ms periyodun ~%2'si. Yalnızca art arda
   `PD_I2C_ERRORS_TO_RECOVER` (3) hatadan sonra **ve** en sık `RECOVER_MIN_INTERVAL_MS` (1000 ms,
   bring-up'a özel sabit, `main.c`) aralıkla, çerçeve yazıldıktan sonra çağrılır; o tikin çerçeve
   zamanlaması etkilenmez. Kalıcı hatada saniyede en çok bir kurtarma.
2. Örnekleme yolundaki tek diğer üst sınır sürücünün I²C zaman aşımıdır (1000 Hz tick'te 3 ms,
   `i2c_bus_timeout_ms()`); hat takılsa bile 3 ms + 0.1 ms < 5 ms. Aynı tikte yeniden deneme
   (`PD_I2C_RETRIES`) **yapılmaz**: hata çerçevesi bit 5'le gider, bir sonraki tik yeni denemedir.
3. **Kaçan tik:** `ulTaskNotifyTake` > 1 dönerse `seq` kaçan tik kadar ileri atlar (görev
   çerçeve üretmediği tikler alıcıda kayıp sayılır; CSV satırı = 5 ms kuralı korunur). Bölüm 8'e eklendi.
4. TX'te yer yoksa çerçeve atılır, `seq` yine artar: kayıp alıcıda `seq` atlamasından görünür (protocol.md "Bant genişliği").
5. Doyma yalnızca başarılı okumada hesaplanır; bit 5'li (tekrar eden) çerçevede bit 3 set edilmez.
6. `BOOT` `imu_id`: plan madde 5 "init hatasında 0x00" diyor; `docs/protocol.md` "okunamadıysa
   `NONE`" diyor. Protokol tek doğru kaynak olduğu için WHO_AM_I okunamazsa `NONE`, okunursa gerçek
   değer (imu_raw ile aynı). `mpu6500_init` başarısız ama WHO_AM_I okunuyorsa gerçek değer yazılır. Bölüm 8'e eklendi.
7. IMU init hatasında yeniden init denenmez (init çok sayıda bekleyen I²C yazması; örnekleme yolunda
   olmamalı). Çerçeveler bit 5'le akar; kurtarma yalnızca veri yolunu sıfırlar.
8. `timebase_init/start` ya da görev oluşturma hatası programlama hatasıdır: metin yazılamadığı için
   `abort()` (panik; sonraki `BOOT,...,PANIC`), tick_reg/imu_raw ile aynı yaklaşım.
9. PD_LOOP_TIMEOUT_MS içinde tik gelmezse görev sessizce yeniden bekler (LOG modunda `ERR`/metin yok).

**Hat kapasitesi:** planla aynı: 3200 B/s, %27.8. Bir `write_bytes` 16 B; koşul `free >= 48 B`, 1 KB
tamponda normalde hep sağlanır.

**Doğrulama** (normal PowerShell, ESP-IDF ortamı yüklü değil, depo kökü)

| Komut | Sonuç |
|---|---|
| `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\stream build` | "Project build complete", çıktıda `warning` yok; `stream.bin` 172 464 B. `main.c` ve `uart_link.c` `-Wall -Wextra` ile derlendi (`compile_commands.json`'dan kontrol). Üretilen `sdkconfig`: `CONFIG_FREERTOS_HZ=1000`, `CONFIG_LOG_DEFAULT_LEVEL_NONE=y`, `CONFIG_BOOTLOADER_LOG_LEVEL_NONE=y` |
| `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 build` | "Project build complete", uyarı yok; firmware.bin 0x27a00 (%85 boş) |
| `cmake --build build_host` + `ctest --test-dir build_host --output-on-failure` | 12/12 geçti (core'a dokunulmadı) |
| `python -m unittest discover tools/tests` | 57 test, OK |
| `git check-ignore -v build/stream/stream_120s.bin build/stream/stream_120s.csv` | ikisi de `.gitignore:1:build/` ile yok sayılıyor |

**Açık sorular / kart gerektiren adımlar** (ekip yapar; ayrıntı `bringup/README.md` 5.10)

1. Yükleme: `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\stream -p COM9 flash`
   → "Hash of data verified", hata yok.
2. Monitör **kapalı**, kart masada düz: `python tools/record.py --port COM9 -o build/stream/stream_120s.bin --seconds 120`.
   Kayıt başlayınca EN'e bir kez basın (BOOT satırı kayda girsin). Ekranda ~200 çerçeve/s, kayıp 0, checksum 0.
3. Kayıt bitince `record.py` otomatik decode eder (CSV: `build/stream/stream_120s.csv`); elle:
   `python tools/decode.py build/stream/stream_120s.bin -o build/stream/stream_120s.csv`.
   **Bitti:** `cerceve` ≈ 24 000, `checksum hatasi : 0`, kayıp < %0.1, `SONUC : TAMAM`,
   `metin satiri : BOOT,0.1.0,POWERON,0x68`, `sensor hatasi : 0`.
4. CSV'nin ilk satırlarında `az` ≈ 4096, `ax`/`ay` ≈ 0, `flags` 0.
5. (İsteğe bağlı) Kayıt sırasında SDA kablosunu kısa süre çıkarıp takın: rapor `sensor hatasi` > 0,
   `kayip` ve `checksum` yine 0; akış kendiliğinden sürer (kurtarmanın kanıtı).
6. Rapor metni `docs/test_records/2026-12-DD_stream.txt`'ye; `.bin`/`.csv` depoya girmez.

Karta yüklenmedi, commit atılmadı.

## 8. Ekip onayı bekleyen kararlar

- **B-1 (firmware-dev):** Görev tik kaçırırsa (`ulTaskNotifyTake` > 1) `seq` kaçan tik sayısı kadar
  ileri atlar; alıcı bunları kayıp sayar. `seq` böylece "örnek/tik sayacı" anlamı kazanır (protokol
  "her çerçevede +1" der; normal akışta fark yok). Alternatif: her çerçevede +1, kaçan tik görünmez.
- **B-2 (firmware-dev):** `BOOT` `imu_id` için `docs/protocol.md` izlendi (okunamazsa `NONE`); plan
  madde 5'teki "imu_id = 0x00" uygulanmadı.
- **B-3 (firmware-dev):** I²C kurtarma örnekleme görevinde, art arda 3 hatadan sonra ve en sık 1 s'de
  bir (~0.1 ms meşgul bekleme, ESP-IDF içinde). `RECOVER_MIN_INTERVAL_MS` şimdilik bring-up'a özel;
  ürün firmware'ine geçerken `app_config.h`'e (`PD_I2C_RECOVER_MIN_MS` gibi) taşınması önerilir.
- **B-4 (firmware-dev):** Sensör hatası çerçevesinde (tekrar eden örnek) doyma biti set edilmez.

## 9. Sonuç

- İnceleme: kullanıcı isteğiyle `reviewer` çağrılmadı; ekip kendisi inceleyecek.
- Son doğrulama (yönetici): `idf.ps1 -C bringup\stream build` → Project build complete, uyarı yok;
  `idf.ps1 build` → Project build complete; `ctest --test-dir build_host` → 12/12; Python testleri → 57 OK.
- Kart testi (2026-12-09, COM9): 23 938 çerçeve, 0 checksum, kayıp 16 (%0.067; 15'i EN reseti sonrası seq
  sarması, gerçek kayıp 1), sensör hatası 0, BOOT 0x68, düz az ort 4093 → GEÇTİ.
  Kayıt: `docs/test_records/2026-12-09_stream.txt` (.bin/.csv depoda değil).

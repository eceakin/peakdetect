# PeakDetect – ESP32 Wrist Gesture Controller

CENG424 Embedded System Design dönem projesi. Bileğe takılan ESP32 + IMU üç bilek hareketini
tanır; her büyü LED ve buzzer ile tepki verir ve UART'tan tarayıcıdaki ekran oyununa gider.

| Hareket | Büyü | Cihazdaki tepki |
|---|---|---|
| Bilek silkme | WEB | Yeşil LED + kısa ses |
| Ani yukarı kaldırma | ICE | Mavi LED + yükselen iki ton |
| Sert öne itme | FIRE | Kırmızı LED + alçalan dört ton |

Ekip: Muhammet Yasin Uysal (lider), Betül Sarı, Ece Akın

## Donanım

| Parça | Bağlantı |
|---|---|
| ESP32 DevKitC (ESP32-WROOM-32, CP2102) | USB |
| IMU: **MPU-6050 etiketli modül, WHO_AM_I 0x68** (öneride MPU-6500; ölçek, burst okuma ve 200 Hz ayarı aynı) | SDA GPIO21, SCL GPIO22, adres 0x68 |
| LED yeşil / mavi / kırmızı | GPIO25 / GPIO26 / GPIO27 |
| Hata LED'i (harici sarı; kartta yerleşik LED yok) | GPIO2, 220 Ω |
| Pasif buzzer | GPIO18 |
| Buton (GND'ye, dahili pull-up) | GPIO4 |
| Debug çıkışı (200 Hz tick) | GPIO23 |

Pinlerin tek kaynağı `firmware/components/drivers/include/board_pins.h`, bütün sayılar
`firmware/components/core/include/app_config.h`'tir.

## Klasör yapısı

| Klasör | İçerik |
|---|---|
| `firmware/` | ESP-IDF projesi: `core` (saf C, PC'de test edilir), `drivers` (donanım), `services`, `app` |
| `host_tests/` | `core`'un Unity testleri, `replay` (kayıtları firmware'in kendi koduyla oynatır), `gen_signals` |
| `bringup/` | Her sürücü için tek başına çalışan deneme programı (Adım 5) ve `README.md` |
| `tools/` | Python araçları ve `idf.ps1` / `demo.ps1` |
| `game/` | Tarayıcıda ekran oyunu (HTML + Canvas + düz JS, Web Serial) |
| `docs/` | `protocol.md` (UART protokolü), yol haritası, öneri, `test_records/` (kartlı test kanıtları) |

## Gereksinimler

- ESP-IDF **v5.5.6** (EIM kurucusu)
- GCC (WinLibs, `winget install BrechtSanders.WinLibs.POSIX.UCRT`) ve CMake ≥ 3.16
- Python ≥ 3.10, Git; oyun testleri için Node.js (isteğe bağlı)
- Oyun için Chrome ya da Edge (Web Serial)

> Depoyu boşluk ve Türkçe karakter içermeyen bir yola klonlayın (ör. `C:\esp\peakdetect`).

## Kurulum (bir kez)

```powershell
cd C:\esp
git clone https://github.com/eceakin/peakdetect.git
cd peakdetect
python -m pip install -r tools/requirements.txt
```

ESP-IDF ortamı yalnızca `tools\idf.ps1` içinde yüklenir; bunun için ortamı başlatan betiğin yolu
bir kez kaydedilir (ayrıntı `tools\idf.ps1` başındaki yorumda):

```powershell
setx PD_IDF_EXPORT "C:\Espressif\tools\Microsoft.v5.5.6.PowerShell_profile.ps1"
```

Bütün komutlar **normal PowerShell'de, depo kökünde** çalışır. ESP-IDF terminalinde `cmake`
çalıştırmayın: ESP32 derleyicisini seçer ve PC testleri bozulur.

## Firmware

| İş | Komut |
|---|---|
| Derleme (geliştirme) | `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 build` |
| Karta yükleme | `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -p COM9 flash` |
| Seri monitör | `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -p COM9 monitor` (çıkış **Ctrl + ]**) |
| **Demo derlemesi** (STAT kapalı) | `powershell -NoProfile -ExecutionPolicy Bypass -File tools\demo.ps1 build` |
| Demo'yu yükleme | `powershell -NoProfile -ExecutionPolicy Bypass -File tools\demo.ps1 -p COM9 flash` |
| Bring-up programı | `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\<ad> -p COM9 flash monitor` |

- COM numarası Aygıt Yöneticisi'nde görünür. Yükleme `Connecting...`'te takılırsa **BOOT** tuşunu basılı tutun.
- "Port meşgul" hatası: oyun sekmesi, monitör ya da `record.py` portu açık tutuyordur; kapatın.
- Ayarlar `firmware/sdkconfig.defaults`'tadır (demo için üstüne `sdkconfig.demo`); üretilen `sdkconfig` commit'lenmez.

### Cihazın kullanımı

| İşlem | Sonuç |
|---|---|
| Açılış (EN ya da güç) | Üç LED + bip, ardından ≈ 1.5 s **otomatik kalibrasyon** – kartı kıpırdatmayın. Yeşil + iki bip = OK, kırmızı + iki pes bip = FAIL (kayıtlı bias ile devam) |
| Kısa basış | Hassasiyet LOW → MED → HIGH (1 / 2 / 3 bip), kalıcı (NVS) |
| Uzun basış (≥ 1 s) | Yeniden kalibrasyon: bırakın, kıpırdatmayın; OK ise kalıcı olarak kaydedilir |
| Butona basılı açılış | **LOG modu**: ham veri akışı (Adım 8 kayıtları için) |
| Sensör kablosu kopar | 1 s içinde sarı LED + `ERR`; takılınca kendiliğinden toparlanır; uzun sürerse watchdog reset'i |

## PC testleri

```powershell
cmake -S host_tests -B build_host -G "MinGW Makefiles" -DCMAKE_C_COMPILER=gcc   # yalnızca ilk kez
cmake --build build_host
ctest --test-dir build_host --output-on-failure
python -m unittest discover tools/tests -v
node --test "game/tests/*.test.js"
```

## Araçlar (`tools/`)

| Araç | Ne yapar | Örnek |
|---|---|---|
| `event_check.py` | Seri porttan (ya da dosyadan) metin satırlarını doğrular ve sayar | `python tools/event_check.py --port COM9 --seconds 60 --quiet` |
| `record.py` | LOG modundaki ikili çerçeveleri kaydeder, sonda `decode.py` raporu | `python tools/record.py --port COM9 -o build/log/ece_web_01.bin --seconds 120` |
| `decode.py` | `.bin` → CSV, checksum / kayıp / buton işareti raporu | `python tools/decode.py build/log/ece_web_01.bin` |
| `analyze.py` | Adım 8 analizi: `dagilim`, `esik`, `dogrula` | `python tools/analyze.py dagilim data/` |
| `host_tests` `replay` | Bir kaydı firmware'in kendi algılama koduyla oynatır | `.\build_host\replay.exe data\ece_web_01.csv --all` |

LOG kaydı: kartı normal açın, `record.py`'ı başlatın, **sonra** butona basılı tutarak EN'e basın.
Kayıt sürerken LOG modunda reset atmayın (yarım çerçeve ve sıra numarası sıfırlanması "kayıp" görünür).
Kayıt adı kuralı ve analiz adımları: `docs/yol-haritasi.md` Adım 8.

## Ekran oyunu

```powershell
cd game
python -m http.server 8000
```

Chrome/Edge'de `http://localhost:8000`. Fare = nişan, 1/2/3 = WEB/ICE/FIRE, Space = ortala.
**Karta bağlan** ile COM portu seçilir (DTR/RTS kapalı açılır, kart reset atmaz); nişan bilek
hareketiyle, büyüler hareketlerle gelir. **Kayıt aç** ile kaydedilmiş bir seri çıktı oynatılır.

## UART protokolü

`docs/protocol.md` tek doğru kaynaktır: `BOOT`, `EVT`, `AIM` (50 Hz nişan), `CFG`, `CAL`, `ERR`,
`STAT` satırları ve LOG modunun 16 byte'lık çerçevesi (Protokol Sürüm 3).

## Sık karşılaşılan sorunlar

| Belirti | Çözüm |
|---|---|
| `PD_IDF_EXPORT tanımlı değil` | Kurulumdaki `setx` adımı; terminali kapatıp açın |
| CMake derleyici olarak `esp-clang` seçiyor | Normal PowerShell kullanın; `build_host`'u silip `-DCMAKE_C_COMPILER=gcc` ile tekrar deneyin |
| Generator hatası ("does not match the generator used previously") | `build_host` klasörünü silin |
| Kalibrasyon hep kırmızı | Açılışta / uzun basıştan sonra 2 s karta ve masaya dokunmayın |
| Monitörde ara sıra `�` karakterleri | Monitör kaynaklı; ham okumada veri temiz (bkz. `docs/test_records/2026-12-08_i2c_scan.txt`) |

## Çalışma kuralları

Ajanlar ve ekip için kurallar `AGENTS.md`'dedir. Kısaca: `main` her zaman derlenir ve testleri
geçer; her iş ayrı dalda ve PR ile; sayılar `app_config.h`'te, pinler `board_pins.h`'te;
kartlı her testin kanıtı `docs/test_records/` altına.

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
  `main` ve onun `REQUIRES` ile istedikleri derlenir (ör. blink_idf'te yalnızca `drivers`; `core`, `app`,
  `services` derlenmez). ESP-IDF'in ortak bileşenleri (freertos, esp_system, newlib, log, … ve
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
| 5.2 | `led_reg` | Dört LED sırayla; ENABLE register'ında 2, 25, 26, 27. bitler 1 | Başlanmadı |
| 5.3 | `uart_boot` | EN tuşunda yeni `BOOT,...` satırı, reset sebebi doğru | Başlanmadı |
| 5.4 | `i2c_scan` | 0x08–0x77 taramasında yalnızca 0x68 cevap veriyor | Başlanmadı |
| 5.5 | `imu_raw` | WHO_AM_I kayıtlı; düzken az ≈ 4096, ters ≈ −4096 | Başlanmadı |
| 5.6 | `tick_reg` | 10 s'de tam 2000 bildirim; GPIO23'te 100 Hz kare dalga | Başlanmadı |
| 5.7 | `button_reg` | Her basışta sayıcı 1'den fazla artıyor (debounce kanıtı) | Başlanmadı |
| 5.8 | `tones` | Her ton duyuluyor; GPIO18'de frekans hedefin ±%5 içinde | Başlanmadı |
| 5.9 | `wdt_test` | ~500 ms'de reset; yeni BOOT satırı watchdog'u gösteriyor | Başlanmadı |
| 5.10 | `stream` | decode.py: ~24 000 çerçeve, 0 checksum hatası, kayıp < %0.1 | Başlanmadı |

Ayrıntılı kriterler: `docs/yol-haritasi.md` Adım 5.

## Kanıt

Her kartlı denemenin monitör çıktısı ve gözlemi
`docs/test_records/YYYY-MM-DD_<bringup>.txt` dosyasına yazılır
(ör. `docs/test_records/2026-12-08_blink_idf.txt`).

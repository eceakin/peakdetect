# Görev: Adım 5.1 bring-up: blink_idf + bringup yapısı

**Durum:** BİTTİ · **Dal:** `bringup/blink_idf` · **Açılış:** 2026-12-08 · **Uygulayıcı:** firmware-dev

## 1. İstek

> Yol haritası Adım 5.1: bringup/blink_idf. Her bring-up programı ayrı bir ESP-IDF projesi olsun,
> firmware/components'i EXTRA_COMPONENT_DIRS ile kullansın; sürücü kodu drivers/ içinde, bring-up'ta
> yalnızca main.c olsun. Bu ilk bring-up olduğu için bu yapıyı ve bringup/README.md'yi de kur
> (derleme ve yükleme komutu, -C kullanımı). GPIO2'deki LED'i ESP-IDF GPIO sürücüsüyle 1 s aralıkla
> yakıp söndür, her değişimde seri porta yaz.

Yol haritası bitti kriteri (5.1): "Kartın LED'i 1 s aralıkla yanıp sönüyor; monitörde yazı görülüyor."
Bu adım yalnızca yükleme zincirini ve kablolamayı kanıtlar.

## 2. Kapsam ve kabul kriterleri

- Değişecek / eklenecek dosyalar:
  - `bringup/README.md` (yeni): bring-up yapısı, derleme/yükleme komutları, `-C` kullanımı,
    monitör (kullanıcı çalıştırır, Ctrl+]), BOOT tuşu notu, 5.1–5.10 listesi, kanıt dosyası adı
  - `bringup/blink_idf/CMakeLists.txt` (yeni): `EXTRA_COMPONENT_DIRS` = `../../firmware/components`
    (`CMAKE_CURRENT_LIST_DIR`'e göre), yalnızca gereken bileşenler derlenir (`set(COMPONENTS main)`)
  - `bringup/blink_idf/main/CMakeLists.txt` (yeni): `REQUIRES drivers esp_driver_gpio`
  - `bringup/blink_idf/sdkconfig.defaults` (yeni, commit'lenir): en az `CONFIG_ESPTOOLPY_FLASHSIZE_4MB=y`
  - `bringup/blink_idf/main/main.c` (yeni): tek kod dosyası
  - `tools/idf.ps1`: argümanlarda `-C` / `--project-dir` varsa depo kökünde çalışır; yoksa eskisi gibi `firmware/`
  - `.gitignore`: `bringup/*/sdkconfig` ve `bringup/*/sdkconfig.old` (üretilen dosya; her bring-up'ın ayarı commit'lenen `sdkconfig.defaults`'ta)
  - `AGENTS.md` → Komutlar tablosuna bring-up derleme/yükleme satırları (yalnızca ekleme)
- Dokunulmayacaklar: `firmware/components/**` (drivers/ dahil; board_pins.h'te GPIO2 zaten
  `PD_PIN_LED_ERR`), `firmware/main`, `firmware/sdkconfig`, core, host_tests, tools/*.py, protokol.
- `app_config.h`'e eklenecek sabitler: yok. Bring-up'a özel süre (`BLINK_PERIOD_MS 1000`, ms)
  `main.c` başında adlandırılmış sabit olarak durur (bkz. D1).
- Protokol değişikliği: yok. (Bring-up çıktısı serbest metindir, `protocol.md` satırı değildir.)
- Kartın portu: **COM9** (README ve bring-up komutlarında bu kullanılır; AGENTS.md'deki COM5 örneği başka bilgisayarlar için).
- Bitti sayılması için:
  - [ ] `tools\idf.ps1 -C bringup\blink_idf build` → çıkış 0, derleme uyarısı yok
  - [ ] `tools\idf.ps1 build` (ana firmware) hâlâ geçiyor (idf.ps1 değişikliği eskisini bozmadı)
  - [ ] Host ve Python testleri değişmeden geçiyor
  - [ ] `main.c`: pin yalnızca `board_pins.h`'ten (`PD_PIN_LED_ERR`, `PD_LED_ON_LEVEL`), sabit sayı yok,
        Türkçe yorum, ESP-IDF GPIO sürücüsü (`gpio_config`, `gpio_set_level`), hata dönüşleri kontrol
        ediliyor (`ESP_ERROR_CHECK`), her değişimde bir satır (ör. `LED 1 (n=3)`)
  - [ ] `bringup/README.md` komutları gerçekten çalışan komutlar; her bring-up'ın commit'lenen bir
        `sdkconfig.defaults`'u olduğu (en az `CONFIG_ESPTOOLPY_FLASHSIZE_4MB=y`) README'de yazıyor
  - [ ] Derlemeden sonra üretilen `bringup/blink_idf/sdkconfig`'te `CONFIG_ESPTOOLPY_FLASHSIZE_4MB=y` var
  - [ ] Kart (kullanıcı): yükle + monitör; LED 1 s aralıkla yanıp sönüyor, satırlar görülüyor →
        `docs/test_records/2026-12-08_blink_idf.txt`

## 3. Plan

1. `tools/idf.ps1`: `$args` içinde `-C` ya da `--project-dir` varsa `Set-Location` depo kökü, yoksa
   `firmware/` (var olan davranış). Kullanım yorumuna bring-up örneği eklenir.
2. `bringup/blink_idf/` ESP-IDF projesi: kök `CMakeLists.txt` (`EXTRA_COMPONENT_DIRS`,
   `set(COMPONENTS main)`, `project(blink_idf)`), `sdkconfig.defaults` (`CONFIG_ESPTOOLPY_FLASHSIZE_4MB=y`),
   `main/CMakeLists.txt` (`REQUIRES drivers esp_driver_gpio`), `main/main.c`.
3. `main.c`: `gpio_config` ile `PD_PIN_LED_ERR` çıkış; sonsuz döngüde seviye değiştir, `printf` ile
   satır yaz, `vTaskDelay(pdMS_TO_TICKS(BLINK_PERIOD_MS))`. Açılışta bir başlık satırı
   (ör. `blink_idf: GPIO2, 1000 ms`). Bring-up olduğu için `vTaskDelay` serbest (örnekleme yolu değil).
4. `.gitignore` güncellemesi; `bringup/README.md` (yapı, `sdkconfig.defaults` kuralı, COM9 ile komutlar);
   `AGENTS.md` Komutlar satırları.
5. Doğrulama: bring-up derlemesi, ana firmware derlemesi, host + Python testleri. Sonuç bölüm 4'e.
6. Karta yükleme ve monitör kullanıcıya bırakılır; çıktı geldiğinde test kaydı yazılır.

Onay: Ece Akın, 2026-12-08. Eklemeler: (1) `REQUIRES drivers esp_driver_gpio`; (2) her bring-up'ın commit'lenen
`sdkconfig.defaults`'u, en az `CONFIG_ESPTOOLPY_FLASHSIZE_4MB=y`, README'de de yazılı; (3) D1'e ek kural;
(4) kartın portu COM9.

## 4. Uygulama (uygulayıcı)

### Değişen dosyalar

- `tools/idf.ps1`: argümanlarda `-C`, `--project-dir` ya da `--project-dir=<yol>` varsa depo kökünde,
  yoksa eskisi gibi `firmware/` klasöründe çalışır. Kullanım yorumuna bring-up örnekleri (build, `-p COM9 flash`)
  eklendi. Dosyanın BOM'u ve CRLF satır sonları korundu.
- `bringup/blink_idf/CMakeLists.txt` (yeni): `EXTRA_COMPONENT_DIRS` = `${CMAKE_CURRENT_LIST_DIR}/../../firmware/components`,
  `set(COMPONENTS main)`, `project(blink_idf)`.
- `bringup/blink_idf/sdkconfig.defaults` (yeni): `CONFIG_ESPTOOLPY_FLASHSIZE_4MB=y`.
- `bringup/blink_idf/main/CMakeLists.txt` (yeni): `SRCS "main.c"`, `REQUIRES drivers esp_driver_gpio`.
- `bringup/blink_idf/main/main.c` (yeni): `gpio_config` (çıkış, pull yok, kesme yok; maske `BIT64(PD_PIN_LED_ERR)`),
  açılışta LED sönük + başlık satırı `blink_idf: GPIO2, 1000 ms`, sonsuz döngüde seviye değiştir →
  `LED 1 (n=1)`, `LED 0 (n=2)`, … → `vTaskDelay(pdMS_TO_TICKS(BLINK_PERIOD_MS))`. Bütün GPIO çağrıları
  `ESP_ERROR_CHECK` içinde.
- `.gitignore`: `bringup/*/sdkconfig`, `bringup/*/sdkconfig.old`.
- `bringup/README.md` (yeni): yapı, `sdkconfig.defaults` kuralı, `-C` ile komutlar (COM9), monitör + Ctrl+],
  BOOT notu, 5.1–5.10 listesi ve durumları, kanıt dosyası adı.
- `AGENTS.md`: Komutlar tablosuna "Bring-up derleme" ve "Bring-up yükleme" satırları (yalnızca ekleme).
- `firmware/components/**`, `firmware/main`, `firmware/sdkconfig`, core, host_tests, tools/*.py: dokunulmadı.

### Verilen kararlar

- `idf.ps1`'de `-C` araması `-ccontains` ile büyük/küçük harf duyarlıdır (PowerShell'in `-contains`'i duyarsızdır;
  ileride idf.py'a geçilebilecek başka bir küçük `-c` seçeneği yanlışlıkla depo köküne geçirmesin).
  `--project-dir=<yol>` biçimi de tanınır (click bu biçimi kabul ediyor; aşağıda denendi).
- LED'in sönük seviyesi `main.c`'de `LED_OFF_LEVEL (!PD_LED_ON_LEVEL)` olarak türetildi; board_pins.h'e
  "OFF" sabiti eklenmedi (drivers/'a dokunulmadı). 5.2'de `led` sürücüsü yazılırken board_pins.h'e
  eklenmesi düşünülebilir.
- Satırdaki `LED 1` / `LED 0` mantıksal durumdur (1 = yanık), pin seviyesi değil; aktif yüksek kartta ikisi aynı.
- `app_config.h`'ten alınacak sayı çıkmadı (konsol hızı ESP-IDF varsayılanı 115200 = `PD_UART_BAUD`, sdkconfig
  ile değiştirilmedi). Bring-up'a özel tek sabit `BLINK_PERIOD_MS` (D1).
- `bringup/.gitkeep` olduğu gibi bırakıldı (artık klasör dolu; silinmesi isteğe bağlı).
- Plan dışı karar yok; bölüm 8'e ekleme yapılmadı.

### Doğrulama

| Komut | Sonuç |
|---|---|
| `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\blink_idf build` | Çıkış 0, `Project build complete`; günlükte `warning` sayısı 0; `blink_idf.bin binary size 0x22fb0 bytes ... (86%) free` |
| `build/project_description.json` → `build_components` | 32 bileşen; projeden yalnızca `drivers` ve `main` (`core`, `app`, `services` derlenmedi) |
| `bringup/blink_idf/sdkconfig` içinde `FLASHSIZE` | `CONFIG_ESPTOOLPY_FLASHSIZE_4MB=y` (satır 403), `CONFIG_ESPTOOLPY_FLASHSIZE="4MB"` |
| `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 --project-dir=bringup\blink_idf build` | Çıkış 0, `Project build complete` (`=` biçimi de çalışıyor) |
| `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 build` (ana firmware, `-C` yok) | Çıkış 0, `Project build complete`; `firmware.bin binary size 0x27a10 bytes ... (85%) free`; uyarı yok |
| `cmake --build build_host` ardından `ctest --test-dir build_host --output-on-failure` | Derleme çıkış 0; `100% tests passed, 0 tests failed out of 11` |
| `python -m unittest discover tools/tests` | `Ran 41 tests ... OK` |
| `git check-ignore -v bringup/blink_idf/sdkconfig bringup/blink_idf/build/blink_idf.bin` | `.gitignore:6:bringup/*/sdkconfig`, `.gitignore:1:build/` (ikisi de yok sayılıyor) |
| `git status --short --untracked-files=all bringup` | Yalnızca README.md, blink_idf/CMakeLists.txt, main/CMakeLists.txt, main/main.c, sdkconfig.defaults |

Karta yükleme ve monitör çalıştırılmadı (kullanıcıya kalır).

#### Düzeltme turu (bölüm 7 kararları: G1, C1/G2, C2, C3, C4, C5)

Değişen dosyalar: `tools/idf.ps1` (bitişik `-C<yol>`, `-clike`; BOM + CRLF korundu: 53/53 satır CRLF),
`bringup/README.md` (G1, C2, C3, C5 notları), `docs/yol-haritasi.md` (C4: yalnızca gönderme notu eklendi,
var olan metin silinmedi; dosyanın `\<`, `\>` kaçış üslubuna uyuldu).

| Komut | Sonuç |
|---|---|
| Algılama mantığı, PowerShell'de 9 argüman dizisiyle (`build`; `-p COM9 flash`; `-C x build`; `-Cx build`; `-c foo build`; `--project-dir x build`; `--project-dir=x build`; `--ccache build`; `--cmake-warn-uninitialized build`) | Sırayla `False, False, True, True, False, True, True, False, False` (küçük `-c` ve `--c…` seçenekleri yakalanmıyor) |
| `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\blink_idf build` | Çıkış 0, `Project build complete`; `blink_idf.bin binary size 0x22fb0`; `warning` yok |
| `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -Cbringup\blink_idf build` (bitişik) | Çıkış 0, `Project build complete`; `blink_idf.bin binary size 0x22fb0` (tur 1'de çıkış 2 idi) |
| `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 build` (ana firmware) | Çıkış 0, `Project build complete`; `firmware.bin binary size 0x27a10`; `warning` yok |
| `cmake --build build_host` ardından `ctest --test-dir build_host --output-on-failure` | Derleme çıkış 0; `100% tests passed, 0 tests failed out of 11` |
| `python -m unittest discover tools/tests` | `Ran 41 tests ... OK` |

### Açık sorular / kart gerektiren adımlar

Kart (kullanıcı, normal PowerShell, depo kökünde; kart COM9'da):

1. Gerekirse derle: `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\blink_idf build`
2. Yükle: `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\blink_idf -p COM9 flash`
   - Görülmeli: `Hash of data verified.` ve `Hard resetting via RTS pin...`. "Connecting..." takılırsa BOOT tuşu basılı tutulur.
3. Monitör: `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\blink_idf -p COM9 monitor`
   - Görülmeli: açılış günlüğünden sonra `blink_idf: GPIO2, 1000 ms`, ardından saniyede bir
     `LED 1 (n=1)`, `LED 0 (n=2)`, `LED 1 (n=3)`, … ; `n` atlamadan artıyor.
   - Kart üstü LED (GPIO2) 1 s yanık, 1 s sönük (2 s periyot); `LED 1` satırında yanık, `LED 0` satırında sönük.
   - Kartın EN tuşuna basınca başlık satırı yeniden geliyor ve `n` 1'den başlıyor.
   - Çıkış: Ctrl+].
4. Bitti kriteri: LED 1 s aralıkla yanıp sönüyor ve satırlar görülüyor. Monitör çıktısının ilk ~10 satırı +
   gözlem `docs/test_records/2026-12-08_blink_idf.txt`'ye yazılır.
5. Yükleme/monitör komutları (`-C` + `-p COM9 flash|monitor`) henüz kartta denenmedi; README'de bu not düşüldü.
   Kart denemesinden sonra README'deki "Durum" satırı ve 5.1 satırı güncellenmeli.

## 5. İnceleme – Claude (reviewer)

### Tur 1
Test:
- `cmake --build build_host` + `ctest --test-dir build_host --output-on-failure` → 11/11 geçti
- `python -m unittest discover tools/tests` → `Ran 41 tests ... OK`
- `tools\idf.ps1 build` (ana firmware, `-C` yok) → çıkış 0, `firmware.bin 0x27a10`, `warning:` 0
- `tools\idf.ps1 -C bringup\blink_idf -B <scratchpad>\blink_clean build` (sıfırdan temiz derleme) → çıkış 0,
  `blink_idf.bin 0x22fb0`, `warning` 0; `build_components`: projeden yalnızca `drivers` + `main`
  (`core`/`app`/`services` yok), geri kalan 30'u ESP-IDF ortak bileşenleri
- `tools\idf.ps1 --project-dir bringup/blink_idf -B <scratchpad> size` → çıkış 0 (ayrı `--project-dir` + `/` ayırıcı çalışıyor)
- `tools\idf.ps1 -Cbringup\blink_idf ... size` (bitişik yazım) → çıkış 2, `Project directory C:\esp\peakdetect\firmware\bringup\blink_idf does not exist` (C1)
- `bringup/blink_idf/sdkconfig` → satır 403 `CONFIG_ESPTOOLPY_FLASHSIZE_4MB=y`; `git ls-files bringup` üretilen `sdkconfig`'i içermiyor
- Karta yükleme yapılmadı (talimat gereği).

Genel: `idf.ps1` değişikliği `-C` verilmeyen eski kullanımı bozmuyor (ana firmware derlemesi aynı boyutta geçti).
CMake kalıbı (`EXTRA_COMPONENT_DIRS` mutlak yol + `set(COMPONENTS main)` + `main` içinde `REQUIRES`) sonraki
bring-up'lar için doğru; `REQUIRES core` gibi eklemeler de bağımlılıkla gelir. `main.c` plana uygun: pin ve aktif seviye
`board_pins.h`'ten, tek yerel sabit `BLINK_PERIOD_MS` (D1, birim yorumlu), bütün GPIO dönüşleri `ESP_ERROR_CHECK`
içinde, `PRIu32`, Türkçe yorum. `.gitignore` ve AGENTS.md eklemesi yalnızca ekleme.

- C1 | KÜÇÜK | tools/idf.ps1:41-42 | idf.py (click) `-C` değerini bitişik de kabul eder (`-Cbringup\blink_idf`), ama betik yalnızca ayrı `-C`'yi tanır; bu yazımda cwd `firmware/` kalır ve yol `firmware\bringup\...` olarak çözülür. Sonuç sessiz yanlış derleme değil, açık hata (çıkış 2) | İsteğe bağlı: `-ccontains '-C'` yanında `"$_" -clike '-C?*'` de aranabilir; ya da README/kullanım yorumuna "`-C` ile yol arasında boşluk bırakın" notu yeterli.
- C2 | KÜÇÜK | bringup/README.md:25 | "blink_idf'te yalnızca `drivers` + `esp_driver_gpio` derlenir" ifadesi eksik: ESP-IDF'in ortak bileşenleri de (freertos, esp_system, newlib, log … toplam 32 bileşen) derleniyor; doğru olan "projenin bileşenlerinden yalnızca `drivers`" | "firmware/components'ten yalnızca `drivers` derlenir; `core`, `app`, `services` derlenmez (ESP-IDF'in ortak bileşenleri her zaman gelir)" biçiminde düzeltin.
- C3 | KÜÇÜK | bringup/README.md:26-28 | "Bring-up klasöründe yalnızca `main.c` vardır. Sürücü kodu drivers/ içine yazılır; … kartta denenen kod ürün firmware'inin kodunun aynısıdır" kuralı, LED'i doğrudan `main.c`'den süren blink_idf (D2) ile çelişiyor gibi okunuyor | Bir cümle ekleyin: "İstisna: 5.1 blink_idf yalnızca yükleme zincirini kanıtlar, ESP-IDF GPIO'yu doğrudan `main.c`'den kullanır (D2)."
- C4 | KÜÇÜK | docs/yol-haritasi.md:272-273 (değişiklik dışı, var olan metin) | Yol haritası bring-up için hâlâ `idf.py -p COM5 flash monitor` diyor; AGENTS.md "idf.py'ı doğrudan çağırma" kuralı ve yeni `bringup/README.md` (`tools\idf.ps1 -C bringup\<ad> -p COM9 flash`, monitör ayrı) ile uyumsuz. Okuyan ekip üyesi `firmware/` dışındaki projeyi nasıl seçeceğini yol haritasından öğrenemez | Yönetici kararı: yol haritasındaki o iki satıra "komutlar için bkz. `bringup/README.md`" göndermesi eklenebilir (kapsamda listelenmediği için onay ister).
- C5 | KÜÇÜK | bringup/blink_idf/CMakeLists.txt:8 (kalıp notu) | `set(COMPONENTS main)` ile bring-up'lar `firmware/main/Kconfig.projbuild`'daki `CONFIG_PD_LOG_MODE_ENABLE` / `CONFIG_PD_WIFI_ENABLE` seçeneklerini görmez (bu Kconfig `firmware/main`'de, ortak bileşende değil). Bugün yalnızca `firmware/main/main.c` kullanıyor, sorun yok; ileride `drivers/`/`services/` bu seçeneklere `#ifdef` ile bağlanırsa bring-up'ta sessizce kapalı derlenir (doğrulanmadı, ileriye dönük) | Şimdilik değişiklik gerekmez; README'deki yapı bölümüne "`CONFIG_PD_*` seçenekleri bring-up'ta yoktur; gerekirse Kconfig ortak bir bileşene taşınır" notu düşülebilir.

### Tur 2
Test:
- `cmake --build build_host` + `ctest --test-dir build_host --output-on-failure` → 11/11 geçti
- `python -m unittest discover tools/tests` → `Ran 41 tests ... OK`
- `tools\idf.ps1 -Cbringup\blink_idf -B <scratchpad>\blink_r2 build` (bitişik `-C`, sıfırdan temiz derleme) → çıkış 0,
  `blink_idf.bin 0x22fb0`, `warning` 0 (tur 1'de bu yazım çıkış 2 idi)
- `tools\idf.ps1 -C bringup\blink_idf build` (yerinde) → çıkış 0, `blink_idf.bin 0x22fb0`, `warning` 0
- `tools\idf.ps1 build` (ana firmware, `-C` yok) → çıkış 0, `firmware.bin 0x27a10` (tur 1 ile aynı), `warning` 0
- `tools\idf.ps1 -c bringup\blink_idf size` (küçük `c`) → depo köküne geçmedi; idf.py `Error: No such option: -c`, çıkış 2
- Algılama mantığı, betiğin koşulu ayrı bir `.ps1`'e kopyalanıp gerçek `powershell -NoProfile -File ...` çağrısıyla
  (yani `$args` PowerShell'in kendi ayrıştırmasından geçerek) denendi: `build` → False; `-p COM9 flash` → False;
  argümansız → False; `-C x build` → True; `-Cx build` → True; `-C:x build` → True (PowerShell `-C` ve `x` diye böler);
  `"-C" "x" build` → True; `--project-dir x` → True; `--project-dir=x` → True; `-c foo` → False;
  `--PROJECT-DIR x` → False (click de büyük/küçük harf duyarlı, idf.py zaten reddeder); `--ccache`, `-w`, `-B b`,
  `-D CMAKE_X=1` → False
- Karta yükleme yapılmadı (talimat gereği).

Eski bulgular:
- C1 | kapandı | `tools/idf.ps1:44-46`: bitişik `-C<yol>` `-clike '-C*'` ile tanınıyor, gerçek derlemeyle doğrulandı; kullanım yorumuna satır eklendi (satır 16).
- C2 | kapandı | `bringup/README.md:24-27`: ifade karardaki gibi (projenin kendi bileşenlerinden yalnızca `main` + `REQUIRES`; ESP-IDF ortak bileşenleri her zaman).
- C3 | kapandı | `bringup/README.md:31-32`: 5.1 istisnası (D2) alt madde olarak eklendi.
- C4 | kapandı | `docs/yol-haritasi.md:277-278`: gönderme notu eklendi, var olan metin değişmedi; `\<`, `\>` kaçışları dosyanın üslubuyla uyumlu (Markdown'da `-C bringup\<ad>` olarak görünür). Satır `-C` ile başlıyor ama tireden sonra boşluk olmadığı için liste maddesi olarak ayrıştırılmaz.
- C5 | kapandı | `bringup/README.md:33-36`: `CONFIG_PD_*` notu eklendi.
- G1 | kapandı | `bringup/README.md:44-46`: `sdkconfig.defaults` değişirse üretilen `sdkconfig` silinip yeniden derlenir kuralı eklendi.
- G2 | kapandı | `tools/idf.ps1:44-46`: üç koşul da duyarlı (`-clike`, `-ceq`, `-clike`); duyarsız `-like` kalmadı.

Yeni sorun aranan yerler: `-C` verilmeyen eski kullanım değişmedi (ana firmware aynı boyutta geçti). `-clike '-C*'`
bir seçeneğin değeri `-C` ile başlarsa (ör. `monitor --print-filter "-C*"`) de True döner (denemede True); bu durumda
betik depo kökünde çalışır ve idf.py proje klasörü olarak depo kökünü alır. Gerçekçi bir kullanım olmadığı ve
sonuç sessiz yanlış derleme değil, açık hata olacağı için bulgu yazılmadı (depo kökünde `CMakeLists.txt` yok,
idf.py orada proje bulamaz). `idf.ps1` dizinde LF, çalışma kopyasında CRLF (`core.autocrlf=true`, `main` ile aynı düzen).

BULGU YOK

## 6. İnceleme – Gemini (gemini-reviewer)

### Tur 1

G1 | ÖNEMLİ | bringup/README.md:34-35 | ESP-IDF'te `bringup/<ad>/sdkconfig` bir kez üretildikten sonra `sdkconfig.defaults` değişiklikleri sonraki derlemelerde var olan `sdkconfig` üzerine uygulanmaz (`fullclean` da `sdkconfig`'i silmez), README bunu belirtmediği için yeni ayar sessizce etkisiz kalabilir | "bir ayar değişecekse `sdkconfig.defaults` değiştirilir" cümlesine önce üretilen `bringup/<ad>/sdkconfig` dosyasının silinip yeniden derlenmesi gerektiği notunu ekle
G2 | KÜÇÜK | tools/idf.ps1:41-42 | Satır 40'ta büyük/küçük harf duyarlılığı vurgulanırken satır 42'de duyarsız `-like` kullanılmış ve `idf.py`'nin kabul ettiği bitişik `-C<yol>` biçimi (ör. `-Cbringup\blink_idf`) tanınmadığı için `firmware/` altında yanlış yol arar | Satır 42'de `-clike '--project-dir=*'` kullan ve bitişik kısa seçenek için `-or ("$_" -clike '-C?*')` koşulunu ekle

### Tur 2

BULGU YOK

## 7. Karar ve düzeltmeler

| Bulgu | Yönetici kararı | Uygulayıcı yanıtı |
|---|---|---|
| G1 (ÖNEMLİ) | DÜZELT: README'ye kural: `sdkconfig.defaults` değişirse o bring-up'ın üretilmiş `bringup/<ad>/sdkconfig` dosyası silinip yeniden derlenir (ESP-IDF var olan değerin üzerine yazmaz). | DÜZELTİLDİ: `bringup/README.md` Yapı bölümüne madde eklendi: `sdkconfig.defaults` değişirse `bringup/<ad>/sdkconfig` silinip yeniden derlenir; ESP-IDF var olan değerin üzerine yazmaz, `fullclean` da silmez. |
| C1 / G2 (KÜÇÜK) | DÜZELT: `idf.ps1` bitişik `-C<yol>` biçimini de tanısın (büyük harf duyarlı, `-C` ile başlayan argüman). Kullanım yorumunda bir satır. | DÜZELTİLDİ: `idf.ps1` koşulu tek `Where-Object` içinde `-clike '-C*'` (ayrı ve bitişik `-C`), `-ceq '--project-dir'`, `-clike '--project-dir=*'`; hepsi büyük/küçük harf duyarlı (G2'deki `-like` da giderildi). `--` ile başlayan argümanlar ve küçük `-c` yakalanmıyor (9 durumlu denemeyle doğrulandı). Kullanım yorumuna bitişik yazım satırı eklendi. `-Cbringup\blink_idf build` → çıkış 0. |
| C2 (KÜÇÜK) | DÜZELT: README ifadesi "projenin kendi bileşenlerinden yalnızca main + REQUIRES ettikleri; ESP-IDF'in ortak bileşenleri her zaman derlenir" olsun. | DÜZELTİLDİ: README'de ifade "projenin kendi bileşenlerinden (`firmware/components`) yalnızca `main` ve `REQUIRES` ile istedikleri (blink_idf'te yalnızca `drivers`); ESP-IDF'in ortak bileşenleri (ve `esp_driver_gpio` gibi istenen sürücüler) her zaman derlenir" oldu. |
| C3 (KÜÇÜK) | DÜZELT: README'ye istisna notu: 5.1 (`blink_idf`) ESP-IDF'in hazır GPIO sürücüsünü doğrudan `main.c`'den çağırır (D2); 5.2'den itibaren sürücü kodu `drivers/`'ta. | DÜZELTİLDİ: README'de "yalnızca `main.c`" maddesinin altına istisna alt maddesi eklendi (5.1 `blink_idf` ESP-IDF GPIO'yu doğrudan `main.c`'den çağırır, D2; 5.2'den itibaren sürücü kodu `drivers/`'ta). |
| C4 (KÜÇÜK) | DÜZELT (yalnızca gönderme): `docs/yol-haritasi.md` Adım 5'teki komut paragrafına "Bu depoda komutlar `tools\idf.ps1` üzerinden çalışır, bkz. `bringup/README.md`" notu eklensin; var olan metin silinmez. | DÜZELTİLDİ: `docs/yol-haritasi.md` Adım 5 komut paragrafının (BOOT cümlesi) hemen ardına "Not: Bu depoda komutlar tools\idf.ps1 üzerinden çalışır (bring-up projesi -C bringup\<ad> ile seçilir); bkz. bringup/README.md." eklendi; var olan metin değişmedi, CRLF korundu. |
| C5 (KÜÇÜK) | DÜZELT (yalnızca belge): README'ye not: `set(COMPONENTS main)` yüzünden bring-up'lar `firmware/main/Kconfig.projbuild`'deki `CONFIG_PD_*` seçeneklerini görmez; bir sürücü bunlara bağlanırsa o bring-up'ta ayrıca ele alınmalı. | DÜZELTİLDİ: README Yapı bölümüne not eklendi: `set(COMPONENTS main)` yüzünden `CONFIG_PD_LOG_MODE_ENABLE` / `CONFIG_PD_WIFI_ENABLE` gibi `CONFIG_PD_*` seçenekleri bring-up'ta yok (Kconfig `firmware/main`'de); bir sürücü/servis `#ifdef` ile bağlanırsa o bring-up'ta ayrıca ele alınmalı, yoksa sessizce kapalı derlenir. Kod değişikliği yok. |

## 8. Ekip onayı bekleyen kararlar

- D1 (yönetici): Bring-up'a özel sabitler (ör. `BLINK_PERIOD_MS`) `app_config.h`'e değil, o bring-up'ın
  `main.c` başına adlandırılmış ve birimli olarak yazılır; ürün firmware'i kullanmadığı için ortak dosya kirlenmez.
  Ek (Ece, 2026-12-08): gerçek firmware'de de kullanılacak sayılar `app_config.h`'ten alınır; `main.c`'ye yalnızca
  o bring-up'a özel sabitler yazılır. **Onaylandı, 8 Aralık 2026.**
- D2 (kullanıcı seçti): 5.1'de LED, `main.c`'den doğrudan ESP-IDF GPIO sürücüsüyle sürülür; `drivers/`'a kod
  eklenmez. Register seviyesindeki `led` sürücüsü 5.2'de `drivers/`'a girer. **Onaylandı, 8 Aralık 2026.**
- D3 (yönetici): Bring-up `main.c`'si pin için `board_pins.h`'i içerir (AGENTS: "pinler yalnızca board_pins.h'te";
  board_pins.h başlığı "sadece drivers katmanı kullanır" diyor, bring-up sürücü deneme programı sayılır). **Onaylandı, 8 Aralık 2026.**
- D4 (kullanıcı seçti): `tools\idf.ps1` `-C` yolunu depo köküne göre çözer. **Onaylandı, 8 Aralık 2026.**
- D5 (yönetici + Ece): Bring-up projelerinin üretilen `sdkconfig`'i commit'lenmez; her bring-up'ın commit'lenen bir
  `sdkconfig.defaults`'u vardır, en az `CONFIG_ESPTOOLPY_FLASHSIZE_4MB=y`. **Onaylandı, 8 Aralık 2026.**
- D6 (Ece, kart testi): Kartta yerleşik hata LED'i yok; GPIO2'ye 220 Ω dirençle harici sarı LED eklendi ve
  blink_idf ile doğrulandı. Öneri belgesi ve rapordaki 'On-board LED' satırı 'harici sarı LED, GPIO2' olarak
  düzeltilecek. `board_pins.h`'te `PD_PIN_LED_ERR` yorumu güncellendi (değer aynı). **Onaylandı, 8 Aralık 2026.**

## 9. Sonuç

- Son doğrulama (yönetici, düzeltme turundan sonra):
  - `tools\idf.ps1 -C bringup\blink_idf build` → "Project build complete", çıkış 0, uyarı yok
  - `tools\idf.ps1 -Cbringup\blink_idf build` (bitişik) → çıkış 0
  - `tools\idf.ps1 build` (ana firmware) → çıkış 0, uyarı yok
  - `ctest --test-dir build_host` → 11/11 geçti; `python -m unittest discover tools/tests` → Ran 41 tests, OK
- İnceleme: 2 tur. Tur 1: Claude 5 KÜÇÜK, Gemini 1 ÖNEMLİ + 1 KÜÇÜK → hepsi düzeltildi. Tur 2: Claude ve Gemini BULGU YOK.
- Kart testi (5.1 bitti kriteri): GEÇTİ (kullanıcı, COM9) → `docs/test_records/2026-12-08_blink_idf.txt`.
  Kartta yerleşik LED yok; GPIO2'deki harici sarı LED ile doğrulandı (D6).
- Commit: kullanıcı onayıyla (2026-12-08), dal `bringup/blink_idf`, PR açıldı. D1–D6 ekipçe onaylandı.
- Özet: İlk bring-up projesi ve `bringup/` kalıbı kuruldu (ayrı ESP-IDF projesi, `EXTRA_COMPONENT_DIRS`,
  `set(COMPONENTS main)`, commit'lenen `sdkconfig.defaults`, tek `main.c`); `idf.ps1` `-C`'yi depo köküne göre çözüyor.

# PeakDetect – Ajan Kuralları

Bu dosyayı hem Claude Code (`CLAUDE.md` üzerinden) hem Antigravity CLI (`agy`) okur.
Kurallar değişirse yalnızca burayı değiştirin; iki araç da aynı kuralları görür.

## Proje

CENG424 Embedded System Design dönem projesi. Bileğe takılan ESP32-WROOM-32 DevKit +
MPU-6500 IMU (I²C) üç hareketi tanır:

| Hareket | Büyü | Cihazdaki tepki |
|---|---|---|
| Bilek silkme | WEB | Yeşil LED + kısa ses |
| Ani yukarı kaldırma | ICE | Mavi LED + yükselen ses |
| Sert öne itme | FIRE | Kırmızı LED + alçalan ses |

Her kabul edilen hareket UART'tan bir `EVT` satırı olarak gider. Tarayıcıdaki ekran oyunu
(Web Serial) bu satırları ve nişan için `AIM` satırlarını okur.

- Ekip: Muhammet Yasin Uysal (lider), Betül Sarı, Ece Akın. İşleri birlikte yapıyoruz.
- Araçlar: ESP-IDF v5.5.6, C11, Windows. PC testleri: WinLibs gcc + CMake + Unity. Python ≥ 3.10.

## Önce bunları oku

| Belge | İçerik |
|---|---|
| `docs/yol-haritasi.md` | Adım adım iş sırası ve her adımın "bitti" kriteri |
| `docs/proposal.md` | Hocaya verilen öneri (İngilizce): gereksinimler, pinler, register tabloları, test planı |
| `docs/oyun-mvp-plani.md` | Ekran oyunu ve AIM satırı kararları |
| `docs/protocol.md` | UART satırları ve 16 byte'lık log çerçevesi. Protokolün tek doğru kaynağı |
| `README.md` | Kurulum ve komutlar |

## Şu anki durum (15 Aralık 2026)

- Adım 0–4 bitti: 7 core modülü, host testleri, `signals`/`replay`, Python araçları. Hepsi geçiyor.
- Protokol Sürüm 2: `AIM` satırı tanımlandı (`line_aim`, `pdproto`, `event_check` + testler).
- Devre kuruldu, kart elimizde (COM9). `services/`, `app/` henüz boş (placeholder).
- Adım 5.1 `blink_idf` bitti; `bringup/` yapısı kuruldu (`bringup/README.md`). Kartta yerleşik LED yok:
  GPIO2'de harici sarı LED (220 Ω).
- Adım 5.3 `uart_boot` bitti: `drivers/` içinde `uart_link` (beklemeyen satır yazma) ve `sysinfo`. Bring-up'larda
  bootloader/uygulama log'u NONE; ESP32 ROM açılış metni kapatılamaz, `event_check` onu `atlanan` sayar (`pdproto.ROM_BOOT_PREFIXES`).
- `aim_tracker` core modülü bitti (26 test); eksen işaretleri kartla doğrulanacak (D2).
- Adım 5.2 `led_reg` bitti: `drivers/` içinde register seviyesinde `led` sürücüsü (`gpio_*` API'si yok). Register dökümü `#` önekli satırlarla.
- Adım 5.6 `tick_reg` bitti: `drivers/` içinde register seviyesinde `timebase` (TG0 T0, 200 Hz, IRAM ISR, görev bildirimi).
  Kartta 50 s, 10 000 bildirim, 0 kaçan, aralık 5000 µs. TG0'da esp_timer (LAC) ve TWDT (MWDT) ile paylaşım: yalnızca INT_ENA/INT_CLR.
- Adım 5.10 `stream` bitti: Protokol Sürüm 3 (flags bit 5 = sensör okunamadı), `uart_link_write_bytes`, LOG modunda 200 Hz
  ham çerçeve. 2 dk kayıt: 23 938 çerçeve, 0 checksum, kayıp %0.067. İlk gerçek veri.
- Adım 5.7 `button_reg` bitti: register seviyesinde `button` (GPIO4 pull-up RTCIO TOUCH_PAD0 RUE/RDE ile, IO_MUX değil;
  her iki kenar). En uzun zıplama 0.27 ms, 30 ms debounce güvenli. Ürün ISR'ı yalnızca bayrak kaldıracak.
- Adım 5.8 `tones` bitti: register seviyesinde `buzzer` (LEDC LSTIMER0 + LSCH0, 10 bit, 10.8 DIV_NUM, %50 duty,
  GPIO18 matris `LEDC_LS_SIG_OUT0_IDX`). PCNT ile 500..2400 Hz'in 6'sı da sapma `+0.00%` ölçüldü ve kulakla duyuldu.
- `calibration` core modülü eklendi (21 test); servis katmanı (NVS, CAL satırı, desen) sonra.
- `event_reporter` core modülü eklendi (22 test); `sampling_task` bağlantısı sonra.
- `button_handler` core modülü eklendi (14 test); servis katmanı (GPIO4 ISR bayrağı + 200 Hz seviye örnekleme) sonra.
- `feedback_player` core modülü eklendi (23 test); servis katmanı (led + buzzer sürücülerine bağlama) sonra.
- Servisler: `svc_button`, `svc_feedback`, `svc_report`; kart denemesi `bringup/svc_demo`.
- Ekran oyunu iskeleti (game/): protocol.js, aim_map.js, fare/klavye girişi.
- Oyun mantığı (game_logic.js) eklendi: M1 – oyun fare ve klavyeyle oynanıyor.
- Oyunda Web Serial bağlantısı ve kayıt oynatma eklendi; kartla oynama M3'te.
- 4.1b: ana firmware uçtan uca (app_mode + sampling_task); açılışta otomatik kalibrasyon; LOG/NVS/tam fault_monitor 2.6'da.
- M3 (v0.1): oyun karttan bağlanıyor, tanıma Adım 8'de.
- LOG modu (`raw_logger`) eklendi: butona basılı açılış → ikili çerçeve akışı, buton işareti bit 2.
- settings_store (NVS): hassasiyet ve uzun basış kalibrasyonu kalıcı; yazma ayrı görevde.
- analyze.py (dagilim / esik / dogrula) ve replay --th eklendi.
- fault_monitor (2.6): hata zinciri core'da karar veriyor – 3 hata → veri yolu kurtarması, +3 → FAULT (ERR + sarı LED),
  1 s aynı örnek → STUCK, döngü aşımı → ERR,OVERRUN; FAULT'ta 250 ms'de bir kurtarma + yeniden kurulum + WHO_AM_I,
  RUN'dan girilen FAULT 5 s sürerse watchdog reset'i; açılışta sensör yoksa da denemeler sürer.
- G1 (sahne yöneticisi): `game/scene_manager.js` ve `shooter_scene.js` eklendi, mevcut oyun sahneye taşındı (54 oyun testi).
- G2 (oyun seçim menüsü): `menu_logic.js` (genel seçici), `menu_scene.js`, `fruit_scene.js` (Peak Slice yer tutucu), `input.js` (`keyToHubEvent`, `via`/`nav`/`click`/`menu`) ve `shooter_scene.js` oyun bitti düğmeleri eklendi (64 oyun testi).
- G3 (Peak Slice saf mantık): `game/fruit_logic.js` ve `game/tests/fruit_logic.test.js` eklendi (parabolik doğum, bıçak izi, hız eşiği + çizgi–daire kesme, bomba, kombo, 20 s seviye artışı; 81 oyun testi).
- G4 (Peak Slice çizim + sahne, MF1): `game/fruit_render.js`, `game/fruit_scene.js` ve `game/tests/fruit_render.test.js` eklendi; Peak Slice fareyle oynanıyor, en yüksek skor `localStorage`'da ve menüde gösteriliyor (89 oyun testi).
- B1 (kesme modu, Protokol Sürüm 4): PC → kart ilk komutu (`AIMMODE,FREE` / `AIMMODE,HOLD`) eklendi; `core/cmd_parser`, `aim_set_free` (dondurmasız mod, `aim_reset` korur), `line_aimmode` / `reporter_aimmode`, `app.c` UART RX okuma + FREE'de hareket LED/buzzer susturma, `pdproto` + `event_check --send` ve sabit AIM serisi raporu.
- B2 (oyun kesme modu): `protocol.js` `AIMMODE` ayrıştırma, saf `game/aim_mode.js` denetleyicisi (bağlantı/BOOT yeniden gönderimi, 1 s × 3 tekrar deneme), `serial.js` `sendLine` + `onBoot`/`onAimMode`, `fruit_scene` enter→`FREE`/exit→`HOLD`, üst panel nişan modu rozeti ve onaysız uyarısı eklendi (102 oyun testi).
- G6 (ikinci oyun belgeleri, MF2 tamam): `game/README.md`, `docs/oyun-mvp-plani.md`, `docs/ikinci-oyun-plani.md` (tamamlandı; G5 gerekmedi, kart B1 sonuçları ve bilinen küçük `event_check` notları eklendi) ve `docs/rapor-ek-ozellikler.md` güncellendi/eklendi.
- G7a (Neon Arcade HTML çerçevesi): `game/index.html`, `game/main.js` ve `game/menu_scene.js` güncellendi; üst `.panel` sağ altta `D` ile açılan geliştirici paneline taşındı (`localStorage` `'pd.devPanel'`), çerçevesiz tam pencere 960:600 canvas + Rajdhani fontları, 6 durumlu bağlantı rozeti (`getConnectionBadgeState`), üst orta kapatılabilir bildirim (toast) ve 4 yeni test eklendi (107 oyun testi).
- G7b (Neon Arcade canvas görünümü): `menu_scene.js`, `menu_logic.js`, `render.js`, `shooter_scene.js`, `fruit_render.js`, `index.html` ve `main.js` güncellendi; radyal mor zemin + retro güneş + pembe/camgöbeği perspektif ızgara, Audiowide parlayan `PEAKDETECT` başlığı, simgeli/parlayan neon menü kartları (Web Shooter yeşil, Peak Slice turuncu), iki oyunun Neon Arcade HUD + oyun bitti ekranları (sağ üst rozetle çakışmayan skor yerleşimi) ve `<kbd>` tuş kutulu ipucu satırı eklendi (107 oyun testi).
- 6 oyunluk Neon Arcade paketi tamamlandı ve `main`'e birleştirildi (161 oyun testi; 2–6. oyunlar elde tutulan kart / fareyle `AIMMODE,FREE` modunda oynanır):
  - **1. Web Shooter** (`shooter_scene.js`, `effects.js`, `render.js`): neon kırmızı tuğlalı duvar, neon düşmanlar ve parlayan `WEB`/`ICE`/`FIRE` efektleri.
  - **2. Meyve Kılıcı** (`fruit_*`, eski adı Peak Slice): hızlı süpürmeyle meyve kesme.
  - **3. Işık Yılanı** (`serpent_*`, eski adı Neon Serpent): 8 özgün ve anlamlı ücretsiz kostümlü **Solucan Mağazası** (`Kuzey Işıkları`, `Anadolu Ateşi`, `Ege Derinliği`, `Gece Orkidesi`, `Zümrüt Anka`, `Gökkuşağı Prizması`, `Samanyolu`, `Boğaz Gün Batımı`; `localStorage` `'peakdetect.neonserpent.skin'`).
  - **4. Kule Tırmanışı** (`tower_*`, eski adı Neon Tower): 3 kule + şehir maskotları — Galata Kulesi (**Kedi**), İzmir Saat Kulesi (**Simit**), Bursa Tophane (**Tahanlı Pide**, gerçekçi taş fırın tasarımı).
  - **5. Tuğla Fırtınası** (`brick_*`, eski adı Neon Brick): 5 retro neon tuğla dizilimi, zırhlı/altın tuğlalar, kombo ve 4 power-up (`W`, `3×`, `F`, `+`).
  - **6. Büyük Lokma** (`frenzy_*`, eski adı Neon Frenzy): *Feeding Frenzy* tarzı 5 kademeli büyüme, yumuşak su altı hızı, gerçekçi 3D dönen balıklar ve köpekbalıkları (Resif, Kaplan, Büyük Beyaz, Megalodon), saldıran avcılar ve başta sakin olup zamanla artan zorluk eğrisi (`getDifficultyProfile`).
- Menü başlığı sadeleştirildi (sol üstte yalnızca `MENÜ`, `BİLEĞİNLE OYNA` kaldırıldı; 2×3 6 kartlı düzen). `README.md` ve `game/README.md` 6 oyun + Protokol v4 ile güncellendi (#58).
- Sıradaki işler: Adım 8 kayıt günü (bileklik), eşik ayarı (M4); demo derlemesi; 14 sistem testi kaydı ve rapor.
- Bu bölümü her kilometre taşında güncelleyin.

## Depo yapısı

| Klasör | Kural |
|---|---|
| `firmware/components/core/` | Saf C. ESP-IDF başlığı YOK. PC'de de derlenir ve test edilir |
| `firmware/components/drivers/` | Donanıma dokunan tek katman. Pinler yalnızca `include/board_pins.h` içinde |
| `firmware/components/services/` | Sürücü + core'u kullanıcı davranışına çeviren ince katman |
| `firmware/components/app/` | `app_main`, mod durum makinesi, `sampling_task` |
| `host_tests/` | Unity testleri. `CMakeLists.txt` core'daki bütün `.c` dosyalarını kendisi toplar |
| `tools/` | Python araçları (`pdproto`, `decode`, `record`, `event_check`) ve `idf.ps1` |
| `game/` | Ekran oyunu (henüz yok) |
| `docs/test_records/` | Kartlı her testin kanıtı |

Bağımlılıklar yalnızca aşağı doğru: app → services → core + drivers. Core hiçbir şeye bağlı değildir.

## Bitmiş modüller: değiştirme, kullan

`crc16`, `frame_codec`, `imu_convert` (+ `calib_set_default`, `calib_is_valid`), `sensitivity`,
`gravity_filter`, `gesture_classifier`, `gesture_detector`, `pd_types.h`, `host_tests/signals`,
`host_tests/replay`, `tools/*.py`.

Bunlardan birinde değişiklik gerekiyorsa önce dur, nedenini yaz ve onay iste.
`pd_types.h` ve `app_config.h` ortak dosyalardır: ekleme serbest, var olanı değiştirmek onay ister.

## Kodlama kuralları (C)

1. Saf mantık `core/` içine yazılır (PC testleri yalnızca core'u derler). Servislerin karar veren kısmı
   da core'da saf fonksiyon olur; `services/` içinde yalnızca onu sürücüye bağlayan ince katman kalır.
2. Core ESP-IDF'e ve saate dokunmaz. Zaman parametre olarak gelir: `pd_tick_t now`
   (1 tick = 5 ms, 200 Hz döngü).
3. Modül durumu `.c` içinde `static` tutulur. Her modülün bir `xxx_reset()` ya da `xxx_init()`
   fonksiyonu olur, böylece testler birbirini etkilemez.
4. Kodda sabit sayı yazılmaz. Yeni sabitler `app_config.h`'e `PD_` önekiyle ve birim yorumuyla
   eklenir; süreler 5 ms'nin katıdır ve hem ms hem tick olarak verilir. Pinler yalnızca `board_pins.h`'te.
5. Tamsayı aritmetiği: önce çarp, sonra böl; taşma riski varsa `int32_t`. `int32_t` yazdırırken
   `PRId32`/`PRIu32`. Negatif sayıyı `<<` ile kaydırma.
6. Yorumlar Türkçe. Struct alanlarının yanında birim yazar: mg, 0.1 dps, tick, LSB.
7. `-Wall -Wextra` ile uyarısız derlenir (kontrol için `-Werror` ile de derle).
8. Testler `host_tests/test_<modul>.c` dosyasına, Unity ile yazılır. `host_tests/CMakeLists.txt`'ye
   `pd_add_test(test_<modul>)` eklenir; yapay IMU sinyali gerekiyorsa `pd_add_test(test_<modul> signals)`.

Sürücüler için ek kurallar (öneri belgesi Bölüm 12–13):

- Arduino kütüphanesi kullanılmaz.
- GPIO (LED'ler, buton ve kesmesi) ve Timer Group 0 Timer 0 (200 Hz) register seviyesinde
  yazılır. I²C, LEDC, UART, NVS ve watchdog ESP-IDF sürücüleriyle yazılır.
- Örnekleme yolunda bekleme (`delay`, meşgul döngü) yoktur. ISR'ler IRAM'dedir ve yalnızca
  bildirim gönderir ya da bayrak kaldırır.
- Her sürücü önce `bringup/` altında tek başına çalışan bir programla denenir (yol haritası Adım 5).

## Ekran oyunu kuralları (`game/`)

- HTML + Canvas + düz JavaScript. Kütüphane yok, derleme adımı yok.
- Web Serial, 115200 baud. Satır ayrıştırıcı bilinmeyen ya da bozuk satırı yok sayar.
- Fare/klavye modu her zaman çalışır (fare = nişan, 1/2/3 = WEB/ICE/FIRE).
- Satır biçimleri yalnızca `docs/protocol.md`'den alınır.

## Komutlar (Windows, normal PowerShell, depo kökünde)

| İş | Komut |
|---|---|
| Host testleri (ilk kez) | `cmake -S host_tests -B build_host -G "MinGW Makefiles" -DCMAKE_C_COMPILER=gcc` |
| Host testleri | `cmake --build build_host` ardından `ctest --test-dir build_host --output-on-failure` |
| Python testleri | `python -m unittest discover tools/tests -v` |
| Firmware derleme | `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 build` |
| Karta yükleme | `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -p COM5 flash` |
| Bring-up derleme | `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\<ad> build` (ör. `bringup\blink_idf`; yol depo köküne göre) |
| Bring-up yükleme | `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\<ad> -p COM9 flash` (COM numarası Aygıt Yöneticisi'nden) |
| Oyunu açma | `game` klasöründe `python -m http.server 8000`, sonra Chrome/Edge'de `http://localhost:8000` |

- `cmake` ve `ctest`'i ESP-IDF ortamı yüklü bir terminalde çalıştırma: ESP32 derleyicisini seçer ve host testleri bozulur.
- `idf.py`'ı doğrudan çağırma; yalnızca `tools\idf.ps1` üzerinden çağır.
- `idf.py monitor` etkileşimlidir; ajanlar çalıştırmaz.

## Git

- `main` her zaman derlenir ve testleri geçer. Her iş ayrı dalda yapılır: `core/<modul>`,
  `drivers/<surucu>`, `bringup/<adim>`, `game/<is>`, `docs/<konu>`.
- Commit mesajı: `<katman>: <ne yapıldı>`, örneğin `core: aim_tracker + 9 test`.
- `main`'e merge ve karta yükleme öncesinde kullanıcıya sor. Commit, `git push` ve PR açma iş
  bitince sorulmadan yapılır; sonra kullanıcıya bildirilir.
- Stage ederken dosyaları adıyla ekle; `git add -A` / `git add .` kullanma (pd-gorev'in stage adımı dahil).
- Kartlı testlerin kanıtı `docs/test_records/YYYY-MM-DD_<konu>.txt` dosyasına yazılır.

## Kullanıcıya ne zaman sorulur

Ekip kararı: ajanlar izin/onay sorusunu en aza indirir. İş yapılır, sonunda ne yapıldığı kısaca söylenir;
yanıt "… yapayım mı?" diye bitmez. Sonraki adım barizse o da yapılır.

- **Sorulmadan yapılır:** test ve derleme, dal açma, adıyla stage, commit, push, PR açma, görev dosyası
  ve belge güncelleme ("Şu anki durum" dahil), birleşmiş dalı silme.
- **Yalnızca bunlarda sorulur:** `main`'e merge; karta yükleme; bitmiş modülde değişiklik;
  `app_config.h`/`pd_types.h`'te var olan satırı değiştirme; protokol değişikliği; öneri belgesiyle
  çelişen ya da onda net olmayan bir tasarım kararı; kullanıcının taslak dosyalarına dokunmak.

## "Bitti" demeden önce

- Host testleri, Python testleri ve (firmware değiştiyse) firmware derlemesi geçiyor.
- Yeni sabitler `app_config.h`'te. Protokol değiştiyse `docs/protocol.md`, `tools/pdproto.py` ve
  `tools/event_check.py` birlikte güncellendi.
- Sonda kısa Türkçe özet yaz: ne yapıldı, hangi tasarım kararları verildi, testler neyi kanıtlıyor.
  Öneri belgesinde net olmayan bir karar verdiysen ayrıca listele; ekipçe onaylayacağız.

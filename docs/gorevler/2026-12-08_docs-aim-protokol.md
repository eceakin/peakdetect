# Görev: AIM satırı (protokol + Python araçları)

**Durum:** BİTTİ · **Dal:** `docs/aim-protokol` · **Açılış:** 2026-12-08 · **Uygulayıcı:** core-dev

## 1. İstek

> `docs/oyun-mvp-plani.md`'deki AIM kararlarına göre `docs/protocol.md`'ye AIM satırını ekle;
> `tools/pdproto.py` ve `tools/event_check.py` bu satırı tanısın, testleri de yazılsın.

İlgili kararlar (`docs/oyun-mvp-plani.md` → "AIM satırı"): `AIM,<yaw>,<pitch>`, birim 0.1°,
50 Hz (her 4 tick'te bir), hattın yaklaşık %7'si; LOG modunda gönderilmez; oyun bir `EVT`
geldiğinde ondan önceki son `AIM` değerini kullanır; eşleme/kazanç oyun tarafında.

## 2. Kapsam ve kabul kriterleri

- Değişecek / eklenecek dosyalar:
  - `docs/protocol.md` (Sürüm 1 → 2)
  - `tools/pdproto.py`, `tools/event_check.py`, `tools/tests/test_tools.py`
  - `firmware/components/core/include/frame_codec.h`, `firmware/components/core/frame_codec.c`
    (yalnızca yeni `line_aim()`; var olan fonksiyonlara dokunulmaz)
  - `firmware/components/core/include/app_config.h` (yalnızca ekleme)
  - `host_tests/test_frame_codec.c` (yalnızca yeni testler)
- Dokunulmayacaklar: frame_codec'in var olan fonksiyonları, ikili çerçeve, diğer core modülleri,
  `decode.py`, `record.py`, `docs/proposal.md`, `docs/oyun-mvp-plani.md`. `aim_tracker` bu görevde yazılmaz.
- `app_config.h`'e eklenecek sabitler (adlar uygulayıcıya bırakılabilir, `PD_` önekli ve birimli):
  - `PD_AIM_PERIOD_MS 20` / `PD_AIM_PERIOD_TICKS 4` (50 Hz; 5 ms katı kontrolüne eklenir)
  - `PD_AIM_YAW_MIN_DDEG -1800`, `PD_AIM_YAW_MAX_DDEG 1799` (0.1°)
  - `PD_AIM_PITCH_MIN_DDEG -900`, `PD_AIM_PITCH_MAX_DDEG 900` (0.1°)
- Protokol değişikliği: var (`docs/protocol.md` + `pdproto.py` + `event_check.py` + `frame_codec`)
- Bitti sayılması için:
  - [ ] `protocol.md` Sürüm 2: AIM satır türü, alanlar (birim, aralık, işaret yönü), örnek,
        ne zaman gönderildiği (RUN, 50 Hz; LOG'da yok), bant genişliği notu, "EVT'den önceki son AIM" kuralı
  - [ ] `pdproto.parse_line` AIM'i ayrıştırır (yaw, pitch int); aralık dışı / biçim dışı → `ValueError`
  - [ ] `pdproto._LINE_TYPE` AIM'i tanır
  - [ ] `event_check`: AIM sayılır, yaw/pitch min–max raporlanır, önünde AIM olmayan EVT için UYARI
        (BOOT sonrası sıfırlanır), canlı modda AIM hızı (Hz) raporlanır; çıkış kodu mantığı değişmez
  - [ ] `line_aim()` C'de aynı biçimi üretir, aralık dışında -1 döner
  - [ ] C testi ile Python testi aynı örnek satırları kullanır (ör. `AIM,-1800,-900\n`, `AIM,1799,900\n`, `AIM,0,0\n`)
  - [ ] Host testleri, Python testleri ve firmware derlemesi geçer; `-Werror` ile uyarısız

## 3. Plan

1. `app_config.h`'e AIM sabitlerini ekle (periyot ms + tick, yaw/pitch sınırları, 0.1° birimi).
   Periyodu 5 ms katı derleme kontrolüne kat.
2. `frame_codec.h/.c`: `int line_aim(char *buf, size_t size, int16_t yaw_ddeg, int16_t pitch_ddeg);`
   Biçim `AIM,<yaw>,<pitch>\n`. Aralık dışı ya da buf NULL ise -1. Var olan `finish()` kullanılır.
3. `host_tests/test_frame_codec.c`: geçerli örnekler, sınır değerleri, aralık dışı (yaw 1800, -1801;
   pitch ±901), küçük tampon için testler.
4. `docs/protocol.md`:
   - Satır türleri tablosu: `AIM | AIM,<yaw>,<pitch> | RUN modunda her 4 tick'te bir (50 Hz)`
   - Alanlar: `yaw` 0.1°, [-1800, 1799], +180°'yi geçince -180°'ye sarar, + = sağa;
     `pitch` 0.1°, [-900, 900], sınırlanır (sarmaz), + = yukarı. Değerler kalibrasyon sonrası
     başlangıç yönüne göredir; ekrana eşleme oyunda yapılır.
   - Mod tablosu / genel notlara: AIM yalnızca normal modda (RUN) gider, LOG'da gönderilmez.
   - Alıcı notu: AIM'de zaman alanı yok; EVT geldiğinde ondan önceki son AIM kullanılır.
     Yaw farkı alınırken sarma açılır (fark ±180°'ye indirgenir).
   - Örneklere `AIM,-125,40` gibi satırlar; bant genişliği: en uzun satır 15 B × 50 Hz = 750 B/s ≈ %6,5.
   - Başlık "Sürüm: 2"; dosya sonuna kısa sürüm geçmişi ("2: AIM satırı eklendi").
5. `tools/pdproto.py`: `AIM` deseni, `AIM_YAW_MIN/MAX`, `AIM_PITCH_MIN/MAX` sabitleri, aralık kontrolü,
   `_NUMERIC`'e `yaw`, `pitch`; `_LINE_TYPE`'a AIM; modül docstring'i güncellenir.
6. `tools/event_check.py`: `CheckResult`'a AIM istatistikleri (min/max yaw, pitch), `evt_without_aim`
   sayacı (BOOT'ta sıfırlanır), canlı modda geçen süreye göre AIM hızı. Rapor satırları ASCII
   (mevcut stil). `--expect AIM=N` var olan mekanizmayla çalışır.
7. `tools/tests/test_tools.py`: AIM geçerli/geçersiz satırlar (alan eksik, ondalık, boşluk, `+` işareti,
   sınır dışı; `-0` var olan `_INT` ile tutarlı olarak kabul edilir), event_check AIM sayımı, min–max, AIM'siz EVT uyarısı, BOOT sonrası sıfırlama,
   `--expect AIM=N`.
8. Komutları çalıştır, sonucu bölüm 4'e yaz.

Onay: Ece Akın, 2026-12-08 (frame_codec'e `line_aim` eklenmesi ve ±180° sarmal yaw seçildi;
`pdproto.py` / `event_check.py` değişikliği isteğin kendisi)

## 4. Uygulama (uygulayıcı)

### Değişen dosyalar

- `firmware/components/core/include/app_config.h`: yalnızca ekleme. "Nişan (AIM satırı)" bölümü:
  `PD_AIM_PERIOD_MS 20`, `PD_AIM_PERIOD_TICKS PD_MS_TO_TICKS(PD_AIM_PERIOD_MS)` (4),
  `PD_AIM_YAW_MIN_DDEG (-1800)`, `PD_AIM_YAW_MAX_DDEG 1799`, `PD_AIM_PITCH_MIN_DDEG (-900)`,
  `PD_AIM_PITCH_MAX_DDEG 900` (birim yorumlu). `PD_AIM_PERIOD_MS` 5 ms katı `#if` kontrolüne eklendi.
- `firmware/components/core/include/frame_codec.h`: "Metin satırları" listesine AIM; yeni
  `int line_aim(char *buf, size_t size, int16_t yaw_ddeg, int16_t pitch_ddeg);` bildirimi ve yorumu.
- `firmware/components/core/frame_codec.c`: yalnızca `line_aim()` eklendi (buf NULL / aralık dışı → -1,
  `snprintf` + var olan `finish()`). Var olan fonksiyonlara dokunulmadı.
- `host_tests/test_frame_codec.c`: 5 yeni test + `RUN_TEST` kaydı (`test_line_aim_examples`,
  `_limits`, `_out_of_range`, `_null_buffer`, `_small_buffer`). `CMakeLists.txt` değişmedi
  (`pd_add_test(test_frame_codec)` zaten var).
- `docs/protocol.md`: Sürüm 2. Mod tablosu (AIM yalnızca RUN, LOG'da yok), satır türleri tablosu
  (AIM, 4 tick / 20 ms / 50 Hz), alanlar (`yaw`, `pitch`: birim, aralık, işaret, sarma/sınırlama),
  örnekler, yeni "AIM satırı (nişan)" alt bölümü (başlangıç yönü, işaret yönü, zaman alanı yok /
  EVT'den önceki son AIM, BOOT sonrası geçersiz, yaw farkında sarmanın açılması + örnek, bant
  genişliği 15 B × 50 Hz = 750 B/s ≈ %6,5), sonda "Sürüm geçmişi" tablosu.
- `tools/pdproto.py`: docstring; `_LINE_TYPE`'a AIM; `AIM_YAW_MIN/MAX`, `AIM_PITCH_MIN/MAX`;
  `_PATTERNS["AIM"]`; `_NUMERIC`'e `yaw`, `pitch`; `parse_line` içinde aralık kontrolü (ValueError).
- `tools/event_check.py`: docstring; `CheckResult`'a `yaw_min/max`, `pitch_min/max`,
  `evt_without_aim`, `elapsed_s`, `_aim_seen` alanları ve `aim_rate_hz()`; `add()` AIM
  istatistiği + AIM'siz EVT sayacı (BOOT'ta `_aim_seen` sıfırlanır); `report()`'a yalnızca yeni
  satırlar (`aim yaw`, `aim pitch`, `aim hizi`, `UYARI: ... AIM yok`); `main()` canlı modda süreyi
  ölçüp `elapsed_s`'e yazar. Çıkış kodu mantığı ve var olan satırlar aynı.
- `tools/tests/test_tools.py`: `TestLines.VALID`'e 7, `INVALID`'e 14 AIM satırı; 3 yeni `TestLines`
  testi, 9 yeni `TestEventCheck` testi (toplam +12 test metodu).

### Verilen kararlar

- `line_aim()` aralığı yalnızca **denetler**; sarma (yaw) ve sınırlama (pitch) üreticinin
  (`aim_tracker`) işi. Aralık dışı değer gelirse satır üretilmez (-1), böylece hat üzerinde
  aralık dışı AIM hiç görünmez. Bu, var olan `line_evt` (`NONE` → -1) davranışıyla tutarlı.
- `PD_AIM_PERIOD_TICKS`, diğer süreler gibi `PD_MS_TO_TICKS(...)` ile türetildi (yorumda 4).
  Negatif sınırlar makro güvenliği için parantez içinde.
- `event_check` AIM'siz EVT uyarısı ve AIM hızı yalnızca bilgi verir; çıkış kodunu etkilemez
  (plan: "çıkış kodu mantığı değişmez"). Önceki sürüm (AIM'siz) kayıtlarında her EVT bu uyarıyı
  verir; bu beklenen davranış.
- AIM hızı = AIM sayısı / toplam dinleme süresi (plan: "geçen süreye göre"). Süre `main()`'de
  `read_serial` döngüsünün başından sonuna ölçülür; kart dinlemeye başladıktan sonra açılırsa hız
  50 Hz'in altında görünür. Hız satırı yalnızca canlı modda (dosya modunda `elapsed_s` None) basılır.
- `aim yaw/pitch` satırları yalnızca en az bir geçerli AIM varsa basılır; değerler ham 0.1°.
- Eklenen rapor satırları ASCII. Bozuk satırların nedeni (pdproto'nun Türkçe `ValueError` mesajı)
  var olan davranışta da ASCII değil; AIM aralık mesajı da aynı üslupta yazıldı.
- Plan dışı küçük ekleme (yalnızca test): `test_aim_limits_match_app_config`, `app_config.h`'teki
  `PD_AIM_*_DDEG` değerlerini okuyup `pdproto.AIM_*` ile karşılaştırır; C ve Python aralıklarının
  ayrışmasını yakalar. Ayrıca `test_line_type_knows_aim`, `FrameParser`'ın akışta görülen AIM
  satırını `text_lines`'a topladığını doğrular.
- `event_check.py` docstring'ine `--expect AIM=N` örneği dosya modunda eklendi (canlı modda tam sayı
  beklemek 50 Hz titremesi yüzünden gerçekçi değil).

### Doğrulama

| Komut | Sonuç |
|---|---|
| `cmake --build build_host` (`line_aim` gerçeklenmeden önce) | Beklenen kırmızı: `undefined reference to 'line_aim'`, link hatası |
| `cmake --build build_host` | Uyarısız derlendi (`-Wall -Wextra`) |
| `ctest --test-dir build_host --output-on-failure` | 11/11 geçti (100%) |
| `build_host/test_frame_codec.exe` | 24 Tests 0 Failures 0 Ignored (önceden 19; +5 AIM testi) |
| `python -m unittest discover tools/tests -v` | Ran 36 tests, OK, 0 skipped (önceden 24; +12) |
| `cmake -S host_tests -B build_werror -G "MinGW Makefiles" -DCMAKE_C_COMPILER=gcc -DCMAKE_C_FLAGS="-Werror"` | configure çıkış 0 |
| `cmake --build build_werror` | çıkış 0, 0 uyarı / hata satırı |
| `ctest --test-dir build_werror --output-on-failure` | 11/11 geçti (100%) |
| `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 build` | çıkış 0, "Project build complete", günlükte 0 `warning:` (frame_codec.c yeniden derlendi) |
| `python tools/event_check.py ornek.txt --expect AIM=3` (BOOT, AIM'siz EVT, 3 AIM, EVT, `AIM,1800,0`) | AIM=3, yaw min=-125 max=1799, pitch min=0 max=900, 1 bozuk satır (yaw aralık dışı), `UYARI: 1 EVT satirindan once AIM yok`, beklenen AIM tamam, SONUC SORUN VAR, çıkış 1 (bozuk satır yüzünden; var olan mantık) |

#### Düzeltme turu

| Komut | Sonuç |
|---|---|
| `cmake --build build_host` | çıkış 0, 0 uyarı |
| `ctest --test-dir build_host --output-on-failure` | 11/11 geçti (100%) |
| `test_frame_codec.exe` (`build_host` içinden) | 24 Tests 0 Failures 0 Ignored |
| `cmake --build build_werror` (`-Werror`) | çıkış 0, 0 uyarı |
| `ctest --test-dir build_werror --output-on-failure` | 11/11 geçti (100%) |
| `python -m unittest discover tools/tests -v` | Ran 41 tests, OK, 0 skipped (36 → 41: 2 eski hız testi kaldırıldı, 7 eklendi) |
| `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 build` | çıkış 0, "Project build complete", günlükte 0 `warning:` (`frame_codec.c` bu turda değişmedi) |
| `ls frames_test.bin` (depo kökü) | yok; test exe'si `build_host` içinden çalıştırıldı |

#### Tur 2 düzeltmeleri

| Komut | Sonuç |
|---|---|
| `cmake --build build_host` | çıkış 0, 0 uyarı |
| `ctest --test-dir build_host --output-on-failure` | 11/11 geçti (100%) |
| `test_frame_codec.exe` (`build_host` içinden) | 24 Tests 0 Failures 0 Ignored |
| `cmake --build build_werror` (`-Werror`) | çıkış 0, 0 uyarı |
| `ctest --test-dir build_werror` | 11/11 geçti (100%) |
| `python -m unittest discover tools/tests` | Ran 41 tests, OK |
| `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 build` | çıkış 0, "Project build complete", günlükte 0 `warning:` (`frame_codec.c` başlık değiştiği için yeniden derlendi) |
| `ls frames_test.bin` (depo kökü) | yok |

Not: `test_frame_codec.exe` elle depo kökünden çalıştırıldığında kökte `frames_test.bin` oluştu;
silindi (`git status` temiz, yalnızca planlanan 8 dosya + görev dosyası).

### Açık sorular / kart gerektiren adımlar

- Kart gerektiren adım yok; AIM satırını üretecek `aim_tracker` + `event_reporter` sonraki
  görevlerde. Kartta `event_check.py --port COM5 --seconds 10` ile 50 Hz hız ve AIM'siz EVT
  uyarısı o zaman doğrulanmalı.
- Açık soru yok. Bölüm 8'e bir ekleme yapıldı (D4): `protocol.md`'deki "BOOT satırından sonra
  önceki AIM değerleri geçersizdir" alıcı kuralı, plandaki event_check "BOOT'ta sıfırlanır"
  kuralının protokole yansıması; oyun da bu kurala uymalı, ekip onayı gerekir.

## 5. İnceleme – Claude (reviewer)

### Tur 1
Test: `cmake --build build_host` + `ctest --test-dir build_host --output-on-failure` → 11/11 geçti ·
`-DCMAKE_C_FLAGS="-Werror"` ile ayrı dizinde derleme → çıkış 0, 0 uyarı; ctest 11/11; `test_frame_codec.exe` 24 Tests 0 Failures ·
`python -m unittest discover tools/tests` → Ran 36 tests, OK · `tools\idf.ps1 build` → çıkış 0, günlükte 0 `warning:`/`error:`.
(Not: `test_frame_codec.exe`'yi depo kökünden çalıştırınca oluşan `frames_test.bin` tarafımdan silindi.)

Tutarlılık kontrolü: `protocol.md` biçim/aralıkları, `app_config.h` `PD_AIM_*`, `line_aim()` denetimi, `pdproto`
deseni ve aralıkları ve C/Python örnek satırları birebir aynı. `finish()` + `PD_LINE_MAX` yeniden kullanılmış, var olan
fonksiyonlara dokunulmamış, `event_check` çıkış kodu mantığı ve var olan rapor satırları değişmemiş. 750 B/s ≈ %6,5
(115200/10 = 11 520 B/s) ve sarma örneği (1790 → -1790 = +20) doğru.

- C1 | ÖNEMLİ | docs/protocol.md:78-80 (+ tools/event_check.py:69-71) | Sıfır noktası "kalibrasyon sonrası başlangıç yönü" diye tanımlanmış; ama öneri belgesine göre (proposal.md:217-220, 265-266) açılışta bias NVS'ten yüklenir, CALIBRATE yalnızca uzun basışta çalışır. (a) Normal açılışta (kalibrasyonsuz) `AIM,0,0`'ın neresi olduğu tanımsız. (b) Çalışma sırasında uzun basışla yeniden kalibrasyon yapılınca referans değişir; `CAL` öncesindeki AIM değerleri eski referansa göredir ama belge (D4 yalnızca BOOT'u söylüyor) ve `event_check` (`_aim_seen` yalnızca BOOT'ta sıfırlanıyor) bunu ele almıyor. `CAL,FAIL` sonrası referansın korunup korunmadığı da yazılmamış. | Sıfır noktasını "RUN moduna her girişte (açılış ya da `CAL,OK` sonrası) bileğin baktığı yön" gibi açık tanımla; `CAL` (en az `CAL,OK`) satırını da BOOT gibi "önceki AIM geçersiz / merkez sıfırlanır" kuralına ekle, `event_check`'te istenirse aynı sıfırlamayı yap + test. Karar yeni olduğundan bölüm 8'e (D4'ün genişletilmesi) girmeli.
- C2 | KÜÇÜK | docs/protocol.md:88-89 | Kod parçası içine `\n` yerine gerçek satır sonu yazılmış: `` `AIM,-1800,-900 `` / `` ` = 15 B``. Markdown'da `AIM,-1800,-900 ` (sonda boşluk) olarak görünür, 15 B hesabındaki `\n` okunmaz. | `` `AIM,-1800,-900\n` = 15 B `` olarak tek satıra düzelt.
- C3 | KÜÇÜK | docs/protocol.md:84-85 | "EVT'den önceki son AIM" kuralı, aynı tick'te hem AIM hem EVT üretildiğinde hangisinin önce yazılacağı tanımlanmadığı için belirsiz (en çok 20 ms / bir AIM örneği fark). Ayrıca `oyun-mvp-plani.md`'deki "hareket penceresi açılınca nişan birkaç örnek önceki değerinde donar" kararı protokolde yok; alıcının EVT'ye eşlediği AIM'in anlamı buna bağlı. | Aynı tick'te sıranın (ör. önce AIM, sonra EVT) belgeye yazılması; donma davranışı `aim_tracker` görevinde protokole eklenecekse bunu açık soru olarak not et.
- C4 | KÜÇÜK | docs/protocol.md:86-87 | "fark −180°…+180° aralığına indirgenir" iki uçta da kapalı; tam 180° fark (ör. 0 → -1800) için +1800 mü -1800 mü belirsiz, oyun ve araçlar farklı sonuç verebilir. | Yaw aralığıyla aynı yarı açık aralığı yaz: fark [-1800, 1799] (0.1°) aralığına indirgenir.
- C5 | KÜÇÜK | tools/event_check.py:169-172, 81-85 | AIM hızı = tüm AIM / port açık kalınan toplam süre. Port açılışı, CALIBRATE (≥ 1 s), FAULT ya da kartın geç RUN'a girmesi oranı 50 Hz'in altına çeker; kartlı testte "50 Hz" kriterini doğrulamak için yanıltıcı olabilir (uygulayıcı da not etmiş). Plana uygun, hata değil. | İlk ve son AIM'in alındığı `time.monotonic()` anları arasından `(n-1)/(t_son - t_ilk)` hesaplanması (ya da ikisinin birlikte raporlanması).
- C6 | KÜÇÜK | host_tests/test_frame_codec.c:282 | `AIM,300,-50` örneğinde dönüş değeri denetlenmiyor (diğer iki örnekte denetleniyor). | `TEST_ASSERT_EQUAL_INT(12, ...)` ekle.

Not (D4): BOOT sonrası önceki AIM'in geçersiz sayılması doğru ve gerekli (yeniden başlatmada referans
kaybolur). Ancak tek başına eksik; bkz. C1 (CAL ile de referans değişir). D4 onaylanırken C1 ile birlikte karara bağlanmalı.

### Tur 2
Test: `cmake --build build_host` + `ctest --test-dir build_host --output-on-failure` → 11/11 geçti ·
`build_host` içinden `test_frame_codec.exe` → 24 Tests 0 Failures 0 Ignored · `cmake --build build_werror`
(`CMAKE_C_FLAGS=-Werror`) → 0 uyarı/hata satırı, ctest 11/11 · `python -m unittest discover tools/tests` → Ran 41 tests, OK ·
`tools\idf.ps1 build` → çıkış 0, "Project build complete", günlükte 0 `warning:`/`error:`.
`git diff` (sahnelenmemiş) boş; kökte `frames_test.bin` yok.

Eski bulgular:
- C1 | kapandı | protocol.md:78-81, 90-91 sıfır noktası ve "`BOOT` ya da `CAL` sonrası AIM geçersiz" D5'e uygun; `event_check.add()` `CAL`'da `_aim_seen`'i sıfırlıyor, `test_cal_resets_aim` hem `CAL,OK` hem `CAL,FAIL`'i ve çıkış kodunun değişmediğini sınıyor. (Bir yerde eski ifade kalmış, bkz. C7.)
- C2 / G2 | kapandı | protocol.md:95 tek satır, dosyada ters bölü + `n` (bayt düzeyinde doğrulandı).
- C3 | kapandı | protocol.md:85-89 "aynı tick'te önce AIM, sonra EVT" ve donma notu D6'ya uygun.
- C4 | kapandı | protocol.md:92-94 yarı açık [-1800, 1799], tam 180° → -1800; örnek (1790 → -1790 = +20) doğru.
- C5 | kapandı | `aim_rate_hz() = (n-1)/(son-ilk)`, n < 2 ya da süre <= 0 → "-"; hız satırı yalnızca canlı modda. `test_aim_rate_first_to_last` port açılışı/geç RUN'ın hızı düşürmediğini gösteriyor. (Kalan küçük kenar durum: C8.)
- C6 | kapandı | test_frame_codec.c:282 dönüş değeri (12) denetleniyor.
- G1 | kapandı | `run_live` `read_serial` ve yalnızca `event_check.time`'ı taklit ediyor; `main(["--port", ...])` argüman aktarımı (port, baud, seconds, echo=False), 50.0 Hz, `--expect AIM=51`, 0 AIM, 1 AIM + bozuk satır (çıkış 1) ve süre 0 durumları sınanıyor. `elapsed_s` tamamen kaldırılmış, artık kalıntı yok.

Tutarlılık: `protocol.md` aralıkları ↔ `app_config.h` `PD_AIM_*` ↔ `line_aim()` ↔ `pdproto.AIM_*` aynı
(`test_aim_limits_match_app_config` bunu otomatik denetliyor). C ve Python örnek satırları aynı. `event_check`'in var
olan rapor satırları ve çıkış kodu mantığı değişmemiş; `add()`'in yeni `now` parametresi varsayılanlı, `check_lines`
ve dosya modu etkilenmemiş. Düzeltmeler yeni bir doğruluk hatası getirmemiş.

Yeni bulgular:
- C7 | KÜÇÜK | firmware/components/core/include/frame_codec.h:88 | Yorum hâlâ "(kalibrasyon sonrası başlangıç yönüne göre)" diyor; D5 / protocol.md:78 ile sıfır noktası artık "RUN moduna her girişte (açılış ya da `CAL,OK`/`CAL,FAIL` dönüşü) bileğin baktığı yön". `aim_tracker` yazılırken bu başlık okunacağından yanıltıcı. | Yorumu "RUN'a her girişteki bilek yönüne göre (docs/protocol.md, AIM satırı)" olarak düzelt.
- C8 | KÜÇÜK | tools/event_check.py:18-19, 81-85 | Hız ilk ve son AIM arasından hesaplanıyor ama `BOOT`/`CAL` bu ölçümü bölmüyor: canlı ölçüm sırasında bir kalibrasyon (CALIBRATE ≥ 1 s, AIM yok) ya da reset olursa aradaki boşluk paydaya girer ve hız 50 Hz'in altında görünür (ör. 10 s ölçümde bir kalibrasyon → yaklaşık 45 Hz). Docstring yalnızca "port açılışı ya da geç RUN düşürmez" diyor; bu durum yazılmamış. Karar (C5) uygulanmış, hata değil. | Ya docstring'e "ölçüm sırasında kalibrasyon/reset hızı düşürür; hız ölçerken buton kullanma" notu ekle ya da hızı son `BOOT`/`CAL`'dan sonraki AIM'lerden hesapla (`aim_timed`/`aim_t_first`'i orada sıfırla) + test. Yönetici seçsin.
- C9 | KÜÇÜK | docs/protocol.md:78-80 | "RUN'a iki yoldan girilir: açılışta ve kalibrasyondan dönüşte" ifadesi FAULT'tan çıkışın her zaman reset (`BOOT`) ile olduğunu varsayıyor. Öneri belgesi bunu yalnızca I²C hatası için söylüyor (proposal.md:270-275: retry → hata LED'i → watchdog reset); `STUCK`, `OVERRUN`, `NVS` için FAULT → RUN geçişinin reset'siz olup olmadığı tanımlı değil (doğrulanmadı; `fault_monitor` henüz yok). Reset'siz dönüş olursa ne `BOOT` ne `CAL` gelir ve alıcı eski referansı kullanmaya devam eder. | Protokole "FAULT'tan RUN'a yalnızca reset ile (yeni `BOOT` satırıyla) dönülür" cümlesi eklensin ya da bu, `fault_monitor` görevine açık not olarak bölüm 8'e girsin; reset'siz dönüş seçilirse `ERR` de AIM'i geçersiz kılan satırlara eklenmeli.

Özet: Tur 1'in 8 bulgusunun (C1–C6, G1–G2) hepsi karara uygun kapandı. Yeni: 0 KRİTİK, 0 ÖNEMLİ, 3 KÜÇÜK.

## 6. İnceleme – Gemini (gemini-reviewer)

### Tur 1

G1 | ÖNEMLİ | tools/event_check.py:167-172 | Canlı modda (`--port`) `elapsed_s` hesaplayan `main()` dalı ve `aim_rate_hz()`'nin `elapsed_s <= 0` sınır durumu `tools/tests/test_tools.py` içinde hiç test edilmemiş (mevcut testler `elapsed_s`'i elle atıyor) | `read_serial` taklit edilerek `main(["--port", ...])` akışını ve `elapsed_s <= 0` sınır durumunu doğrulayan testler ekle
G2 | KÜÇÜK | docs/protocol.md:88-89 | En uzun satır örneğinde `\n` yerine gerçek satır sonu yazıldığı için satır içi kod bloğu iki satıra bölünmüş ve 15. byte (`\n`) görünmüyor | Satır içi kodu `` `AIM,-1800,-900\n` `` olarak tek satırda düzelt

### Tur 2

G1 | KÜÇÜK | firmware/components/core/include/frame_codec.h:88 | `line_aim()` yorumu hâlâ "kalibrasyon sonrası başlangıç yönüne göre" diyor; Tur 1 C1/D5 kararıyla güncellenen `docs/protocol.md` ("RUN moduna her girişte bileğin baktığı yöne göre") ile çelişiyor | Yorumu "RUN moduna her girişteki başlangıç yönüne göre" olarak `docs/protocol.md` ile hizala
G2 | KÜÇÜK | host_tests/test_frame_codec.c:297 | `test_line_aim_limits()` içindeki üçüncü `line_aim()` çağrısının dönüş değeri denetlenmiyor (diğer iki çağrıda 15 ve 13 olarak denetleniyor) | `TEST_ASSERT_EQUAL_INT(14, line_aim(line, sizeof line, PD_AIM_YAW_MIN_DDEG, PD_AIM_PITCH_MAX_DDEG))` ile dönüş değerini de denetle

## 7. Karar ve düzeltmeler

| Bulgu | Yönetici kararı | Uygulayıcı yanıtı |
|---|---|---|
| C1 (ÖNEMLİ) | DÜZELT: Sıfır noktası "RUN moduna her girişte bileğin baktığı yön" olarak tanımlansın (açılışta NVS bias'ıyla RUN'a girildiğinde ve kalibrasyondan dönüşte; `CAL,OK` ve `CAL,FAIL` ikisinde de cihaz RUN'a döner, referans sıfırlanır). Alıcı kuralı: `BOOT` **ya da `CAL`** satırından sonra önceki AIM geçersizdir. `event_check` `_aim_seen`'i `CAL`'da da sıfırlasın + test. Bölüm 8'e D5 olarak girer (D4'ü genişletir). | DÜZELTİLDİ: `protocol.md` sıfır noktası "RUN moduna her girişte bileğin baktığı yön" (açılış + `CAL,OK`/`CAL,FAIL` dönüşü) olarak yazıldı; alıcı kuralı "`BOOT` ya da `CAL` satırından sonra önceki AIM geçersiz". `event_check.add()` `_aim_seen`'i `CAL`'da da sıfırlıyor; uyarı metni "(BOOT/CAL'dan beri)". Test: `test_cal_resets_aim` (CAL,OK ve CAL,FAIL sonrası 2 uyarı, çıkış kodu değişmez). |
| G1 (ÖNEMLİ) | DÜZELT: `read_serial` taklit edilerek `main(["--port", ...])` canlı akışı ve hız hesabının sınır durumları (0 ya da 1 AIM, süre 0) test edilsin. C5 ile birlikte yapılır. | DÜZELTİLDİ: `read_serial` ve `event_check.time` `mock.patch.object` ile taklit edildi (yalnızca event_check modülündeki referans; global saat değişmez). Testler: `test_live_main_reports_rate` (`main(["--port", ...])`, read_serial argümanları, 50.0 Hz, `--expect AIM=51`), `test_live_main_without_aim_prints_dash` (0 AIM → "-"), `test_live_main_single_aim_and_bad_line` (1 geçerli AIM → "-", bozuk satırda çıkış 1), `test_aim_rate_edge_cases_print_dash` (0 AIM, 1 AIM, süre 0). |
| C2 / G2 (KÜÇÜK) | DÜZELT: tek satırda `` `AIM,-1800,-900\n` `` | DÜZELTİLDİ: tek satırda `` `AIM,-1800,-900\n` `` (dosyada ters bölü + n, iki karakter; nedeni betik içi kaçışın gerçek satır sonuna dönüşmesiydi). |
| C3 (KÜÇÜK) | DÜZELT: aynı tick'te sıra "önce AIM, sonra EVT" diye yazılsın (EVT o tick'in nişanını kullanır). Donma davranışı `aim_tracker` görevine açık not olarak protokolde "nişan değeri firmware'de donabilir; alıcı yine son AIM'i kullanır" diye kısa geçsin. Bölüm 8'e D6. | DÜZELTİLDİ: `protocol.md`'ye "aynı tick'te önce AIM, sonra EVT; EVT o tick'in nişanını kullanır" ve "firmware nişanı hareket sırasında dondurabilir (ayrıntısı `aim_tracker`'da); alıcı her durumda EVT'den önceki son AIM'i kullanır" maddeleri eklendi. |
| C4 (KÜÇÜK) | DÜZELT: fark [-1800, 1799] (0.1°) yarı açık aralığa indirgenir. | DÜZELTİLDİ: "fark yaw'la aynı yarı açık [-1800, 1799] (0.1°) aralığına indirgenir; tam 180° fark -1800 olur". |
| C5 (KÜÇÜK) | DÜZELT: hız = (n−1) / (son AIM anı − ilk AIM anı); n < 2 ya da süre 0 ise hız satırı "-" yazılır. Böylece port açılışı ve kartın geç RUN'a girmesi hızı düşürmez. | DÜZELTİLDİ: `add(lineno, text, now=None)` (geriye uyumlu) AIM'lerin alınma anını tutar (`aim_timed`, `aim_t_first`, `aim_t_last`); `aim_rate_hz() = (n-1)/(son-ilk)`, n < 2 ya da süre <= 0 → None ve raporda `aim hizi      : -`. Hız satırı yalnızca canlı modda (`CheckResult(live=True)`); ilk turdaki `elapsed_s` kaldırıldı. Test: `test_aim_rate_first_to_last` (port 0. s, ilk AIM 10. s → yine 50.0 Hz), `test_aim_rate_needs_time` (dosya modunda satır yok). |
| C6 (KÜÇÜK) | DÜZELT: dönüş değeri denetlensin. | DÜZELTİLDİ: `TEST_ASSERT_EQUAL_INT(12, line_aim(line, sizeof line, 300, -50))`. |
| — Tur 2 — | Gemini tur 2 çıktısı yine G1/G2 diye numaralanmış; yönetici bunları sırasıyla **G3** (frame_codec.h yorumu) ve **G4** (test_frame_codec.c:297 dönüş değeri) olarak ele alır. Açık KRİTİK/ÖNEMLİ yok. | |
| C7 / G3 (KÜÇÜK) | DÜZELT: `frame_codec.h` `line_aim()` yorumu D5'e hizalansın ("RUN moduna her girişteki yöne göre"). | DÜZELTİLDİ: yorum "(RUN moduna her girişteki bilek yönüne göre; açılış ya da CAL,OK/CAL,FAIL dönüşü, docs/protocol.md "AIM satırı")" oldu. Yalnızca yorum; kod değişmedi. |
| G4 (KÜÇÜK) | DÜZELT: üçüncü `line_aim()` çağrısının dönüş değeri denetlensin. | DÜZELTİLDİ: `test_line_aim_limits` içinde `TEST_ASSERT_EQUAL_INT(14, line_aim(line, sizeof line, PD_AIM_YAW_MIN_DDEG, PD_AIM_PITCH_MAX_DDEG))` (`AIM,-1800,900` + satır sonu = 14). |
| C8 (KÜÇÜK) | DÜZELT (yalnızca belge): `event_check` docstring'ine "ölçüm sırasında kalibrasyon/reset olursa aradaki boşluk hızı düşürür; 50 Hz kontrolünü RUN'da kesintisiz bir ölçümle yapın" notu. Hız hesabı değişmez. | DÜZELTİLDİ: `event_check.py` docstring'ine "ölçüm sırasında kalibrasyon ya da reset olursa (AIM gelmeyen) aradaki boşluk hızı düşürür; 50 Hz kontrolünü RUN'da kesintisiz bir ölçümle yapın" notu eklendi. Hız hesabı değişmedi. |
| C9 (KÜÇÜK) | REDDET (bu görev için): FAULT → RUN geçişi `fault_monitor` görevinin kararı; bu görevde protokole yeni mod geçişi kuralı yazılmaz. Bölüm 8'e D7 olarak not edildi. | — |

## 8. Ekip onayı bekleyen kararlar

- D1 (yönetici): AIM yaw aralığı [-1800, 1799] (0.1°), ±180°'de sarar; pitch [-900, 900], sınırlanır.
  Oyun-MVP planında aralık yoktu. Kullanıcı (Ece) seçti. **Onaylandı, 8 Aralık 2026.**
- D2 (yönetici): İşaret yönü yaw + = sağa, pitch + = yukarı (avuç aşağı, MVP duruşu).
  `aim_tracker` bu yöne uymak zorunda. Öneri belgesinde yok. **Onaylandı, 8 Aralık 2026.**
  Not: `aim_tracker` görevinde gerçek kartla işaret yönü doğrulanacak.
- D3 (yönetici): AIM satırında zaman alanı yok; oyun EVT'den önceki son AIM'i kullanır (plandaki gibi). **Onaylandı, 8 Aralık 2026.**
- D4 (core-dev, ekleme): `protocol.md`'ye "bir `BOOT` satırından sonra önceki `AIM` değerleri
  geçersizdir" alıcı kuralı yazıldı (event_check'in BOOT'ta sıfırlanan AIM'siz EVT sayacıyla aynı
  mantık). Oyun, BOOT'tan sonra yeni AIM gelene kadar EVT'yi nişansız (ör. ekran merkezi) işlemeli.
  Plan yalnızca event_check için söylüyordu. **Onaylandı, 8 Aralık 2026.**
- D5 (yönetici, C1 kararı): AIM sıfır noktası = RUN moduna her girişte bileğin baktığı yön
  (açılış ve her kalibrasyon dönüşü, `CAL,OK` ya da `CAL,FAIL`). `BOOT` ve `CAL` satırlarından sonra
  önceki AIM değerleri geçersizdir. Öneri belgesinde nişan yok. **Onaylandı, 8 Aralık 2026.**
- D6 (yönetici, C3 kararı): Aynı tick'te önce `AIM`, sonra `EVT` yazılır. Nişanın hareket sırasında
  donması firmware'in (`aim_tracker`) işidir; alıcı her durumda EVT'den önceki son AIM'i kullanır. **Onaylandı, 8 Aralık 2026.**
- D7 (yönetici, C9 notu): FAULT'tan RUN'a reset (`BOOT`) olmadan dönülebiliyorsa AIM referansı
  belirsiz kalır. `fault_monitor` görevi ya "FAULT → RUN yalnızca reset ile" kuralını ya da
  RUN'a dönüşte alıcıya bir işaret (ör. yeni `BOOT`/`CAL` benzeri satır) tanımlamalı. **Onaylandı, 8 Aralık 2026.**

Sonraki göreve bırakılan bulgu:

- C9 (KÜÇÜK, tur 2) → **`fault_monitor` görevi** (`core/fault_monitor` / `services` dalı). FAULT'tan RUN'a
  reset olmadan dönüş varsa AIM referansının nasıl sıfırlanacağı orada karara bağlanacak (bkz. D7).

## 9. Sonuç

- Son doğrulama (yönetici, tur 2 düzeltmelerinden sonra):
  - `cmake --build build_host` → uyarı yok; `ctest --test-dir build_host` → 11/11 geçti
  - `python -m unittest discover tools/tests` → Ran 41 tests, OK
  - `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 build` → "Project build complete", 0 `warning:`, çıkış 0
- İnceleme: 2 tur (Claude + Gemini). Tur 1: 2 ÖNEMLİ + 6 KÜÇÜK, hepsi düzeltildi. Tur 2: 0 KRİTİK / 0 ÖNEMLİ,
  4 KÜÇÜK; C7/G3, G4, C8 düzeltildi (yalnızca yorum, test denetimi, docstring; 3. inceleme turu açılmadı,
  diff'i yönetici okudu ve testleri çalıştırdı), C9 reddedildi → D7.
- Commit: `docs/aim-protokol` dalında, kullanıcı onayıyla (8 Aralık 2026); D1–D7 ekipçe onaylandı.
- Özet: Protokol Sürüm 2 ile `AIM,<yaw>,<pitch>` satırı (0.1°, yaw [-1800,1799] sarmal, pitch [-900,900]
  sınırlı, RUN'da 50 Hz, LOG'da yok) tanımlandı; C (`line_aim`), Python (`pdproto`), doğrulayıcı
  (`event_check`) ve testler aynı örnek satırları ve aynı sınırları kullanıyor. D1–D7 ekipçe onaylandı (8 Aralık 2026).

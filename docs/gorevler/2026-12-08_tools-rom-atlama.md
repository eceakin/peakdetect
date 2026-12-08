# Görev: ESP32 ROM açılış metnini bozuk saymama

**Durum:** BİTTİ · **Seviye:** HIZLI · **Dal:** `tools/rom-atlama` · **Açılış:** 2026-12-08 · **Uygulayıcı:** core-dev

## 1. İstek

event_check.py ve pdproto.py ESP32 ROM açılış metnini bozuk saymasın, ayrı bir "atlanan"
sayacında göstersin; testleri de eklensin.

Kullanıcının onayla birlikte verdiği değişiklik (aynen):

> Atlama kuralı "ilk BOOT'tan önce" olmasın, çünkü ROM metni her resette gelir (EN'e basınca
> BOOT'tan sonra da gelir). Kural şu olsun: protokol önekiyle başlamayan ve ESP32 ROM açılış
> kalıplarından birine uyan satırlar (`ets `, `rst:`, `configsip:`, `clk_drv:`, `mode:`, `load:`,
> `entry` ile başlayanlar) nerede gelirse gelsin atlanan sayılsın; ayrıştırılamayan diğer her
> satır bozuk sayılsın. Kalıp listesi pdproto.py'de tek yerde dursun. Testlere ekle:
> BOOT – ROM metni – BOOT dizisi (oturum ortasında EN reseti) bozuk 0 vermeli; ROM kalıbına
> uymayan çöp satır her yerde bozuk sayılmalı.

## 3. Plan

1. `tools/pdproto.py`: ROM açılış kalıplarının listesi tek bir sabitte (`ROM_BOOT_PREFIXES`)
   tutulur. Yanında `is_rom_boot_line(text) -> bool` yardımcısı olur: satır protokol önekiyle
   (`BOOT,` `EVT,` …) başlamıyor **ve** kalıplardan biriyle başlıyorsa doğru döner. Var olan
   fonksiyonların davranışı değişmez.
2. `tools/event_check.py`: `CheckResult`'a `skipped` sayacı eklenir. `add()` ayrıştırma başarısız
   olduğunda önce `pdproto.is_rom_boot_line` sorar: uyarsa `skipped` artar, uymazsa eskisi gibi
   `bad` listesine girer. Konumdan (BOOT'tan önce/sonra) bağımsızdır. Raporda
   `atlanan satir  : N` satırı görünür; atlanan satırlar çıkış kodunu etkilemez.
3. Testler (`tools/tests/`):
   - `is_rom_boot_line`: her kalıp için doğru; protokol satırı, boş satır, çöp için yanlış.
   - Gerçek ROM metni (`docs/test_records/2026-12-08_uart_boot.txt` içindeki örnek) + BOOT →
     bozuk 0, atlanan > 0, çıkış 0.
   - BOOT – ROM metni – BOOT (oturum ortasında EN reseti) → bozuk 0.
   - ROM kalıbına uymayan çöp satır BOOT'tan önce de sonra da bozuk.
   - Protokol önekli ama bozuk satır (ör. `EVT,xx`) bozuk kalır.
4. Belgeler: `docs/protocol.md` değişmez (protokol aynı). `event_check.py` modül docstring'i
   yeni sayacı anlatacak şekilde güncellenir.
5. Doğrulama: `python -m unittest discover tools/tests -v`. C kodu değişmediği için host testleri
   ve firmware derlemesi gerekmez.

Onay: kullanıcı (Ece Akın), 2026-12-08. Bitmiş modüllere (`tools/pdproto.py`,
`tools/event_check.py`) dokunma onayı bu iş için verildi; kural yukarıdaki değişiklikle onaylandı.

## 4. Uygulama (uygulayıcı)

### Değişen dosyalar

- `tools/pdproto.py`: `ROM_BOOT_PREFIXES` sabiti (7 kalıp, bölüm 1'deki liste aynen) ve
  `is_rom_boot_line(text) -> bool`. Modül docstring'ine bir satır eklendi. Var olan fonksiyonlar
  (`parse_line`, `FrameParser` …) değişmedi.
- `tools/event_check.py`: `CheckResult.skipped` sayacı; `add()` ayrıştırma başarısız olunca önce
  `pdproto.is_rom_boot_line` sorar (uyarsa `skipped += 1`, uymazsa eskisi gibi `bad`). Rapora
  `atlanan satir : N` satırı (her zaman, `bozuk satir` satırlarının hemen altında). Çıkış kodu
  mantığı aynı (`ok = not r.bad`), atlananlar etkilemez. Modül docstring'i güncellendi.
- `tools/tests/test_tools.py`: yeni `TestRomBoot` sınıfı, 10 test (var olan testlere dokunulmadı).

### Verilen kararlar

1. ROM kontrolü yalnızca `parse_line` hata verdiğinde yapılır; geçerli protokol satırı asla
   atlanmaz. `is_rom_boot_line` ayrıca `_LINE_TYPE` (protokol öneki) kontrolünü yapar (plan gereği;
   bugünkü kalıplarla çakışma yok, ileride eklenecek kalıplara karşı güvence).
2. Eşleşme büyük/küçük harfe duyarlı ve satırın ilk karakterinden başlar; yalnızca sondaki
   `\r\n` kırpılır. Baştaki boşluk ya da çöp byte'la başlayan ROM satırı (`" ets ..."`) bozuk sayılır.
   `entry` kalıbı bölüm 1'deki gibi boşluksuz tutuldu.
3. Rapor etiketi diğer etiketlerle hizalı yazıldı: `atlanan satir : N` (planda iki boşluk vardı;
   hizalama için tek boşluk, sütun `bozuk satir   :` ile aynı). Satır N=0 iken de basılır.
4. Atlanan satırlar satır numarasıyla listelenmez (yalnızca sayı); `bad` listesinin biçimi aynı kaldı.
5. Testlerdeki ROM örneği `docs/test_records/2026-12-08_uart_boot.txt` event_check çıktısından
   aynen alındı (bir reset = 9 ROM satırı + 2 boş satır).

Testlerin kanıtladıkları: her kalıp (ve gerçek 9 ROM satırı, `\r\n` ile de) doğru; protokol
satırları, `EVT,xx`, boş satır, `I (..)` ESP-IDF log'u, `---` monitör satırı, kalıbın eksik/bitişik/
büyük harfli/başı boşluklu biçimleri yanlış; `parse_line` ROM satırını hâlâ reddediyor; ROM+BOOT →
bozuk 0, atlanan 9, çıkış tamam; ROM–BOOT–…–ROM–BOOT–ROM–BOOT (oturum ortasında EN reseti) →
bozuk 0, atlanan 27, BOOT=3; çöp satır BOOT'tan önce de sonra da bozuk; `EVT,xx` ve `BOOT,ets `
bozuk kalıyor; canlı mod (`main --port`, taklit seri port) ROM metniyle çıkış 0.

### Doğrulama

| Komut | Sonuç |
|---|---|
| `python -m unittest discover tools/tests -v` | 51 test, OK (0 atlanan; yeni 10 `TestRomBoot` testi dahil, var olan 41 test geçiyor) |
| `python tools/event_check.py <kayıt> --expect BOOT=3` (kayıt = `2026-12-08_uart_boot.txt` satır 98–133, event_check'in kartta okuduğu ham satırlar, scratchpad'e kopyalandı) | `bozuk satir : 0`, `atlanan satir : 27`, `beklenen BOOT: 3, gelen: 3 [tamam]`, `SONUC : TAMAM`, çıkış 0 (önce: bozuk 27, SORUN VAR) |
| Host testleri / firmware derleme | Çalıştırılmadı: C kodu değişmedi (plan madde 5) |

### Açık sorular / kart gerektiren adımlar

- Kalıp listesi test kaydındaki ROM metnini tam karşılıyor: kayıttaki 9 satır türünün (`ets`,
  `rst:`, `configsip:`, `clk_drv:`, `mode:`, `load:` ×3, `entry`) hepsi listede; eksik satır yok.
  Listeye ekleme yapılmadı.
- Kayıtta görülmeyen ama ESP32 ROM'unun başka durumlarda bastığı satırlar bugün **bozuk** sayılır
  (ör. indirme modunda `waiting for download`, derin uykudan uyanışta `ets ...`'ten sonra gelebilen
  ek satırlar, flash okuma hatası metinleri). Gerekirse kayıtla kanıtlanıp listeye ekip kararıyla
  eklenmeli.
- Reset anında satırın başına çöp byte düşerse (ör. `\x00ets Jul ...` ya da decode sonrası `?ets`)
  o satır bozuk sayılır (karar 2). Test kaydında böyle bir durum yok; kartta görülürse ele alınmalı.
- Kartla yeniden doğrulama (isteğe bağlı): `python tools/event_check.py --port COM9 --seconds 30 --expect BOOT=3`
  ile EN'e basarak `bozuk satir : 0`, `SONUC : TAMAM` görülmesi; kanıt `docs/test_records/` altına.

## 5. İnceleme – Claude (reviewer)

### Tur 1
Test: `python -m unittest discover tools/tests` → Ran 51 tests, OK
- C1 | ÖNEMLİ | bringup/README.md:144-148 | 5.3 `uart_boot` ölçütü hâlâ "`bozuk satir` listesinde yalnızca ROM açılış satırları var" ve "ROM satırları `event_check`'te şimdilik bozuk sayıldığı için … `SONUC : SORUN VAR` ve çıkış kodu 1 olabilir" diyor. Bu değişiklikten sonra ikisi de yanlış: ROM satırları artık `atlanan satir` sayacına gidiyor, beklenen sonuç `bozuk satir : 0`, `SONUC : TAMAM`, çıkış 0 (uygulayıcının bölüm 4'teki doğrulaması da bunu gösteriyor). Belge ile araç uyumsuz. | Ölçütü güncelle: `bozuk satir : 0`, `atlanan satir : 27` (3 reset × 9), `beklenen BOOT: 3, gelen: 3 [tamam]`, `SONUC : TAMAM`. "Şimdilik bozuk sayılır (D5)" cümlesini kaldır ya da "bu görevde çözüldü" diye değiştir. Satır 66'daki D5 notuna, metnin `event_check`'te atlandığını belirten kısa bir ek yeterli.
- C2 | KÜÇÜK | AGENTS.md:41 | "Şu anki durum" bölümünde "`event_check` onu bozuk sayar (açık iş)" yazıyor; birleştirmeden sonra bu bilgi eskimiş olur. | Kapanışta yönetici güncellesin: "ROM açılış metni `event_check`'te atlanır (`pdproto.ROM_BOOT_PREFIXES`)".
- C3 | KÜÇÜK | tools/pdproto.py:212, tools/tests/test_tools.py:635 | `is_rom_boot_line` içindeki `_LINE_TYPE` koruması hiçbir testte çalışmıyor. Bugünkü kalıplar protokol önekleriyle çakışmadığı için `"BOOT,ets "` zaten hiçbir kalıpla başlamıyor ve korumaya varmadan `startswith` ile False dönüyor; korumayı silmek hiçbir testi kırmaz. Karar 1'de anlatılan "ileride eklenecek kalıplara karşı güvence" kanıtlanmamış durumda. | `mock.patch.object(pdproto, "ROM_BOOT_PREFIXES", ("BOOT",))` ile `is_rom_boot_line("BOOT,0.1.0,POWERON,0x00")` → False testi ekle ya da korumanın test edilmediğini kabul et.
- C4 | KÜÇÜK | tools/tests/test_tools.py:647 | `TestEventCheck.run_live(self, …)` başka bir TestCase sınıfının örnek metodunu `TestRomBoot` örneğiyle çağırıyor. Python 3'te çalışıyor ama iki sınıf arasında gizli bir bağ kuruyor. | `run_live`'ı modül düzeyinde bir yardımcıya taşı ya da `@staticmethod` yap. (Var olan testlere dokunmama kararı yüzünden bırakılabilir.)

Not (bulgu değil): Bölüm 1'deki kural doğru uygulanmış. Kalıp listesi yalnızca `pdproto.py`'de; atlama yalnızca `parse_line` başarısız olunca yapılıyor ve konuma bakmıyor; `ok = not r.bad` değişmemiş; BOOT–ROM–BOOT ve "çöp her yerde bozuk" testleri var. Satır başına çöp byte düşmesi riski (`read_serial` `errors="replace"`) bölüm 4'te açık soru olarak yazılmış; kartla doğrulanmadı.

## 7. Karar ve düzeltmeler

| Bulgu | Yönetici kararı | Uygulayıcı yanıtı |
|---|---|---|
| C1 | DÜZELT (`bringup/README.md` 5.3 ölçütü ve D5 notu) | DÜZELTİLDİ: `bringup/README.md` 5.3 ölçütü `bozuk satir : 0`, `atlanan satir : 27` (3 reset × 9, `pdproto.ROM_BOOT_PREFIXES`), `beklenen BOOT: 3, gelen: 3 [tamam]`, `SONUC : TAMAM`, çıkış 0 olarak yeniden yazıldı; "şimdilik bozuk sayılır / SORUN VAR olabilir" maddesi kaldırıldı. D5 notuna (satır 66–68) ROM metninin `event_check`'te `atlanan satir` sayacına gittiği eklendi. Kod değişmedi. |
| C2, C3, C4 | KÜÇÜK: HIZLI seviyede düzeltilmez, bölüm 8'e not. C2 kapanışta `AGENTS.md` önerisi olarak kullanıcıya sunulur | — |

## 8. Ekip onayı bekleyen kararlar

- **Not (KÜÇÜK bulgular):** C2 `AGENTS.md` "Şu anki durum"daki "`event_check` onu bozuk sayar
  (açık iş)" ifadesi eskidi (kapanışta öneri olarak sunuldu). C3 `is_rom_boot_line` içindeki
  protokol öneki koruması testle sınanmıyor. C4 `TestRomBoot`, `TestEventCheck.run_live`'ı
  sınıf dışından çağırıyor; ileride modül düzeyi yardımcıya taşınabilir.

- **ROM açılış metni kuralı:** Protokol önekiyle başlamayan ve `pdproto.ROM_BOOT_PREFIXES`
  kalıplarından birine (`ets `, `rst:`, `configsip:`, `clk_drv:`, `mode:`, `load:`, `entry`) uyan
  satırlar, oturumun neresinde gelirse gelsin (her reset, EN'e basma dahil) **atlanan** sayılır ve
  çıkış kodunu bozmaz. Ayrıştırılamayan diğer her satır **bozuk** sayılır. Kalıp listesi yalnızca
  `pdproto.py`'de tutulur. (Kullanıcı Ece Akın önerdi; ekip onayı bekleniyor.)

## 9. Sonuç

- Son doğrulama: `python -m unittest discover tools/tests` → 51 test, OK (C1 düzeltmesinden sonra,
  yönetici çalıştırdı). Host testleri / firmware derleme: gerekmedi (C kodu değişmedi).
- Kartla doğrulama: `python tools/event_check.py --port COM9 --seconds 30 --expect BOOT=3`, EN'e 3 kez
  basıldı → `bozuk satir : 0`, `atlanan satir : 27`, BOOT=3, `SONUC : TAMAM`
  (kanıt: `docs/test_records/2026-12-08_rom_atlama.txt`).
- `AGENTS.md` "Şu anki durum" güncellendi (C2). Kullanıcı bölüm 8'deki notları ve kapanışı onayladı.
- Commit: `tools: event_check ROM açılış metnini atlanan sayar + 10 test` (2026-12-08).
- Özet: ESP32 ROM açılış satırları `pdproto.ROM_BOOT_PREFIXES` kalıplarıyla tanınıp konumdan
  bağımsız `atlanan` sayılıyor; diğer ayrıştırılamayan satırlar bozuk. 10 yeni test. `bringup/README.md`
  5.3 ölçütü yeni davranışa göre güncellendi (C1). Tek inceleme turu (HIZLI).

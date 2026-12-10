# PeakDetect – İkinci Oyun (meyve kesme) + Oyun Seçim Menüsü Planı

Tarih: 10 Aralık 2026 · Durum: **tamamlandı** (11 Aralık 2026) · Başlangıç: `main` = 889b761

Oyunun ekrandaki adı **Peak Slice** olarak kesinleşti. Kodda dosya adları `fruit_*` olarak kalır;
isim yalnızca menüde ve oyun ekranında yazan metindir.

## 1. Hedef

- Sayfa açılınca **oyun seçim menüsü**: `1 – Web Shooter`, `2 – <ikinci oyun>`.
- Seçim klavyeyle, fareyle ya da **kartla** yapılabilir.
- Mevcut oyun (Web Shooter) **hiç değişmeden** kalır; yalnızca bir "sahne"nin içine alınır.
- İkinci oyun: meyveler ekranın altından yukarı fırlar, düşer; oyuncu nişangâhı (kartla ya da fareyle)
  meyvenin üzerinden **hızla geçirerek** keser. Bomba kesilirse can gider.
- Başlangıçta firmware'e dokunmadan yalnızca `game/` içinde ilerleme hedeflendi; kart denemesi
  öncesinde ekip kararıyla hızlı kesmede nişan donmasını kaldırmak için çift yönlü `AIMMODE`
  komutu eklendi (B1, bkz. §2).

## 2. En önemli teknik nokta: kartta "hızlı kesme" sınırı

`aim_tracker` hızlı harekette nişanı **dondurur** (büyü yaparken nişan kaymasın diye):

| Sebep | Eşik (app_config.h) |
|---|---|
| Dönüş hızı | `PD_AIM_FREEZE_W` = 150 °/s |
| Hareket penceresi açıldı (detector) | ivme 0.8 g ya da dönüş 250 °/s |

Kazanç 12 px/° olduğuna göre nişangâh **en fazla ~1800 px/s** hızla hareket edebilir; daha hızlı
silkince donar ve kesme olmaz. Bu yüzden:

- Kesme için gereken hız **oyunda** düşük tutulur: başlangıç 600 px/s (≈ 50 °/s). Yani "sert silkme"
  değil, **kontrollü, akıcı bir süpürme** yeterli.
- Kesme kontrolü yalnızca noktaya değil, **iki ardışık nişan noktası arasındaki çizgiye** bakar
  (AIM 50 Hz geldiği için noktalar arası 20–35 px olabilir; çizgi meyveyi atlamaz).
- Dikey hareketin **pitch yönü** ve kesme akıcılığı B1/B2 sonrası kart denemesinde doğrulandı.

### Kesme modu (B1, Protokol Sürüm 4)

Ekip kararıyla firmware'e PC → kart yönünde ilk komut eklendi (`docs/protocol.md` Sürüm 4):

- `AIMMODE,FREE\n`: kesme modu. `aim_tracker` hızlı dönüşte (`|w| > PD_AIM_FREEZE_W`), hareket
  penceresinde ve doymuş örnekte nişanı **dondurmaz**; doymuş örnek de normal toplanır. Hareket
  tanıma ve `EVT` akışı sürer ama kartın hareket LED/buzzer tepkisi susar (Peak Slice'ta kesme
  sırasında yanlış büyü ötüşü olmaz).
- `AIMMODE,HOLD\n`: varsayılan (açılış değeri, NVS'e kaydedilmez). Web Shooter için eski dondurma
  ve LED/buzzer tepkisi aynen korunur.
- Kart komutu işleyince aynı satırı onay olarak geri gönderir (`RUN`/`FAULT`'ta hemen, `CALIBRATE`'de
  `RUN`'a dönünce; `LOG`'da yok sayılır). `BOOT` sonrası PC istediği modu yeniden gönderir.
- Peak Slice sahnesine girerken oyun `AIMMODE,FREE\n`, çıkarken (menü / Web Shooter) `AIMMODE,HOLD\n`
  göndererek yüksek hızlı süpürmelerde nişan donmasını tamamen kaldırır.

## 3. Mimari: sahneler

Şu an `main.js` tek oyunu çalıştırıyor. Yeni yapı:

```
main.js            -> yalnızca döngü (rAF), Web Serial / oynatma bağlantısı, sahne yöneticisi
scene_manager.js   -> aktif sahneyi tutar; switchTo(ad); olayları ve dt'yi aktif sahneye iletir
menu_scene.js      -> menü (menu_logic.js saf + çizim)
shooter_scene.js   -> mevcut oyun: game_logic + render + effects (DAVRANIŞ AYNI)
fruit_scene.js     -> ikinci oyun: fruit_logic.js saf + fruit_render.js
```

Her sahnenin aynı arayüzü olur:

```js
{ name, enter(shared), exit(), onEvent(ev), update(dtMs), render(ctx) }
// shared = { inputHub, aimMapper, width, height, switchTo(ad), ui: { setLastEvent(text) } }
```

- `inputHub`, `aimMapper`, Web Serial ve kayıt oynatma **ortak** kalır; sahne değişince bağlantı kopmaz.
- Sahne değişimi istendiği anda değil, **bir sonraki karenin başında** uygulanır (kare ortasında
  yarım güncelleme olmasın).
- Saf mantık (DOM/Canvas yok) ayrı dosyada → `node --test` ile test edilir (şimdiki düzen gibi).
- Dosyalar şimdiki gibi `game/` altında düz durur (alt klasör açılmaz).

### Olaylar (input.js değişiklikleri, G2'de)

| Girdi | Olay | Menü | Web Shooter | İkinci oyun |
|---|---|---|---|---|
| Fare / AIM | `aim {x,y}` | kartın üstüne gelme (vurgulama) | nişan | bıçak |
| 1 / 2 / 3 tuşu | `spell {gesture, via:'key'}` | 1/2 = doğrudan oyunu seç | büyü | – |
| Kart hareketi (EVT) | `spell {gesture, via:'card'}` | vurgulanan kartı onayla | büyü | – |
| ← / → | `nav {dir}` (yeni) | seçimi kaydır | – | – |
| Enter | `restart` | seçimi onayla | yeniden başlat | yeniden başlat |
| Fare tıklaması | `click {x,y}` (yeni) | tıklanan kartı seç | – | – |
| Esc | `menu` (yeni) | – | menüye dön | menüye dön |
| Space | `recenter` | ortala | ortala | ortala |

`via` alanı eklenir çünkü menüde "klavyeden 2" ile "kartla yapılan ICE hareketi" farklı anlama gelir.
Mevcut oyun `via`'yı yok sayar → davranışı değişmez.

## 4. Menü tasarımı

- Ekranda iki büyük kart: **Web Shooter** (sol) · **ikinci oyun** (sağ); altta kısa kontrol ipucu.
- **Klavye:** `1` / `2` hemen seçer; ya da `←/→` + `Enter`.
- **Fare:** kartın üstüne gel + tıkla.
- **Kart (bileklik):** bileği sola/sağa çevir → nişangâh hangi kartın üstündeyse o vurgulanır, sonra
  **herhangi bir büyü hareketi** (WEB/ICE/FIRE fark etmez) seçer. Nişangâh hiçbir kartın üstünde
  değilken yapılan hareket bir şey yapmaz. (Bekleyerek seçme yok — ekip kararı.)
  Neden belirli bir hareket değil? Tanıma henüz zayıf (FIRE hiç çıkmıyor, Adım 8 bitmedi).
- **Oyun bitti ekranı** (iki oyunda da): `Enter` = tekrar, `Esc` = menü. Kartla: ekranda iki düğme
  ("Tekrar" / "Menü"), nişangâhla üstüne gel + herhangi bir hareket.
- Oyuna girerken `aimMapper.recenter()` çağrılır.
- İsteğe bağlı: her oyunun en yüksek skoru `localStorage`'da (try/catch ile), menüde gösterilir.

## 5. İkinci oyunun kuralları (başlangıç değerleri)

Bütün sayılar `fruit_logic.js` başında `export const` olarak, birim yorumuyla (şimdiki game_logic gibi).

| Konu | Kural | Başlangıç |
|---|---|---|
| Can | **5 can** (Web Shooter 3 canda kalır) | 5 |
| Bomba | kesilirse **1 can** gider, oyun bitmez | olasılık %8 → en fazla %20 |
| Kaçırma | kesilmeden alttan düşen meyve **1 can** | – |
| Doğum | Alt kenardan, rastgele x, yukarı + biraz yana hız; parabol | aralık 1600 ms → en az 700 ms |
| Yükseklik | Tepe noktası ekranın %45–%85'i | `vy = √(2·g·h)` |
| Yerçekimi | sabit | 900 px/s² |
| Bir atışta meyve | dalga ilerledikçe artar | 1 → en fazla 5 |
| Meyve türleri | elma, portakal, karpuz, limon (farklı yarıçap/puan) | yarıçap 24–40 px, puan 10–30 |
| Bıçak | son 150 ms'lik nişan noktaları; çizgi parçası–daire kesişimi | – |
| Kesme hızı | parça hızı ≥ eşik ise keser | 600 px/s |
| Affedici kesme | meyve yarıçapına ek pay | +10 px |
| Kombo | aynı süpürmede (≤ 250 ms) ≥ 3 meyve | +meyve sayısı × 10 |
| Zorluk | 20 sn'de bir "dalga": daha sık, daha çok, daha çok bomba | – |
| Deterministik | tohumlu RNG (game_logic'teki gibi) → testler tekrarlanabilir | – |

Görsel: meyveler Canvas şekilleriyle **kendimiz çiziyoruz** (resim dosyası ya da başka oyundan görsel yok);
kesilince iki yarım dönerek düşer, meyve rengi damlacıklar, bıçak izi solan beyaz çizgi.

## 6. İş listesi (her iş = 1 dal = 1 PR, agy yazar + agy inceler)

| # | İş | Dal | Kart? | Çıktı / doğrulama |
|---|---|---|---|---|
| **G1** | Sahne yöneticisi + mevcut oyunu `shooter_scene.js`'e taşıma. **Davranış değişmez.** Bu plan `docs/`'a eklenir | `game/sahne-yoneticisi` | Hayır | `scene_manager` testleri; eski 5 test dosyası aynen geçer; elle: oyun eskisi gibi |
| **G2** | Menü: `menu_logic.js` (saf: vurgulama, onay) + çizim; `input.js`'e `via`, `nav`, `click`, `menu`; oyun bitti → menü | `game/menu` | Hayır | `menu_logic` testleri |
| **G3** | `fruit_logic.js` saf mantık: doğum, parabol, bıçak izi, kesme, hız eşiği, bomba, can, kombo, dalga | `game/meyve-mantik` | Hayır | `fruit_logic` testleri (aşağıda) |
| **G4** | `fruit_render.js` + `fruit_scene.js`: çizim, yarımlar, damlacıklar, iz, HUD, oyun bitti; menüden bağlama | `game/meyve-cizim` | Hayır | **MF1: ikinci oyun fareyle oynanıyor** |
| **G5** | ~~Kartla ince ayar (`setGain`, kesme eşiği)~~ **Gerekmedi:** kart testinde mevcut kazanç (`12 px/°`) ve kesme hızı (`600 px/s`) uygun bulundu | – | Evet | **MF2: Peak Slice kartla oynanıyor (tamam)** |
| **G6** | Belgeler: `game/README.md`, `docs/oyun-mvp-plani.md`, `docs/ikinci-oyun-plani.md`, `docs/rapor-ek-ozellikler.md`, `AGENTS.md` | `docs/ikinci-oyun` | Hayır | **Tamam** |

Ek firmware/oyun adımları (kesme modu):
- **B1** (firmware + protokol Sürüm 4 + `pdproto`/`event_check`): **Tamam**
- **B2** (oyun `aim_mode.js`, `serial.js` yazma, rozet ve sahne bağlantısı): **Tamam**

### Kart B1 ve oyun doğrulama sonuçları

- `event_check.py --send` ile **FREE** modu testi: en uzun sabit (donuk) `AIM` serisi **0.14 s**, komut onayı **1/1**.
- **HOLD → FREE → HOLD** geçiş testi: komut onayı **2/2**.
- Tarayıcıda kart bağlıyken Peak Slice oynanırken **EN reset** (`BOOT`) sonrası oyunun otomatik olarak `AIMMODE,FREE` yeniden gönderip serbest moda döndüğü doğrulandı.
- Mevcut nişan kazancı (**12 px/°**) ve kesme hızı eşiği (**600 px/s**) kartla akıcı ve rahat bulundu; bu yüzden G5 (ek ayar dalı) gerekmedi ve **MF2** tamamlandı.

### Bilinen küçük eksikler (düzeltme yapılmadı, not olarak bırakıldı)

- `tools/event_check.py` içindeki "aim sabit seri" ölçümü, kart tamamen hareketsiz dururken de aynı `AIM` değerleri peş peşe geldiği için uzar (donma ile hareketsizliği ayırt etmez; ölçüm yalnızca kart hareket halindeyken anlamlıdır).
- Seri port açılırken USB-UART tamponunda birikmiş satırlar anlık hız ölçümünü (Hz) şişirebilir.

Gerçekleşen sıra: **G1 → G2 → G3 → G4 → B1 → B2 → G6** (G5 gerekmedi).
Hareketle güç (ICE = yavaş çekim, FIRE = patlat, WEB = havada tut) bu dönem **yapılmayacak** (ekip kararı);
sonraki sürüm fikri olarak kalır.

### G2 testleri (en az bunlar)

1. `1` → Web Shooter, `2` → ikinci oyun seçilir (`via:'key'`).
2. `←/→` vurgulamayı değiştirir, kenarda durur; `Enter` vurgulananı seçer.
3. Nişangâh bir kartın üstündeyken `via:'card'` hareketi o kartı seçer (WEB, ICE, FIRE hepsi).
4. Nişangâh hiçbir kartın üstünde değilken `via:'card'` hareketi hiçbir şey seçmez.
5. Tıklama yalnızca kartın içindeyse seçer.

### G3 testleri (en az bunlar)

1. Aynı tohum → aynı doğum dizisi.
2. Meyve parabolü: tepe yüksekliği verilen aralıkta, ekranın üstünden taşmaz.
3. Yavaş parça (< eşik) meyveyi kesmez; hızlı parça keser.
4. Nokta meyvenin iki yanında olsa bile çizgi parçası meyveden geçiyorsa keser (atlama yok).
5. Bir meyve bir kez kesilir (aynı süpürmede iki puan yok).
6. Bomba kesilince can −1; meyve alttan kaçınca can −1; başlangıç 5 can; can 0 → oyun bitti.
7. Aynı süpürmede 3 meyve → kombo puanı.
8. Uzun `dt` alt adımlara bölünür (game_logic'teki `MAX_SUBSTEP_MS` gibi), hızlı meyve çarpışmayı kaçırmaz.
9. `restart` her şeyi sıfırlar.

## 7. Kesinleşen kararlar (10 Aralık 2026)

| Konu | Karar |
|---|---|
| Bomba | Kesilince 1 can gider |
| Can | İkinci oyunda toplam 5 can |
| Kartla menü seçimi | Nişangâhla kartın üstüne gel + herhangi bir hareket (bekleyerek seçme yok) |
| Kart denemesi | En sona (G5) alındı; G1–G4 kartsız |
| Hareketle güçler | Bu dönem yok |
| Firmware | Başlangıçta dokunulmaması planlandı; sonra ekip kararıyla B1 (`AIMMODE,FREE` / `AIMMODE,HOLD`, Protokol Sürüm 4) eklendi. Mevcut kazanç (`12 px/°`) ve kesme hızı (`600 px/s`) kartla uygun bulunduğu için ek ayar (G5) gerekmedi |
| Rapor | İkinci oyun öneri belgesinde yok → "ek özellik" olarak yazılır |
| İsim | **Peak Slice** |

## 8. Riskler

- Hızlı süpürmede nişan donması → §2 ve firmware kararı.
- Pitch yönü ters olabilir → kart denemesinde doğrulandı; ters çıkması halinde `PD_AIM_PITCH_SIGN` ile değiştirilebilir.
- Yaw kayması uzun oyunda nişangâhı kaydırır → Space ile ortalama, oyuna girerken otomatik ortalama.
- Kart denemesinde mevcut eşikler (`12 px/°`, `600 px/s`) uygun bulundu; ileride gerekirse sabitler tek yerde (`aim_map.js`, `fruit_logic.js`) olduğu için kolayca güncellenebilir.
- G1'de eski oyunu bozmak → G1 yalnızca taşıma yapar, yeni özellik eklemez; eski testler aynen geçmeli.

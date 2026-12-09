# Görev: Oyun görsel efektleri – kırmızı tuğla duvar, ağ ipi, ateş topu, buz kalkanı

**Durum:** BİTTİ (HIZLI) · **Dal:** `game/efektler` · **Açılış:** 2026-12-10 · **Uygulayıcı:** game-dev

## 1. İstek

Ece: "MahrusMukto/Web-Shooters projesinde arka planda (tuğla duvar) ve ateş edince örümcek ağı
atılıyor gibiydi. Bizim projede yapabilir miyiz? … Arka planda tuğla renkleri kırmızı olsun."

Web-Shooters (Processing) kodu yalnızca fikir kaynağıdır; kopyalanmaz (depoda lisans yok).
Oradaki fikir: kodla çizilen tuğla duvar; alt ortadan hedefe dalgalanarak giden beyaz ip;
ip inince kollu + halkalı, hafif eğri bir örümcek ağı.

## 3. Plan

1. Yeni `game/effects.js` (yalnızca çizim, DOM yok, Canvas ctx parametre):
   - Kırmızı tuğla duvar arka planı (deterministik renk değişimi, ekran boyutu değişince yeniden hesap,
     önbelleğe alınmış çizim). Efektler ve düşmanlar okunaklı kalsın diye koyu ton + karartma katmanı.
   - WEB: oyuncudan hedefe sinüsle dalgalanan, sona doğru yavaşlayan beyaz ip; inince ağ (12 kol, 5 eğri halka).
     İnen ağlar çizim tarafında bir süre kalır ve solar (en fazla N ağ); isabette ağın ortasında sarılmış örümcek (koza).
   - FIRE: turuncu-sarı ateş topu + kıvılcım kuyruğu; inince patlama halkası.
   - ICE: kalkan açılışında buz kristali/altıgen parıltı; yansıma efektinde buz kıvılcımı.
2. `game/render.js`: `drawGrid` yerine duvar; `drawEffects` büyü türüne göre effects.js'e yönlenir.
   `game_logic.js`, `protocol.js`, `serial.js` değişmez. Oyun kuralları ve zamanlamalar aynı.
3. Saf geometri fonksiyonları (tuğla yerleşimi, ip noktaları, ağ noktaları, yumuşatma) dışa açılır;
   `game/tests/effects.test.js` ile `node --test game/tests/`.

Onay: HIZLI seviye, plan onayı gerekmez (paylaşılan dosyaya dokunulmuyor).

## 4. Uygulama (uygulayıcı)

### Değişen dosyalar

- `game/effects.js` (yeni): tuğla duvar, WEB ip/ağ/koza, FIRE topu + patlama, ICE parıltı; saf fonksiyonlar dışa açık.
- `game/render.js`: `drawGrid` -> `drawWall` + `drawCenterMark` (merkez işareti kaldı); eski `drawEffects` kaldırıldı, `effects.js`'ten gelen kullanılıyor. `drawIceShield` aynı.
- `game/main.js`: 3 satır (import, `tickEffects(dtMs)` her karede `update`'ten sonra, yeniden başlatmada `resetEffects()`).
- `game/tests/effects.test.js` (yeni, 11 test), `game/README.md` (dosya listesi).
- `game_logic.js`, `protocol.js`, `serial.js` değişmedi.

### Verilen kararlar

- Zaman: Date.now/performance.now kullanılmadı. `effects.js` kendi saatini tutar; `main.js` her karede `tickEffects(dtMs)` çağırır (dt zaten `MAX_DT_MS` ile sınırlı, sekme arka plana gidince ağlar zıplamaz). `renderScene` imzası değişmedi; en az değişiklik bu oldu. Restart akışı: `main.js`'te `inputHub` 'restart' olayı (Enter) -> `pendingEvents.push(restart)` yanında `resetEffects()`.
- İnen ağ: `trackLandedWeb(fx)` WEB efekti uçuşu bitirince (ageMs >= flightMs) ağı listeye ekler (WeakSet ile bir kez), `bornMs` uçuş sonuna göre ayarlanır. Ömür 2200 ms (son 700 ms solar), en fazla 6 ağ. Ağ tohumu hedef konumundan türetilir (Math.random yok).
- WEB uçuşunda ip çizilir; ip ucu `1-(1-t)^3` ile yavaşlar. Dalga atış başında ve hedefte sıfır (ip oyuncudan çıkıp hedefe oturur).
- Tuğla rengi: konumdan hash + bilineer değer gürültüsü (yumuşak komşu farkı); R 105-165, G 30-52, B 26-42 -> hep kırmızı baskın. Duvar offscreen canvas'ta (OffscreenCanvas yoksa `document.createElement`), boyut değişince yeniden çizilir; karartma katmanı %40 duvarın içine pişirilir. Node testleri Canvas'a hiç dokunmuyor.
- `SPELL_COLORS` render.js'te dışa açık kaldı (kullanılmıyor ama başka yer import ediyor olabilir diye silinmedi).

### Doğrulama

| Komut | Sonuç |
|---|---|
| `node --check` effects.js, render.js, main.js, tests/effects.test.js | geçti |
| `node --test game/tests/*.test.js` | 45 test, 45 geçti (34 eski + 11 yeni) |
| C1 turu: `node --test game/tests/*.test.js` | 48 test, 48 geçti (3 Canvas testi eklendi) |
| sahte ctx ile `drawWall` + her tür/yaş/hit için `drawEffects` | hata yok (Canvas görsel doğrulaması yapılmadı) |

### Açık sorular / kart gerektiren adımlar

Tarayıcıda denenecekler (`game` klasöründe `python -m http.server 8000`, Chrome/Edge, `http://localhost:8000`):

1. Arka plan kırmızı tuğla; sıralar yarım kaydırılmış, harç koyu, ekran ortasında küçük artı işareti görünüyor mu? Düşmanlar, kırmızı mermiler ve FIRE efekti duvardan ayırt ediliyor mu (gerekirse `WALL_DIM_ALPHA` artır)?
2. Pencere/canvas boyutu değişirse duvar yeniden çiziliyor mu (canvas sabit 960x600 ise değişmez).
3. Bir örümceğe nişan alıp `1`: beyaz ip dalgalanarak gidiyor, sona doğru yavaşlıyor, hedefte düğüm; örümcek kaybolsa da ağ ~2 sn kalıp solarak siliniyor; isabette ortada koza. Boş yere `1`: ağ daha küçük ve soluk.
4. Arka arkaya (500 ms bekleme) çok WEB atınca en fazla 6 ağ kalıyor.
5. `3` (FIRE): turuncu-sarı top + kıvılcım kuyruğu, inince patlama; golem yoksa küçük/soluk.
6. `2` (ICE): kalkan açılırken buz parıltı ışınları; büyücü mermisi kalkana çarpınca buz kıvılcımı.
7. Oyun bitince Enter: eski ağlar yeni oyunda görünmüyor.
8. Konsolda hata yok; kare hızı akıcı.

## 5. İnceleme – Claude (reviewer)

### Tur 1
Test: node --test game/tests/*.test.js → 45 test, 45 geçti, 0 kaldı (node v22.23.5)
Kontrol edildi, sorun yok: game_logic.js/protocol.js/serial.js değişmemiş; tickEffects(dt) update'ten sonra; MAX_DT_MS (100) < SPELL_FLIGHT_MS (180); WeakSet gerekli ve yeterli; resetEffects tek restart yolunda (main.js:232); save/restore dengeli; duvar önbelleği boyutla yenileniyor (state.width/height açılışta bir kez alındığı için pratikte tetiklenmez).
- C1 | ÖNEMLİ | game/tests/effects.test.js | Canvas tarafı için commit'lenmiş test yok (save/restore dengesi, duvar önbelleği, drawEffects → trackLandedWeb) | Sahte ctx + sahte OffscreenCanvas ile test ekle.
- C2 | KÜÇÜK | game/effects.js:283 | bornMs telafisi test edilmiyor.
- C3 | KÜÇÜK | game/effects.js:392 | drawLandedWeb her karede webGeometry'yi yeniden hesaplıyor; büyüme bitince önbelleğe alınabilir.
- C4 | KÜÇÜK | game/render.js:421 | Opak duvarın altında gereksiz tam ekran fillRect.
- C5 | KÜÇÜK | game/effects.js | Çizim fonksiyonlarında birkaç adsız sayı (kıvılcım sayısı, oranlar).
- C6 | KÜÇÜK | game/render.js:12 | SPELL_COLORS artık kullanılmıyor; başlık yorumu güncel değil.
Doğrulanmadı (reviewer): görsel sonuçlar. Yönetici tarayıcıda (headless Chrome, Playwright) ekran görüntüsüyle kontrol etti: duvar kırmızı, düşmanlar/nişangah/HUD okunaklı, WEB ipi + inen ağ, FIRE topu, ICE kalkan parıltısı görünüyor; sayfa hatası yok.

## 7. Karar ve düzeltmeler

| Bulgu | Yönetici kararı | Uygulayıcı yanıtı |
|---|---|---|
| C1 | DÜZELT | DÜZELTİLDİ: effects.test.js'e sahte ctx (Proxy) ile 3 Canvas testi eklendi (tür x yaş x hit save/restore dengesi, drawEffects -> ağ bir kez, sahte OffscreenCanvas ile drawWall önbelleği); test için effects.js'e `resetWallCache()` eklendi, davranış aynı |
| C2–C6 | KÜÇÜK: HIZLI seviye gereği düzeltilmez, bölüm 8'e not | |

## 8. Ekip onayı bekleyen kararlar

- Arka plan ızgara yerine kırmızı tuğla duvar (%40 karartma). Kırmızı FIRE ve büyücü mermileriyle karışırsa `WALL_DIM_ALPHA` artırılır.
- İnen WEB ağları oyun mantığından bağımsız, yalnızca çizim tarafında 2200 ms kalır (en fazla 6).
- Not (sonraki küçük temizlik): C2–C6.

## 9. Sonuç

- Son doğrulama: `node --test game/tests/*.test.js` → 48/48 geçti (yönetici); headless Chrome ekran görüntüsü: duvar, WEB ipi + ağ, FIRE, ICE görünüyor, sayfa hatası yok.
- Commit: `game: kirmizi tugla duvar + WEB/FIRE/ICE efektleri (effects.js) + 14 test`
- Özet:

# PeakDetect – Ekran Oyunu

Kütüphanesiz, derleme adımı olmayan HTML + Canvas + düz JavaScript (ES modülleri) ekran oyunu.

## Oyunu açma

`game` klasöründe yerel HTTP sunucusu başlatın (ES modülleri ve Web Serial için `localhost` gerekir; `index.html`'ye çift tıklayarak açmayın):

```powershell
cd game
python -m http.server 8000
```

Ardından Chrome veya Edge'de `http://localhost:8000` adresini açın.

> **Önbellek uyarısı:** Kod güncellemelerinden sonra tarayıcının eski ES modüllerini önbellekten yüklememesi için Geliştirici Araçları (F12) → **Network** sekmesinde **Disable cache** kutucuğunu işaretli tutun.

### Kontroller

- **Menü:**
  - **Klavye:** `1` (Web Shooter), `2` (Peak Slice) veya `←/→` + `Enter`
  - **Fare:** Kartın üstüne gelip tıklama
  - **Kart:** Bileği çevirerek nişangâhı kartın üstüne getir + herhangi bir büyü hareketi (`WEB`/`ICE`/`FIRE`)
- **Web Shooter:**
  - **Fare / Klavye:** Fare = nişan, `1` = `WEB` (yeşil), `2` = `ICE` (mavi), `3` = `FIRE` (kırmızı)
  - **Kart:** Bilekle nişan al + büyü hareketi (`WEB` = örümcek koşucu, `ICE` = okçu büyücü mermisini yansıtma, `FIRE` = taş golem)
- **Peak Slice:**
  - **Fare / Kart:** Fareyi veya kart nişangâhını meyvelerin üzerinden hızla geçirerek kes; bombaya dokunma (`1`/`2`/`3` büyü tuşları ve kartın büyü hareketleri oyun sırasında yok sayılır)
- **Ortak kontroller:**
  - **`Space`:** Nişangâhı ekran ortasına al (her sahnede)
  - **`Esc`:** Oyun seçim menüsüne dön
  - **Oyun bitti ekranı:** `Enter` (Tekrar), `Esc` (Menü), `←/→` + `Enter`, fare tıklaması veya kartla düğmenin üstüne gelip herhangi bir büyü hareketi

### Peak Slice kuralları

- **Can:** Oyuncu **5 can** ile başlar (Web Shooter'da 3 can). Can 0 olunca oyun biter.
- **Kesme:** Nişangâhın ardışık iki noktası arasındaki çizgi parçası meyveden geçiyor ve hızı en az **600 px/s** ise meyve kesilir (+10 px affedici kesme payı). Meyve puanları: karpuz 10, portakal 15, elma 20, limon 30.
- **Bomba:** Kesilirse **1 can** gider (oyun hemen bitmez).
- **Kaçan meyve:** Kesilmeden ekranın altından düşen her meyve **1 can** götürür.
- **Kombo:** Aynı süpürmede (ardışık kesmeler arası ≤ 250 ms) **3 veya daha fazla** meyve kesilirse `meyve sayısı × 10` ek puan verilir.
- **Zorluk:** Her **20 saniyede** bir seviye artar; doğum aralığı kısalır (1600 ms → en az 700 ms), bir atıştaki meyve sayısı artar (1 → en fazla 5) ve bomba olasılığı yükselir (%8 → en fazla %20).
- **Rekor:** En yüksek skor tarayıcıda (`localStorage`) saklanır ve oyun seçim menüsünde gösterilir.

### Web Serial ve kayıt oynatma

- **Karta bağlan**: Chrome veya Edge üzerinde (`http://localhost:8000`) 115200 baud Web Serial portu açar, açılır açılmaz DTR/RTS sinyallerini kapatır. Bağlantı koparsa uyarı gösterir ve fare/klavye çalışmaya devam eder.
- **Kayıt aç**: Bir seri çıktı kaydını (ör. `samples/ornek_kayit.txt`) seri porttan geliyormuş gibi oynatır (her `AIM` = 20 ms). Kayıt oynatma sırasında karta komut gönderilmez.
- **Kesme modu (`AIMMODE`) ve nişan modu rozeti**: Kart bağlıyken Peak Slice sahnesine girildiğinde oyun karta `AIMMODE,FREE` gönderir (hızlı süpürmelerde nişan donmaz, kartın hareket LED/buzzer tepkisi susar), çıkıldığında `AIMMODE,HOLD` gönderir. Kart bağlandığında veya resetlendiğinde (`BOOT`) istenen mod otomatik yeniden iletilir; onay gelmezse 1 sn arayla en fazla 3 kez tekrar denenir. Üst paneldeki rozet durumu gösterir:

| Rozet | Anlamı |
|---|---|
| `Nişan: Normal` | `AIMMODE,HOLD` kart tarafından onaylandı (menü ve Web Shooter: büyü hareketinde nişan donar, LED/buzzer açık) |
| `Nişan: Serbest` | `AIMMODE,FREE` kart tarafından onaylandı (Peak Slice: hızlı süpürmede nişan donmaz, hareket LED/buzzer sessiz) |
| `Nişan: bekleniyor…` | Komut karta gönderildi, onay bekleniyor (en fazla 3 deneme, 1 sn arayla) |
| `Nişan: onaysız` | 3 denemede onay gelmedi (eski firmware veya bağlantı sorunu) |
| `—` | Kartsız mod (fare/klavye veya kayıt oynatma) |

- Üst çubukta giriş kaynağı (`Fare/klavye` | `Kart` | `Oynatma`), nişan modu rozeti, son `BOOT`/`CFG`/`CAL`/`ERR` satırı ve satır sayaçları (`Geçerli` / `Atlanan` / `Bozuk`) görünür.

## Testleri çalıştırma

Saf mantık modülleri (`protocol.js`, `aim_map.js`, `aim_mode.js`, `input.js`'in `keyToHubEvent` fonksiyonu, `menu_logic.js`, `game_logic.js`, `fruit_logic.js`, `fruit_render.js`'in saf efekt yardımcıları, `scene_manager.js`, `serial.js`'in saf fonksiyonları, `effects.js`'in geometri fonksiyonları) DOM/Canvas kullanmaz ve Node.js test çalıştırıcısı ile depo kökünden test edilir:

```powershell
node --test "game/tests/*.test.js"
```

(Linux/macOS kabuklarında veya klasör glob destekleyen ortamlarda `node --test game/tests/*.test.js`.)

## Dosyalar

- `protocol.js` – UART metin satırlarını (`BOOT`, `EVT`, `AIM`, `AIMMODE`, `CFG`, `CAL`, `ERR`, `STAT`) doğrular ve ayrıştırır.
- `aim_map.js` – `AIM` açılarını (0.1°) "kenar yöntemi" ve yaw sarmasıyla ekran koordinatına çevirir.
- `aim_mode.js` – Saf nişan modu (`AIMMODE,FREE` / `AIMMODE,HOLD`) denetleyicisi: bağlanınca/BOOT'ta yeniden gönderme, onay zaman aşımı ve tekrar deneme.
- `input.js` – Tek giriş merkezi (`createInputHub`), saf tuş eşleyici (`keyToHubEvent`) ve fare/klavye kaynağı (`attachMouseKeyboard`).
- `serial.js` – Web Serial bağlantısı (okuma + `sendLine` ile yazma), parça parça bayt satır bölücü, protokol→olay köprüsü (`via: 'card'`, `BOOT`/`AIMMODE` geri çağrımları) ve kayıt oynatma zamanlayıcısı.
- `menu_logic.js` – Saf seçici (`createChooser`, `chooserHandle`) ve menü/oyun bitti düğme yerleşimleri (`createMenuLayout`, `createGameOverLayout`).
- `game_logic.js` – Saf, tohumlu (deterministik) oyun mantığı (düşmanlar, büyüler, ICE kalkanı, bekleme, can/skor/dalga).
- `fruit_logic.js` – Peak Slice saf, tohumlu oyun mantığı (parabolik meyve doğumu, bıçak izi, çizgi–daire kesme, hız eşiği, bomba, can, kombo, seviye/zorluk).
- `fruit_render.js` – Peak Slice Canvas çizimi (offscreen arka plan, dönen meyveler/bomba, ikiye ayrılan yarımlar, damlacıklar, lekeler, patlama + ekran sarsıntısı, bıçak izi, HUD, oyun bitti) ve DOM'suz saf yardımcılar (`localStorage` rekor kaydı dahil).
- `render.js` – Canvas çizimi (düşmanlar, mermiler, ICE kalkanı, HUD, bekleme çubuğu, oyun bitti ekranı).
- `effects.js` – Görsel efektler: kırmızı tuğla duvar (offscreen önbellek), WEB ipi ve inen ağ + koza, FIRE ateş topu/patlama, ICE buz parıltısı. Saf geometri fonksiyonları testlidir.
- `scene_manager.js` – Saf sahne yöneticisi (`createSceneManager`): sahne kaydı, bir sonraki `update()` başında geçiş, olay ve çizim yönlendirme.
- `menu_scene.js` – Oyun seçim menüsü sahnesi (Web Shooter / Peak Slice kartları, Peak Slice en yüksek skoru ve nişangâh).
- `shooter_scene.js` – Mevcut Web Shooter oyununu sahne arayüzüne saran modül (`createShooterScene`) ve oyun bitti düğmeleri.
- `fruit_scene.js` – Peak Slice oyun sahnesi (`createFruitScene`): `fruit_logic`, `fruit_render`, `localStorage` en yüksek skor ve oyun bitti seçicisi.
- `main.js` – Oyun döngüsü (`requestAnimationFrame`, `dt`), Web Serial / oynatma bağlantısı, üst panel, alt ipucu ve sahne yöneticisi.
- `index.html` – Sayfa iskeleti, bağlantı/oynatma düğmeleri, sistem satırı, sayaçlar ve sahneye göre güncellenen alt ipucu.
- `samples/ornek_kayit.txt` – `docs/protocol.md` örneklerinden üretilmiş ~4 saniyelik örnek seri kayıt.
- `tests/` – `protocol.js`, `aim_map.js`, `aim_mode.js`, `input.js`, `menu_logic.js`, `game_logic.js`, `fruit_logic.js`, `fruit_render.js`, `scene_manager.js`, `scene_transitions.test.js`, `serial.js` ve `effects.js` birim testleri.

# PeakDetect – Ekran Oyunu

Kütüphanesiz, derleme adımı olmayan HTML + Canvas + düz JavaScript (ES modülleri) ekran oyunu.

## Oyunu açma

`game` klasöründe yerel HTTP sunucusu başlatın (ES modülleri ve ileride Web Serial için `localhost` gerekir; `index.html`'ye çift tıklayarak açmayın):

```powershell
cd game
python -m http.server 8000
```

Ardından Chrome veya Edge'de `http://localhost:8000` adresini açın.

### Kontroller

- **Menü:** `1` (Web Shooter), `2` (Peak Slice), `←/→` + `Enter`, fareyle kartın üstüne gelip tıklama, ya da kartla nişan alıp herhangi bir büyü hareketi
- **Web Shooter (fare/klavye):** Fare = nişan, `1` = `WEB` (yeşil), `2` = `ICE` (mavi), `3` = `FIRE` (kırmızı)
- **Space:** Nişangahı ekran ortasına al (her sahnede)
- **Esc:** Oyun seçim menüsüne dön
- **Oyun bitti ekranı:** `Enter` (Tekrar), `Esc` (Menü), `←/→` + `Enter`, fare tıklaması, ya da kartla düğme üstünde herhangi bir hareket

### Web Serial ve kayıt oynatma

- **Karta bağlan**: Chrome veya Edge üzerinde (`http://localhost:8000`) 115200 baud Web Serial portu açar, açılır açılmaz DTR/RTS sinyallerini kapatır. Bağlantı koparsa uyarı gösterir ve fare/klavye çalışmaya devam eder.
- **Kayıt aç**: Bir seri çıktı kaydını (ör. `samples/ornek_kayit.txt`) seri porttan geliyormuş gibi oynatır (her `AIM` = 20 ms).
- Üst çubukta giriş kaynağı (`Fare/klavye` | `Kart` | `Oynatma`), son `BOOT`/`CFG`/`CAL`/`ERR` satırı ve satır sayaçları (`Geçerli` / `Atlanan` / `Bozuk`) görünür.

## Testleri çalıştırma

Saf mantık modülleri (`protocol.js`, `aim_map.js`, `input.js`'in `keyToHubEvent` fonksiyonu, `menu_logic.js`, `game_logic.js`, `fruit_logic.js`, `scene_manager.js`, `serial.js`'in saf fonksiyonları, `effects.js`'in geometri fonksiyonları) DOM/Canvas kullanmaz ve Node.js test çalıştırıcısı ile depo kökünden test edilir:

```powershell
node --test "game/tests/*.test.js"
```

(Linux/macOS kabuklarında veya klasör glob destekleyen ortamlarda `node --test game/tests/*.test.js`.)

## Dosyalar

- `protocol.js` – UART metin satırlarını (`BOOT`, `EVT`, `AIM`, `CFG`, `CAL`, `ERR`, `STAT`) doğrular ve ayrıştırır.
- `aim_map.js` – `AIM` açılarını (0.1°) "kenar yöntemi" ve yaw sarmasıyla ekran koordinatına çevirir.
- `input.js` – Tek giriş merkezi (`createInputHub`), saf tuş eşleyici (`keyToHubEvent`) ve fare/klavye kaynağı (`attachMouseKeyboard`).
- `serial.js` – Web Serial bağlantısı, parça parça bayt satır bölücü, protokol→olay köprüsü (`via: 'card'`) ve kayıt oynatma zamanlayıcısı.
- `menu_logic.js` – Saf seçici (`createChooser`, `chooserHandle`) ve menü/oyun bitti düğme yerleşimleri (`createMenuLayout`, `createGameOverLayout`).
- `game_logic.js` – Saf, tohumlu (deterministik) oyun mantığı (düşmanlar, büyüler, ICE kalkanı, bekleme, can/skor/dalga).
- `fruit_logic.js` – Peak Slice saf, tohumlu oyun mantığı (parabolik meyve doğumu, bıçak izi, çizgi–daire kesme, hız eşiği, bomba, can, kombo, seviye/zorluk).
- `render.js` – Canvas çizimi (düşmanlar, mermiler, ICE kalkanı, HUD, bekleme çubuğu, oyun bitti ekranı).
- `effects.js` – Görsel efektler: kırmızı tuğla duvar (offscreen önbellek), WEB ipi ve inen ağ + koza, FIRE ateş topu/patlama, ICE buz parıltısı. Saf geometri fonksiyonları testlidir.
- `scene_manager.js` – Saf sahne yöneticisi (`createSceneManager`): sahne kaydı, bir sonraki `update()` başında geçiş, olay ve çizim yönlendirme.
- `menu_scene.js` – Oyun seçim menüsü sahnesi (Web Shooter / Peak Slice kartları ve nişangâh).
- `shooter_scene.js` – Mevcut Web Shooter oyununu sahne arayüzüne saran modül (`createShooterScene`) ve oyun bitti düğmeleri.
- `fruit_scene.js` – Peak Slice yer tutucu sahnesi (G4'te doldurulacak).
- `main.js` – Oyun döngüsü (`requestAnimationFrame`, `dt`), Web Serial / oynatma bağlantısı, üst panel, alt ipucu ve sahne yöneticisi.
- `index.html` – Sayfa iskeleti, bağlantı/oynatma düğmeleri, sistem satırı, sayaçlar ve sahneye göre güncellenen alt ipucu.
- `samples/ornek_kayit.txt` – `docs/protocol.md` örneklerinden üretilmiş ~4 saniyelik örnek seri kayıt.
- `tests/` – `protocol.js`, `aim_map.js`, `input.js`, `menu_logic.js`, `game_logic.js`, `fruit_logic.js`, `scene_manager.js`, `serial.js` ve `effects.js` birim testleri.

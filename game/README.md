# PeakDetect – Ekran Oyunu

Kütüphanesiz, derleme adımı olmayan HTML + Canvas + düz JavaScript (ES modülleri) ekran oyunu.

## Oyunu açma

`game` klasöründe yerel HTTP sunucusu başlatın (ES modülleri ve ileride Web Serial için `localhost` gerekir; `index.html`'ye çift tıklayarak açmayın):

```powershell
cd game
python -m http.server 8000
```

Ardından Chrome veya Edge'de `http://localhost:8000` adresini açın.

### Kontroller (fare/klavye modu)

- **Fare**: Nişan al
- **1**: `WEB` (yeşil)
- **2**: `ICE` (mavi)
- **3**: `FIRE` (kırmızı)
- **Space**: Nişangahı ekran ortasına al
- **Enter**: Oyun bitti ekranında yeniden başlat

## Testleri çalıştırma

Saf mantık modülleri (`protocol.js`, `aim_map.js`, `game_logic.js`) DOM/Canvas kullanmaz ve Node.js test çalıştırıcısı ile depo kökünden test edilir:

```powershell
node --test "game/tests/*.test.js"
```

(Linux/macOS kabuklarında veya klasör glob destekleyen ortamlarda `node --test game/tests/*.test.js`.)

## Dosyalar

- `protocol.js` – UART metin satırlarını (`BOOT`, `EVT`, `AIM`, `CFG`, `CAL`, `ERR`, `STAT`) doğrular ve ayrıştırır.
- `aim_map.js` – `AIM` açılarını (0.1°) "kenar yöntemi" ve yaw sarmasıyla ekran koordinatına çevirir.
- `input.js` – Tek giriş merkezi (`createInputHub`) ve fare/klavye kaynağı (`attachMouseKeyboard`).
- `game_logic.js` – Saf, tohumlu (deterministik) oyun mantığı (düşmanlar, büyüler, ICE kalkanı, bekleme, can/skor/dalga).
- `render.js` – Canvas çizimi (düşmanlar, mermiler, ICE kalkanı, HUD, bekleme çubuğu, oyun bitti ekranı).
- `main.js` – Oyun döngüsü (`requestAnimationFrame`, `dt`) ve olay bağlantısı.
- `index.html` – Sayfa iskeleti ve durum satırı.
- `tests/` – `protocol.js`, `aim_map.js` ve `game_logic.js` birim testleri.

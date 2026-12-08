# PeakDetect – Ekran Oyunu MVP Planı

Tarih: 8 Aralık 2026 · Durum: ekipçe kabul edildi (düşman tasarımı dahil)

## Kesinleşen kararlar

| Konu | Karar |
|---|---|
| Nişan | Büyü, elin gösterdiği yere gider |
| UART | `EVT` satırı aynen kalır; yanına `AIM` satırı eklenir |
| Oyun | Yalnızca ekranda (tarayıcı) |
| Ekran bağlantısı | Web Serial (Chrome/Edge). SignalR hub ve köprü programı yok |
| Pinler | Kod `board_pins.h`'ye göre: SDA 21, SCL 22, buzzer 18, LED 25/26/27, buton 4 |
| Ekip | Üç kişi bütün işleri birlikte yapıyor |

Öneri belgesinde (Bölüm 15) ekran bağlantısı SignalR ile anlatılıyor. Raporda Web Serial'e
geçiş şöyle gerekçelendirilecek: sunucu ve köprü gerekmiyor, gecikme daha düşük, firmware değişmiyor.

## Web Serial kuralları

- Masaüstünde Chrome ya da Edge.
- Sayfa localhost'tan açılır (`python -m http.server`). Dosyaya çift tıklanarak açılmaz,
  çünkü Web Serial güvenli bağlam (HTTPS ya da localhost) ister.
- Port tek sahiplidir: oyun açıkken `idf.py monitor` kapalı olmalı.
- Port açılınca DevKit kendini yeniden başlatabilir: sayfa DTR/RTS sinyallerini kapatır ve
  `BOOT` satırı gelirse oyunu bozmadan devam eder.
- Kablosuz bağlantı sonraki sürüm: ESP32 üzerinde WebSocket; oyunda yalnızca bağlantı katmanı değişir.

## AIM satırı

`AIM,<yaw>,<pitch>` · birim 0.1° · 50 Hz (her 4 tick'te bir) · hattın yaklaşık %7'si.

- Ekrana eşleme, kazanç ve ortalama oyun tarafında yapılır; ayar için karta yeniden yükleme gerekmez.
- Kayma (drift): nişangah ekran kenarında durur, kenarı aşan hareket merkezi kaydırır
  (kablosuz fare yöntemi). Space tuşu = "şu an baktığım yer ekranın ortası".
- Yavaş hareket nişan alır, hızlı hareket büyü yapar: dönüş hızı bir eşiği aşınca ya da
  hareket penceresi açılınca nişan birkaç örnek önceki değerinde donar.
- Pitch yerçekiminden düzeltilebilir; yaw yalnızca jiroskoptan gelir.
- MVP varsayımı: avuç aşağı bakarken nişan alınır. Tam 3B yön (quaternion) sonraki sürüm.
- LOG modunda `AIM` gönderilmez (port yalnızca ikili çerçeve taşır).
- Oyun, bir `EVT` geldiğinde ondan önce gelen son `AIM` değerini kullanır.

## MVP oyun

Oyuncu ekranın alt ortasında; düşmanlar üst ve yan kenarlardan oyuncuya doğru gelir.

| Düşman | Davranış | Zayıf olduğu büyü | Ne olur |
|---|---|---|---|
| Örümcek koşucu | Küçük, hızlı, zikzak çizer | WEB | Nişangaha en yakın koşucu ağla yakalanır |
| Taş golem | Büyük ve yavaş | FIRE | Nişan alınan yere ateş topu gider |
| Okçu büyücü | Uzakta durup mermi atar | ICE | Kalkan açıkken mermiler geri sekip büyücüye çarpar |

- Yanlış büyü hiçbir şey yapmaz.
- Oyuncunun 3 canı var. Düşman ulaşırsa ya da kalkan kapalıyken mermi çarparsa bir can gider.
- Skor ve dalgalar; her dalgada düşmanlar hızlanır ve çoğalır.
- Affedici nişan: büyü, nişangah çevresindeki geniş halkada en yakın hedefe gider.
- Ekranda 500 ms bekleme çubuğu (cihazdaki cooldown ile aynı).
- Fare + klavye modu: fare = nişan, 1/2/3 = WEB/ICE/FIRE. Kartsız geliştirme ve demo yedeği.
- Teknoloji: HTML Canvas + düz JS, kütüphane yok, depoda `game/` klasörü.

## Kritik yol (oyunun kartla oynanması için)

- Sürücüler: `timebase` (200 Hz), `i2c_bus`, `mpu6500`, `uart_link`
- Servis: `calibration` (gyro bias; nişanın kaymaması için şart), `event_reporter` (EVT + AIM)
- Yeni core modülü: `aim_tracker`
- App: `sampling_task`, yalnızca RUN modu

Not için zorunlu ama oyun için şart olmayanlar (kritik yoldan sonra): register seviyesinde
LED, buzzer ve buton, NVS, watchdog, `fault_monitor`.

## İş sırası

| İş | Kart gerekir mi? |
|---|---|
| Kablo kontrolü (yukarıdaki pinler) | Evet |
| Adım 5 bring-up: 5.1 → 5.3 → 5.4 → 5.5 → 5.6 → 5.10 (ilk gerçek veri) | Evet |
| `aim_tracker` + testler; `protocol.md`'ye AIM; `event_check.py` AIM'i tanısın | Hayır |
| `game/`: seri bağlantı + satır ayrıştırıcı, fare/klavye girişi, oyun mantığı, çizim, kayıt oynatma | Hayır |
| `sampling_task` + `event_reporter` + `calibration` | Evet |

## Kilometre taşları

| | Hedef |
|---|---|
| M1 | Oyun fare ve klavyeyle oynanıyor |
| M2 | Kart EVT ve AIM gönderiyor, `event_check.py` doğruluyor |
| M3 | Oyun karttan oynanıyor → `git tag v0.1` |
| M4 | Adım 8 eşik ayarı: doğru büyü ≥ %90 |
| M5 | Not için kalan işler, Adım 9 testleri, demo provası |

## Riskler

- Yaw kayması → açılış kalibrasyonu + kenar yöntemi + Space.
- ICE/FIRE karışması → Adım 8'de gerçek veriyle eşik ayarı; oyunda yanlış büyü yalnızca etkisiz.
- Bağlanınca reset → DTR/RTS + `BOOT` satırı.

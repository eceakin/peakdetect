# PeakDetect – Ekran Oyunu (Neon Arcade)

Kütüphanesiz, derleme adımı olmayan HTML + Canvas + düz JavaScript (ES modülleri) Neon Arcade ekran oyunu. 6 farklı oyun modu tek bir menü altında toplanır; hem fare/klavye hem de Web Serial üzerinden ESP32 kartıyla oynanır.

## Oyunu açma

`game` klasöründe yerel HTTP sunucusu başlatın (ES modülleri ve Web Serial için `localhost` gerekir; `index.html`'ye çift tıklayarak açmayın):

```powershell
cd game
python -m http.server 8000
```

Ardından Chrome veya Edge'de `http://localhost:8000` adresini açın.

> **Önbellek uyarısı:** Kod güncellemelerinden sonra tarayıcının eski ES modüllerini yüklememesi için `Ctrl + Shift + R` ile yenileyin veya Geliştirici Araçları (F12) → **Network** sekmesinde **Disable cache** kutucuğunu işaretleyin.

## Oyun modları

| Tuş | Oyun | Kısa açıklama |
|---|---|---|
| `1` | **Web Shooter** | Neon kırmızı tuğla duvar arenasında dalgalar: örümcek (`1: WEB`), büyücü mermisi yansıtma (`2: ICE`), taş golem (`3: FIRE`). 3 can. |
| `2` | **Meyve Kılıcı** | Alttan fırlayan meyveleri hızlı süpürmeyle (≥ 600 px/s) kes; kombo (≥ 3 meyve) ek puan verir, bomba ve kaçan meyve can götürür. 5 can. |
| `3` | **Işık Yılanı** | İmleci takip eden ışık yılanıyla enerji kürelerini topla, duvar/tuzak/kuyruktan kaç. Girişte 8 özgün ücretsiz kostümlü **Solucan Mağazası** açılır (Kuzey Işıkları, Anadolu Ateşi, Ege Derinliği, Gece Orkidesi, Zümrüt Anka, Gökkuşağı Prizması, Samanyolu, Boğaz Gün Batımı). |
| `4` | **Kule Tırmanışı** | 3 şehir kulesi ve her kuleye özel zıplayan maskot: Galata Kulesi (**Kedi**), İzmir Saat Kulesi (**Simit**), Bursa Tophane (**Tahanlı Pide**). Bir kulenin zirvesine çıkınca sonraki kule açılır. |
| `5` | **Tuğla Fırtınası** | Klasik Breakout/DX-Ball: 5 farklı neon tuğla dizilimi, normal/2-HP zırhlı/altın tuğlalar, seri kombo (`×1`–`×5`) ve 4 power-up kapsülü (`W` geniş raket, `3×` çoklu top, `F` delici ateş topu, `+` can). |
| `6` | **Büyük Lokma** | *Feeding Frenzy* tarzı su altı oyunu: küçük balıkları yiyerek 5 boyda büyü (Palyaço → Melek → Dorado → Köpekbalığı → Orka), saldıran köpekbalıklarından kaç, tıkla/hareketle atılma (*dash*) yap, inci ve yıldız topla. Başlangıçta sakin başlayıp zamanla zorlaşır. |

Her oyunun en yüksek skoru (ve Işık Yılanı seçili kostümü ile Kule Tırmanışı kule ilerlemesi) tarayıcıda `localStorage` üzerinde saklanır.

## Kontroller

- **Menü:** `1–6` tuşları, `← / →` + `Enter`, fare tıklaması veya kart nişangâhıyla kartın üstüne gelip herhangi bir büyü hareketi (`WEB` / `ICE` / `FIRE`).
- **Ortak kontroller:**
  - **`Space`:** Nişangâhı ekran ortasına al (her sahnede)
  - **`Esc`:** Menüye dön (Işık Yılanı'nda önce mağazaya, Kule Tırmanışı'nda önce kule seçimine, tekrar basınca ana menüye)
  - **`D`:** Sağ alttaki geliştirici panelini aç/kapa (durumu `localStorage`'da saklanır)
  - **Oyun bitti ekranı:** `Enter` (Tekrar), `Esc` (Menü), `← / →` + `Enter`, fare tıklaması veya kart hareketi

## Web Serial, nişan modu ve kayıt oynatma

- **Bağlantı rozeti (sağ üst):** `KARTI BAĞLA` düğmesi Chrome/Edge üzerinde 115200 baud Web Serial portu açar (DTR/RTS kapalı, kart reset atmaz). Bağlantı koparsa bildirim (toast) gösterir ve fare/klavye çalışmaya devam eder.
- **Geliştirici paneli (`D`):** Giriş kaynağı (`Fare/klavye` | `Kart` | `Oynatma`), nişan modu rozeti, son olay, son sistem satırı (`BOOT`/`CFG`/`CAL`/`ERR`), geçerli/atlanan/bozuk sayaçları, bağlantı kesme ve **Kayıt aç** (`samples/ornek_kayit.txt`) kontrollerini barındırır.
- **Serbest nişan (`AIMMODE`):** Kart bağlıyken **Web Shooter** ve **Menü** sahnelerinde `AIMMODE,HOLD` (büyü sırasında nişan donar, LED/buzzer açık); **Meyve Kılıcı**, **Işık Yılanı**, **Kule Tırmanışı**, **Tuğla Fırtınası** ve **Büyük Lokma** sahnelerinde `AIMMODE,FREE` (hızlı harekette nişan donmaz, hareket LED/buzzer sessiz) gönderilir. Onay gelmezse 1 sn arayla en fazla 3 kez tekrar denenir.

## Testleri çalıştırma

Tüm saf mantık, çizim yardımcısı, sahne geçişi ve seri ayrıştırıcı modülleri DOM/Canvas olmadan Node.js ile depo kökünden test edilir (**161 test**):

```powershell
node --test "game/tests/*.test.js"
```

## Dosyalar

- `index.html`, `main.js`, `fonts/` – Çerçevesiz 960×600 Neon Arcade arayüzü, oyun döngüsü, bağlantı rozeti, geliştirici paneli (`D`) ve çevrimdışı Audiowide/Rajdhani fontları.
- `protocol.js`, `aim_map.js`, `aim_mode.js`, `input.js`, `serial.js` – UART protokol v4 ayrıştırıcı, nişan eşleyici, `AIMMODE` denetleyici, tek giriş merkezi ve Web Serial / kayıt oynatıcı.
- `scene_manager.js`, `menu_logic.js`, `menu_scene.js` – Sahne yöneticisi, genel seçici ve 2×3 düzenli 6 kartlı ana menü.
- `game_logic.js`, `render.js`, `effects.js`, `shooter_scene.js` – **Web Shooter** (neon kırmızı tuğla duvar, büyüler, düşmanlar).
- `fruit_logic.js`, `fruit_render.js`, `fruit_scene.js` – **Meyve Kılıcı**.
- `serpent_logic.js`, `serpent_render.js`, `serpent_scene.js` – **Işık Yılanı** ve 8 ücretsiz kostümlü **Solucan Mağazası**.
- `tower_logic.js`, `tower_render.js`, `tower_scene.js` – **Kule Tırmanışı** (Galata/Kedi, İzmir/Simit, Bursa/Tahanlı Pide).
- `brick_logic.js`, `brick_render.js`, `brick_scene.js` – **Tuğla Fırtınası**.
- `frenzy_logic.js`, `frenzy_render.js`, `frenzy_scene.js` – **Büyük Lokma** (gerçekçi balıklar/köpekbalıkları ve 3D dönüş).
- `samples/ornek_kayit.txt` – Örnek seri kayıt.
- `tests/` – 21 test dosyasında toplam 161 birim ve entegrasyon testi.

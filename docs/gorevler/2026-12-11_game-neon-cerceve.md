# Görev: Neon Arcade – HTML çerçevesi (debug paneli gizle, bağlantı rozeti, tam pencere)

**Durum:** AÇIK · **Dal:** `game/neon-cerceve` · **Açılış:** 2026-12-11 · **Uygulayıcı:** agy (Gemini)

## 1. İstek

Ece: "Oyunların kendi iç tasarımları güzel ama onun dışındaki ekran tasarımını hiç beğenmedim.
'Son olay: AIM (479, 299) · Son sistem satırı: CAL,FAIL,… · Geçerli/Atlanan/Bozuk' gibi tüm bilgileri
kaldıralım. Daha bir oyun gibi gözüksün." Üç tarz önerildi, ekip **Seçenek A – Neon Arcade**'i seçti.
Tasarımın tek kaynağı: `docs/tasarim/neon-arcade.md` (+ `neon-menu-ornek.png`).

## 2. Kapsam

Neon işi iki göreve bölündü (bir görev, bir dal, bir PR):

- **G7a (bu görev):** yalnızca HTML/CSS çerçevesi: `game/index.html`, `game/main.js`, yeni `game/fonts/` ve
  menüdeki tekrar eden ipucu satırının kaldırılması. Oyun mantığı, protokol, seri bağlantı değişmez.
- **G7b (sonra):** canvas içi neon görünüm: menü kartları, iki oyunun HUD'u, oyun bitti ekranı, tuş simgeli ipucu.

## 3. Plan

A. `index.html` düzeni: üstteki `.panel` ekrandan kalkar. Sayfa zemini `neon-arcade.md` §2'deki radyal geçiş.
   Canvas çerçevesiz, oranı (960:600) korunarak pencereyi doldurur (`width: min(100vw, 160vh)` gibi; iç çözünürlük
   960×600 kalır, fare koordinatı zaten `input.js`'te ölçekleniyor). Kaydırma çubuğu çıkmaz. `fonts/fonts.css` bağlanır.
B. Bağlantı rozeti: canvas'ın sağ üst köşesinde, ekranın üstünde duran tek düğme (`neon-arcade.md` §4.1 tablosu).
   Bağlı değilken tıklanınca mevcut bağlan akışı çalışır. Bağlıyken tıklama bir şey yapmaz (yanlışlıkla kopmasın).
C. Geliştirici paneli (§4.6): eski panelin bütün öğeleri buraya taşınır; **mevcut `id`'ler korunur** ki `main.js`
   az değişsin. `D` tuşu (KeyD) aç/kapa, varsayılan kapalı, durum `localStorage` (`pd.devPanel`) + try/catch.
   `D` başka hiçbir işe bağlı değil (`input.js`: 1/2/3, Space, Enter, Esc, oklar).
D. Uyarı şeridi → bildirim (§4.2). `showWarning(msg)` imzası ve davranışı aynı; yalnızca görünüm ve konum değişir.
   × ile kapatılabilir (kapatınca `showWarning('')` ile aynı).
E. İpucu satırı: canvas'ın altında tek satır, `text-3` renginde. Menü sahnesi ipucunu hem canvas'a hem HTML'e
   yazıyordu; `menu_scene.js`'teki canvas içi `fillText(MENU_HINT, …)` satırı kaldırılır (HTML satırı kalır).
   Tuş simgeli hali G7b'de.
F. Fontlar: `game/fonts/` (Audiowide, Rajdhani woff2 + OFL lisansları + `fonts.css`) Ece tarafından depoya
   eklendi; uygulayıcı yalnızca bağlar. Çerçevede Rajdhani kullanılır.

Testler: `node --test "game/tests/*.test.js"` geçmeli (mantık değişmediği için mevcutlar yeterli;
rozet durum metnini seçen saf bir fonksiyon yazılırsa onun için `game/tests/` altına küçük bir test eklenir).

## 4. Uygulama (uygulayıcı)

### Değişen dosyalar
- `game/index.html`: Üst `.panel` kaldırıldı; `fonts/fonts.css` bağlandı ve çerçevede `Rajdhani` kullanıldı; sayfa zemini `neon-arcade.md` §2 radyal geçişine geçirildi; `.stage` + çerçevesiz 960:600 `canvas` tam pencere ölçeklendi (`overflow: hidden`); sağ üst köşeye 6 durumlu `#conn-badge` eklendi; `#warning-banner` üst orta kapatılabilir (`×`) toast bildirime dönüştürüldü; eski panelin tüm öğeleri mevcut `id`'leriyle sağ alttaki `#dev-panel` içine taşındı; `#game-hint` canvas altında tek satır (`text-3`) yapıldı.
- `game/main.js`: Saf `getConnectionBadgeState` (6 durum) ve `loadDevPanelOpen` / `saveDevPanelOpen` (`'pd.devPanel'`, `try/catch`) yardımcıları dışa aktarıldı; tarayıcı başlatma `initApp()` içine alınarak Node testlerinden güvenle içe aktarılması sağlandı; `#conn-badge` tıklama akışı (yalnızca bağlı değilken bağlan), `#warning-close` (`showWarning('')`), `KeyD` yakalama fazında (`capture: true`) geliştirici paneli aç/kapa ve oyun girişine sızmama eklendi.
- `game/menu_scene.js`: Canvas içine yazılan tekrar eden `fillText(MENU_HINT, ...)` bloğu kaldırıldı (`shared.ui.setHint(MENU_HINT)` korundu).
- `game/tests/connection_badge.test.js`: 6 rozet durumu, öncelik kuralları, `pd.devPanel` saklama/hata yutma ve menü canvas ipucu kaldırma için 4 yeni birim testi eklendi.
- `AGENTS.md`: "Şu anki durum" bölümüne G7a satırı eklendi.

### Tasarım kararları
- **Saf rozet ve saklama yardımcılarının `main.js`'te tutulması:** Kapsam gereği yeni üretim JS dosyası açılmadı; `initApp()` `typeof document !== 'undefined'` korumasıyla sarılarak `getConnectionBadgeState`, `loadDevPanelOpen` ve `saveDevPanelOpen` doğrudan `game/tests/connection_badge.test.js` tarafından test edildi.
- **Rozet durum önceliği:** `replaying` > `!webSerialSupported` > `!connected` > `aimMode.failed` > `aimMode.pending` > `connected`. Böylece Web Serial desteklemeyen tarayıcıda bile kayıt oynatılırken `KAYIT OYNATILIYOR` görünür.
- **Desteksiz rozette `aria-disabled`:** `disabled` özniteliği bazı tarayıcılarda `title` ipucunu bastırdığı için `#conn-badge` tıklanabilirliği `data-clickable` + `aria-disabled` ile yönetildi; bağlıyken/desteksizken tıklama işlem yapmaz.
- **Bildirim metni takibi:** `#warning-banner` içine `×` düğmesi eklendiği için `warningEl.textContent` yerine ayrı `#warning-text` ve `currentWarningMessage` kullanıldı; `AIMMODE_FAIL_WARNING` otomatik temizleme davranışı korundu.
- **`KeyD` yakalama fazı:** `window.addEventListener('keydown', ..., true)` ile `Ctrl/Meta/Alt` kombinasyonları ve metin girişleri hariç tutulup `preventDefault()` + `stopPropagation()` çağrıldı; böylece `D` tuşu hiçbir zaman oyun girişine gitmez.

### Doğrulama
| Kontrol | Komut | Sonuç |
|---|---|---|
| Oyun birim testleri | `node --test "game/tests/*.test.js"` | 107 / 107 geçti (4 yeni test dahil) |

### Tarayıcıda denenecekler
1. `game/` klasöründe `python -m http.server 8000` ile aç; pencereyi daralt/genişlet: kaydırma çubuğu çıkmadığını, canvas'ın 960:600 oranını koruyarak pencereyi doldurduğunu ve fare tıklamalarının/nişangâhın tam eşleştiğini doğrula.
2. Sağ üst rozetin açılışta `KARTI BAĞLA` (gri nokta) göründüğünü, tıklanınca Web Serial port seçicisinin açıldığını; bağlıyken `KART BAĞLANIYOR…` → `KART BAĞLI` (parlayan yeşil nokta) geçtiğini ve bağlıyken tıklamanın bağlantıyı kesmediğini doğrula.
3. `D` tuşuyla geliştirici panelinin sağ altta açılıp kapandığını, sayfa yenilenince son durumun korunduğunu, `D` tuşunun menüde ya da oyunda herhangi bir oyun olayı tetiklemediğini doğrula.
4. Geliştirici panelinden "Kayıt aç" ile `game/samples/ornek_kayit.txt` oynat: rozetin `KAYIT OYNATILIYOR` (camgöbeği) olduğunu, durdurunca/bitince `KARTI BAĞLA`'ya döndüğünü ve sayaçların/son olayın güncellendiğini doğrula.
5. Uyarı bildirimi (ör. boş kayıt dosyası seçerek veya Firefox'ta açarak) üst ortada açıldığında sağdaki `×` düğmesiyle kapandığını doğrula.
6. Menü ekranında alt ipucunun yalnızca canvas altında tek satır (`text-3`) olarak göründüğünü, canvas içinde tekrar etmediğini ve Rajdhani fontunun yüklendiğini doğrula.

## 5. İnceleme

**İnceleyici:** agy (Gemini) · **Sonuç:** ONAYLANDI (KRİTİK: 0, ÖNEMLİ: 0, KÜÇÜK: 3)

### Kontrol listesi
1. **Eski panel ID'leri ve `getElementById`:** Eski paneldeki tüm ID'ler (`btn-connect`, `btn-replay`, `btn-replay-stop`, `file-replay`, `status-source`, `status-aimmode`, `status-event`, `status-system`, `cnt-valid`, `cnt-skipped`, `cnt-corrupt`, `warning-banner`, `game-canvas`, `game-hint`) ve yeni eklenen 5 ID (`warning-text`, `warning-close`, `conn-badge`, `conn-badge-text`, `dev-panel`) `game/index.html` içinde eksiksiz; `game/main.js`'teki 19 `getElementById` çağrısının hiçbiri `null` dönmüyor.
2. **Bağlantı rozeti (6 durum + tıklama):** `getConnectionBadgeState` ve `index.html` CSS kuralları `neon-arcade.md` §4.1 tablosundaki 6 durumun tamamını doğru metin, nokta rengi ve tıklanabilirlikle karşılıyor. Bağlıyken (`connected`, `connecting`, `aim-failed`) `clickable: false`; tıklama bağlantıyı kesmiyor (kesme `#dev-panel` içindeki `#btn-connect`'te).
3. **`D` tuşu ve `localStorage`:** `KeyD` dinleyicisi yakalama fazında (`capture: true`) `preventDefault()` + `stopPropagation()` çağırıyor (`Ctrl/Meta/Alt` ve `INPUT`/`TEXTAREA` hariç); `input.js` zaten `KeyD` eşlemiyor, bu yüzden oyuna olay gitmiyor. `getDefaultStorage`, `loadDevPanelOpen` ve `saveDevPanelOpen` tüm erişimleri `try/catch` ile yutuyor.
4. **`showWarning` davranışı:** `currentWarningMessage` + `#warning-text` ile eski davranış korunmuş; `AIMMODE_FAIL_WARNING` (gösterim ve bağlantı kesilince/onaylanınca temizleme), açılışta `WEB_SERIAL_UNSUPPORTED_MSG` gösterimi ve `×` ile `showWarning('')` temizleme doğru çalışıyor.
5. **Canvas oranı ve fare koordinatı:** `.stage` `width: min(calc(100vw - 16px), calc((100vh - 44px) * 1.6))` + `aspect-ratio: 960 / 600` (16 px padding + 6 px gap + 22 px hint = 44 px), `canvas` iç çözünürlüğü `960×600`, kenarlıksız (`border: none`), `overflow: hidden`. `input.js` `getBoundingClientRect()` üzerinden `scaleX`/`scaleY` ile ölçeklediği için fare koordinatları doğru.
6. **Kapsam koruması:** `git diff main --stat` yalnızca `AGENTS.md`, `game/index.html`, `game/main.js` ve `game/menu_scene.js` (yalnızca tekrar eden `fillText(MENU_HINT)` kaldırımı) değişikliklerini gösteriyor; oyun mantığı, protokol ve seri dosyalarına dokunulmamış.
7. **`neon-arcade.md` renk ve font uyumu:** §2'deki 15 renk değişkeni ve radyal zemin geçişi birebir tanımlı; `game/fonts/fonts.css` bağlanmış ve çerçevede `Rajdhani` kullanılıyor; §4.1, §4.2, §4.6 stilleri uyumlu.

### Bulgular
- **KRİTİK:** Yok.
- **ÖNEMLİ:** Yok.
- **KÜÇÜK:**
  1. `game/index.html` `.warning-banner` (`font-weight: 600`): `neon-arcade.md` §4.2 ile birebir uyumlu, ancak `game/fonts/fonts.css` yalnızca Rajdhani `500` ve `700` ağırlıklarını yüklüyor; tarayıcı `700`'e yuvarlar, sorun oluşturmaz.
  2. `game/index.html` `.conn-badge[data-state="unsupported"]`: Hem rozet (`opacity: 0.6`) hem içindeki `.conn-dot` (`opacity: 0.6`) saydamlık aldığı için noktanın bileşik opaklığı `0.36` oluyor ("gri, soluk" görünümüne uyuyor).
  3. `game/main.js` `KeyD` hedef filtresi yalnızca `INPUT`/`TEXTAREA` kontrol ediyor; sayfada `SELECT`/`contentEditable` öğe bulunmadığından şu an için yeterli.

### Test doğrulaması
- `node --test "game/tests/*.test.js"` → **107 / 107 geçti** (hata/düzeltme gerekmedi).

## 7. Karar ve düzeltmeler

## 8. Ekip onayı bekleyen kararlar
- Bağlıyken rozete tıklamak bağlantıyı kesmiyor; kesme düğmesi geliştirici panelinde. (Claude önerisi)
- İki oyun aynı tema, oyun başına vurgu rengi: Web Shooter yeşil, Peak Slice turuncu. (Claude önerisi)

## 9. Sonuç

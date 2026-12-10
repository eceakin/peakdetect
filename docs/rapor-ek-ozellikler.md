# PeakDetect – Rapor İçin Ek Özellikler Notu

Tarih: 11 Aralık 2026

Bu belge, dönem başında teslim edilen öneri belgesinde (`docs/proposal.md`) yer almayıp geliştirme sürecinde eklenen özelliklerin dönem raporuna ("Ek Özellikler / Öneriden Sapmalar") aktarılması için kısa notları ve alınacak ekran görüntülerini toplar.

*(Not: Öneri belgesindeki SignalR ekran bağlantısı yerine Web Serial'e geçişin gerekçesi zaten `docs/oyun-mvp-plani.md` içinde yer almaktadır.)*

---

## 1. İkinci oyun (Peak Slice) ve oyun seçim menüsü

- **Öneri belgesinde ne vardı?** Tek bir ekran oyunu (büyü atma senaryosu — Web Shooter).
- **Ne eklendi?**
  - `scene_manager.js` tabanlı çoklu sahne mimarisi (`menu_scene.js`, `shooter_scene.js`, `fruit_scene.js`).
  - Sayfa açılışında **oyun seçim menüsü**: Web Shooter ve **Peak Slice** (meyve kesme). Seçim klavye, fare veya bileklikle (nişangâh + herhangi bir büyü hareketi) yapılabilir; seri port bağlantısı sahne değişiminde kopmaz.
  - **Peak Slice**: 5 can, parabolik meyve atışı, 600 px/s bıçak hızı eşiği ve çizgi–daire kesişimi, bomba (−1 can), kaçan meyve (−1 can), 3+ meyve kombosu, 20 sn'de bir zorluk artışı, `localStorage` en yüksek skor kaydı.
- **Kısa gerekçe:** Web Shooter bilekliğin ayrık büyü sınıflandırmasını (`EVT`) öne çıkarırken, Peak Slice 50 Hz `AIM` akışıyla sürekli 2B nişan takibini ve akıcı hareket tepkisini görsel olarak doğrudan kanıtlar. Mevcut Web Shooter davranışı hiç bozulmadan kendi sahnesinde korunmuştur.

## 2. Çift yönlü UART haberleşmesi (`AIMMODE`, Protokol Sürüm 4)

- **Öneri belgesinde ne vardı?** Yalnızca kart → PC yönünde tek yönlü UART akışı (`BOOT`, `EVT`, `CFG`, `CAL`, `ERR`, `STAT` ve ikili log çerçevesi).
- **Ne eklendi?**
  - PC → kart yönünde `AIMMODE,FREE\n` ve `AIMMODE,HOLD\n` komutları; kart → PC yönünde aynı satırla onay (`docs/protocol.md` Sürüm 4).
  - Firmware tarafında `core/cmd_parser`, `aim_set_free` ve `app.c` UART RX satır okuma; `FREE` modunda nişan dondurma kapalıdır ve yanlış büyü LED/buzzer tepkisi susturulur. Açılışta varsayılan mod `HOLD`'dur (NVS'e kaydedilmez).
  - Oyun tarafında `aim_mode.js` denetleyicisi: Peak Slice'a girerken `FREE`, çıkarken `HOLD` gönderir; bağlantı kurulduğunda veya kart resetlendiğinde (`BOOT`) aktif sahnenin modunu otomatik yeniden gönderir (1 sn arayla en fazla 3 tekrar deneme) ve üst panelde rozetle gösterir.
- **Kısa gerekçe:** Web Shooter'da büyü hareketi sırasında nişanın kaymaması için `aim_tracker` hızlı dönüşlerde (`PD_AIM_FREEZE_W` = 150 °/s) nişanı dondurur. Peak Slice'taki hızlı bilek süpürmelerinde aynı dondurma kesmeyi engellediği ve kartta istenmeyen büyü LED/buzzer tepkisi ürettiği için, oyunun aktif sahneye göre kartın nişan modunu canlı değiştirebilmesi gerekti.
- **Kart doğrulama özeti:** `FREE` modunda en uzun donuk `AIM` serisi **0.14 s** (onay 1/1), `HOLD → FREE → HOLD` geçişinde onay **2/2**, oyunda **EN reset** sonrası otomatik `FREE`'ye dönüş doğrulandı. Mevcut kazanç (`12 px/°`) ve kesme eşiği (`600 px/s`) kartla uygun bulunduğu için ek ayar (G5) gerekmedi.

---

## 3. Bilinen küçük eksikler (test aracı notu)

Kodda düzeltme yapılmadı; rapor/test yorumunda dikkate alınmalıdır:

1. `tools/event_check.py` içindeki **"aim sabit seri"** ölçümü, kart tamamen hareketsiz dururken de ardışık aynı `AIM` değerleri geldiği için uzar (gerçek donma ile hareketsizliği ayırt etmez; ölçüm yalnızca kart hareket ettirilirken anlamlıdır).
2. Seri port açılırken USB-UART tamponunda birikmiş eski satırlar, ilk saniyedeki **hız ölçümünü (Hz)** olduğundan yüksek gösterebilir.

---

## 4. Rapor için ekran görüntüsü alınacak yerler

1. **Oyun seçim menüsü:** Web Shooter ve Peak Slice kartları, Peak Slice en yüksek skoru, kart bağlı ve üst panelde `Nişan: Normal` rozeti.
2. **Web Shooter oynanış:** Ekranda düşmanlar, aktif büyü efekti, üst panelde `Kart` kaynağı ve `Nişan: Normal` rozeti.
3. **Peak Slice oynanış:** Havada meyveler ve bomba, beyaz bıçak izi, kesilmiş meyve yarımları / kombo göstergesi, üst panelde `Nişan: Serbest` rozeti.
4. **Peak Slice oyun bitti ekranı:** Toplam skor, en yüksek skor ve "Tekrar" / "Menü" düğmeleri.
5. **Protokol doğrulama (terminal):** `python tools/event_check.py --send ...` çıktısı (`HOLD → FREE → HOLD` onay 2/2 ve `FREE` modunda sabit `AIM` serisi 0.14 s).
6. **EN reset sonrası otomatik senkronizasyon:** Kart resetlendikten hemen sonra üst panelde `BOOT,...` sistem satırı ve rozetin otomatik `Nişan: Serbest` durumuna dönmesi.

# PeakDetect – Yazılım Yol Haritası (Adım Adım)

Nov 18, 2026 · @ece

Bu belge yazılımın tamamını tek bir kişinin yapacağı sırayla anlatır.
Adımların 0–4 arası kart olmadan yapılabilir. Modüllerin ayrıntıları
"PeakDetect – Yazılım Mimarisi Planı" belgesindedir; bu belge "neyi,
hangi sırayla, bittiğini nasıl anlarız" sorularına cevap verir.

## Genel bakış

<img src="img/media/image1.png" style="width:6in;height:3.15178in"
alt="yol haritası · 12 adım" />

yol haritası · 12 adım

Kart elinize geçene kadar Adım 0–4'ü bitirmek, kart geldiğinde doğrudan
donanıma odaklanmanızı sağlar. Adım 10 not için zorunlu değildir.

## Çalışma kuralları

Her adım "yaz → derle → test et → kaydet" döngüsüyle ilerler. Bir adımın
"bitti" kriteri sağlanmadan sıradakine geçilmez. Sonradan çıkan
hataların çoğu, bitmeden geçilen bir adımdan gelir.

- **Küçük adımlarla commit atın.** Bir modül ya da bir test geçtiğinde
  commit edin. Mesaj ne yapıldığını söylesin: core: gravity_filter + 6
  test.

- **Her modül için ayrı dal (branch) açın.** main dalı her zaman
  derlenen ve testleri geçen halde kalsın.

- **Önce test, sonra kart.** Donanımdan bağımsız her şey önce PC'de test
  edilir. Kartı sadece kart gerektiren işler için kullanın.

- **Sayılar tek yerde dursun.** Bir eşik, süre ya da pin numarası kodun
  içinde yazılmaz; app_config.h ya da board_pins.h dosyasına konur.

- **Her kartlı adımın kanıtını saklayın.** Seri port çıktısı, fotoğraf
  ya da mantık analizörü ekran görüntüsü docs/test_records/ klasörüne
  tarihle kaydedilir. Rapor yazılırken bunlar hazır olur.

- **Takılınca 30 dakika kuralı.** Bir sorunla yarım saatten fazla
  uğraşırsanız durun: sorunu, denediklerinizi ve hata çıktısını yazıp
  birine (ekip ya da Claude) sorun.

Hangi komutun nerede çalıştığı:

| Komut türü | Nerede |
|----|----|
| idf.py ... (derleme, yükleme, monitör) | VS Code → "ESP-IDF: Open ESP-IDF Terminal" |
| gcc, cmake, git, python, winget | Normal PowerShell (ya da VS Code'un normal terminali) |

## Adım 0: Ortamın doğrulanması

Kurulum bitti; bu adımda her aracın gerçekten çalıştığı tek tek kontrol
edilir. 15 dakikalık bir iştir ve sonraki adımlarda "araç mı bozuk, kod
mu?" sorusunu ortadan kaldırır.

- [x] ESP-IDF terminalinde idf.py --version → **ESP-IDF v5.5.6**
  yazıyor.

- [ ] VS Code'da "ESP-IDF: Show Examples" → get-started/hello_world
  örneği açıldı, hedef **esp32** seçildi, Build ile "Project build
  complete" görüldü.

- [x] PowerShell'de gcc --version ve cmake --version sürüm numarası
  veriyor.

- [x] python --version (ya da py --version) 3.10 veya üstü.

- [x] python -m pip show pyserial numpy pandas matplotlib dört paketi de
  gösteriyor.

- [x] git --version çalışıyor ve kimlik ayarlı: git config --global
  user.name "Ad Soyad" ile git config --global user.email "eposta".

- [ ] (Kart gelince) Kart takılıyken Aygıt Yöneticisi → "Bağlantı
  noktaları (COM ve LPT)" altında bir COM portu görünüyor.

**Bitti kriteri:** İlk altı madde işaretli. Kartla ilgili madde kart
gelince işaretlenir.

## Adım 1: Git deposu ve proje iskeleti

Bu adımın sonunda içi boş ama eksiksiz bir proje olur: firmware
derlenir, PC testi çalışır, her şey GitHub'da durur. Sonraki bütün
adımlar bu iskeletin içine dosya eklemekten ibarettir.

**1.1 Depo**

1.  GitHub'da peakdetect adlı **private** bir depo açın ve
    bilgisayarınıza klonlayın: git clone \<depo-adresi\>.

2.  Kök klasöre bir .gitignore ekleyin. İçinde şunlar olsun: build/,
    build_host/, sdkconfig.old, \_\_pycache\_\_/, \*.pyc, data/raw/. Ham
    .bin kayıtları büyük olduğu için depoya girmez; CSV'ye çevrilmiş
    halleri data/ altında saklanır.

3.  Plandaki klasörleri oluşturun: firmware/, bringup/, host_tests/,
    tools/, data/, docs/test_records/.

**1.2 ESP-IDF projesi** (ESP-IDF terminalinde, depo klasöründeyken)

1.  idf.py create-project firmware → cd firmware → idf.py set-target
    esp32.

2.  Bileşen (component) klasörlerini oluşturun: idf.py create-component
    -C components core, ardından aynı komutla drivers, services ve app.
    net bileşeni Adım 10'a kadar beklenebilir.

3.  Her bileşenin CMakeLists.txt dosyasında bağımlılıkları yazın:
    services → core ve drivers; app → üçü birden. core hiçbir ESP-IDF
    bileşenine bağlı olmamalı. Bu kural ihlal edilirse PC testleri
    derlenmez; ihlal hemen fark edilir.

4.  main/main.c içinde app_main() sadece "PeakDetect boot" yazsın.

**1.3 menuconfig ayarları** (idf.py menuconfig)

| Ayar | Değer | Neden |
|----|----|----|
| Serial flasher config → Flash size | 4 MB | Kartın flash boyutu |
| Log output → Default log verbosity | Info (geliştirme sırasında) | Demo derlemesinde sonradan kısılır (Bölüm 3 protokolü) |
| ESP System Settings → Task Watchdog | Açık kalsın | Süreyi kod içinden 500 ms yapacağız |

Ayrıca main/Kconfig.projbuild dosyası açıp iki seçenek tanımlayın:
PD_LOG_MODE_ENABLE (log modu derlemeye girsin mi) ve PD_WIFI_ENABLE
(varsayılan kapalı).

**1.4 PC test iskeleti** (host_tests/)

1.  host_tests/CMakeLists.txt: firmware/components/core/ altındaki .c
    dosyalarını derler. Test kütüphanesi Unity'yi CMake'in FetchContent
    özelliğiyle GitHub'dan (ThrowTheSwitch/Unity) indirir.

2.  Tek bir sahte test yazın (1 + 1 == 2).

3.  PowerShell'de derleyip çalıştırın:

    - cmake -S host_tests -B build_host -G "MinGW Makefiles"

    - cmake --build build_host

    - ctest --test-dir build_host --output-on-failure

**1.5 Kalan dosyalar**

- tools/requirements.txt: pyserial, numpy, pandas, matplotlib.

- README.md: kurulum adımları ve yukarıdaki derleme komutları. Ekipten
  biri depoyu klonladığında sadece README'yi izleyerek derleyebilmeli.

**Bitti kriteri:** idf.py build hatasız bitiyor, ctest "100% tests
passed" diyor, her şey GitHub'a push edildi ve başka bir bilgisayarda
README izlenerek derlenebiliyor.

## Adım 2: Ortak sözleşmeler

Kod yazılmadan önce modüllerin birbirine ne aktaracağı dört dosyada
sabitlenir. Bu dosyalar ekipçe bir kez okunup onaylanır. Sonradan
değişmeleri gerekirse herkese haber verilir, çünkü her modül bunlara
dayanır.

| Dosya | İçerik | Kaynağı |
|----|----|----|
| core/include/pd_types.h | imu_raw_t, imu_sample_t, motion_t, window_peaks_t, gesture_t, gesture_result_t, reject_reason_t, thresholds_t, sensitivity_t, calib_t, settings_t, button_event_t, pattern_id_t, sys_mode_t, fault_t | Mimari plan, Bölüm 3 |
| core/include/app_config.h | Tüm süreler (tik cinsinden de), eşiklerin başlangıç değerleri, hassasiyet çarpanları, I²C zaman aşımı, UART hızı, firmware sürümü | Mimari plan, Bölüm 5 ve 8 |
| drivers/include/board_pins.h | GPIO numaraları (21, 22, 25, 26, 27, 18, 4, 2, debug pini 23), I²C adresi 0x68, LEDC kanalı | Proje önerisi, Bölüm 6 |
| docs/protocol.md | UART metin satırları ve 16 byte'lık log çerçevesi, byte byte | Mimari plan, Bölüm 3 |

app_config.h dosyasının core içinde durması bilinçli bir seçimdir:
sayıları PC testleri de kullanır. Pin numaraları ise sadece donanımı
ilgilendirdiği için drivers içinde kalır.

Tiplerde her alanın yanına birimini yorum olarak yazın, örneğin int32_t
a\[3\]; /\* mg \*/. Hataların büyük kısmı birim karışıklığından çıkar
(mg ile LSB, 0.1 °/s ile °/s).

**Bitti kriteri:** Dört dosya depoda. idf.py build ve PC testleri hâlâ
geçiyor. Ekipten en az bir kişi dosyaları okuyup onayladı.

## Adım 3: Çekirdek modüller ve PC testleri

Projenin asıl zekası bu adımda, kart olmadan yazılır. Sıra kolaydan zora
ve bağımlılığa göre dizildi; her modül testleri geçmeden sıradakine
geçilmez. Her modül için iş aynıdır: .h dosyasını yaz → testi yaz → .c
dosyasını testler geçene kadar yaz.

| Sıra | Modül | Ne yapılır | Yazılacak testler |
|----|----|----|----|
| 3.1 | crc16 | CRC-16/CCITT-FALSE hesabı (polinom 0x1021, başlangıç 0xFFFF) | "123456789" girdisi için bilinen sonuç (0x29B1); boş girdi |
| 3.2 | frame_codec | 16 byte'lık log çerçevesini paketleme/çözme; metin satırlarını sabit tampona yazma | Paketle → çöz sonucunda aynı değerler; tek bit bozulunca checksum hatası; negatif sayıların doğru byte'ları; her satır türü için birebir beklenen metin |
| 3.3 | imu_convert | Bias çıkarma, ölçek düzeltme, mg ve 0.1 °/s'ye çevirme, doyma bayrağı | 4096 LSB → 1000 mg; 655 LSB → 100; bias'ın çıkarılması; ±32767'de doyma bayrağı |
| 3.4 | sensitivity | Temel eşik tablosu ve Low/High ölçeklemesi | Medium = tablo; Low = ×1.3; High = ×0.75; oranların ölçeklenmemesi |
| 3.5 | gravity_filter | Yerçekimi tahmini (içeride 64 kat büyütülmüş), doğrusal ivme, dondurma | Sabit girişte a_lin ≈ 0; adım girişinde yaklaşık 60 örnekte (0.3 s) %63'e yaklaşma; donukken tahminin hiç değişmemesi; jiroskop 150 °/s'yi aşınca otomatik donma |
| 3.6 | gesture_classifier | Tepe değerlerden karar; margin ve ret sebebi | Her kural için eşiğin tam altı/üstü; iki kural birden geçince AMBIGUOUS ya da yüksek margin; doymuş pencere → SATURATED. Toplam 30–40 vaka, tablo halinde |
| 3.7 | gesture_detector | IDLE → ARMED → WINDOW → COOLDOWN durum makinesi, tepe toplama, dondurma isteği, histerezis | 3.8'deki yapay sinyallerle: her hareket doğru sınıfta; gürültüde tetik yok; 500 ms içinde ikinci tetik yok; kuyruk kısmı yeniden tetiklemiyor |

**3.8 Yapay sinyal üreteci** (host_tests/signals.c): 3.7'den önce
yazılır. Hareketsiz el (1 g + küçük gürültü), bilek silkme (Y ekseninde
60 ms'lik dönüş darbesi), kaldırma (Z ekseninde ivme darbesi), itme (X
ekseninde ivme darbesi) ve normal kol hareketi (yavaş, düşük genlikli
dalgalanma) üretir. Çıktısı imu_raw_t dizisidir, yani gerçek sensör
verisiyle aynı biçimdedir.

**3.9 Kayıt oynatıcı** (host_tests/replay.c): CSV okuyan, 3.3 → 3.5 →
3.7 zincirini çalıştıran ve her algılanan hareketi zaman,tür,margin
olarak yazan küçük bir program. Şimdilik 3.8'in ürettiği sinyalleri
CSV'ye yazıp onunla denenir. Asıl kullanımı Adım 8'de, gerçek
kayıtlarla.

**Sık yapılan hatalar:**

- Tamsayı bölmesinde önce çarpıp sonra bölün: raw \* 125 / 512. Tersi
  hassasiyeti öldürür. Çarpımın taşmaması için de int32_t kullanın.

- Negatif sayıyı \>\> ile kaydırmak C standardında derleyiciye bağlıdır.
  Bunu bir testle sabitleyin (gcc ve ESP32 derleyicisi aynı davranır,
  ama test ileride sürprizi önler).

- Modül durumunu global değişkenlerde değil, modülün .c dosyasındaki
  static değişkenlerde tutun ve her modüle bir xxx_reset() yazın.
  Testlerin birbirini etkilememesi buna bağlı.

**Bitti kriteri:** Yedi modülün de testleri PC'de geçiyor. idf.py build
aynı dosyalarla ESP32 için de hatasız derleniyor. Replay programı yapay
bir CSV'de doğru hareketleri buluyor.

## Adım 4: PC araçları (Python)

Kayıt ve analiz araçları da kart gelmeden yazılabilir. Test verisi
olarak Adım 3'teki C kodunun ürettiği çerçeveler kullanılır. Böylece C
ve Python tarafının aynı formatı konuştuğu kartı takmadan kanıtlanır.

| Sıra | Araç | Ne yapılır | Nasıl test edilir |
|----|----|----|----|
| 4.1 | pdproto.py | Çerçeve çözme (senkron byte'ı arama, checksum, sıra numarası atlamaları) ve metin satırı ayırma. Diğer araçların hepsi bunu kullanır. | Adım 3.2'deki C testinin bir .bin dosyasına yazdığı çerçeveleri doğru çözmeli. Bilerek bozulan bir byte checksum hatası vermeli. |
| 4.2 | decode.py | .bin → CSV. Sonunda bir rapor yazar: toplam çerçeve, checksum hatası, kayıp çerçeve. | 3.8'in yapay sinyalinden üretilen bir .bin dosyası. Ortadan birkaç çerçeve silinince kayıp sayısı doğru çıkmalı. |
| 4.3 | event_check.py | Seri porttaki metin satırlarını dinler, formatı doğrular, hareket türlerine göre sayar. | Önce bir metin dosyasından okuyacak şekilde yazın, içine bir de bozuk satır koyun. Seri port desteği Adım 6'da eklenir. |
| 4.4 | record.py | Seri porttan gelen ham byte'ları .bin dosyasına yazar, saniyedeki çerçeve sayısını gösterir. | İskeleti şimdi yazılır, asıl denemesi Adım 6'da kartla yapılır. |

analyze.py (eşik önerisi) gerçek veri olmadan anlamsız olduğu için Adım
8'e bırakılır.

**Bitti kriteri:** C'nin ürettiği .bin dosyası decode.py ile hatasız
CSV'ye dönüşüyor ve bu CSV replay programına verildiğinde aynı
hareketler bulunuyor. Bu üçlü zincir çalışıyorsa kartın verisini almaya
hazırsınız.

## Adım 5: Kart bring-up ve sürücüler

Kartı ilk kez kullanacağınız adım bu. Her sürücü bringup/ altında tek
başına çalışan küçük bir programla denenir. Bir sorun çıkarsa sadece o
parçaya bakılır. Sıralama, her adımın bir öncekinin çalıştığını
varsayabileceği şekilde dizildi.

**5.0 Kablolama kontrolü (kart USB'ye takılı değilken)**

- Sensör: VCC → 3V3, GND → GND, SDA → GPIO21, SCL → GPIO22, AD0 → GND.

- LED'ler: GPIO25/26/27 → direnç → LED'in uzun bacağı; kısa bacak → GND.

- Buton: GPIO4 ile GND arasına. Pull-up içeride açılacağı için dış
  direnç gerekmez.

- Buzzer: GPIO18 → 100 Ω → buzzer → GND.

- Multimetreyle 3V3 ile GND arasında kısa devre olmadığını kontrol edin.
  Devreyi fotoğraflayıp docs/test_records/ klasörüne koyun.

Karta yükleme ve monitör komutu her bring-up için aynıdır: idf.py -p
COM5 flash monitor (COM numarası Aygıt Yöneticisi'nde görünen).
Monitörden çıkmak için **Ctrl + \]**. Yükleme "Connecting..." aşamasında
takılırsa kartın **BOOT** tuşuna basılı tutun.

Not: Bu depoda komutlar tools\idf.ps1 üzerinden çalışır (bring-up projesi
-C bringup\\\<ad\> ile seçilir); bkz. bringup/README.md.

| Sıra | Bring-up | Ne yapılır | Bitti kriteri |
|----|----|----|----|
| 5.1 | blink_idf | GPIO2'deki LED'i ESP-IDF'in hazır GPIO sürücüsüyle yakıp söndürün. Bu adım sadece yükleme zincirini ve kablolamayı kanıtlar. | Kartın LED'i 1 s aralıkla yanıp sönüyor; monitörde yazı görülüyor. |
| 5.2 | led_reg | led sürücüsünü register seviyesinde yazın. Program açılışta ilgili register'ları okuyup yazdırsın ve dört LED'i sırayla yaksın. | Dört LED sırayla yanıyor; yazdırılan ENABLE register'ında 2, 25, 26, 27. bitler 1. |
| 5.3 | uart_boot | uart_link ve sysinfo sürücüleri. BOOT satırını frame_codec ile biçimlendirip gönderin. | Kartın EN tuşuna basınca yeni bir BOOT,... satırı geliyor ve reset sebebi doğru yazıyor. |
| 5.4 | i2c_scan | i2c_bus sürücüsü; 0x08–0x77 aralığındaki tüm adresleri yoklayın. | Sadece **0x68** cevap veriyor. Hiçbir adres cevap vermiyorsa kablolamaya ve pull-up'lara bakın. |
| 5.5 | imu_raw | mpu6500 sürücüsü: WHO_AM_I'yi okuyun, sensörü ayarlayın, 10 Hz'de ham değerleri yazdırın. | WHO_AM_I değeri kayıtlı (0x70 ya da 0x68; sensör sorusunun cevabı budur). Kart düz dururken az ≈ 4096, ters çevrilince ≈ −4096; elle çevirince jiroskop değerleri değişiyor. |
| 5.6 | tick_reg | timebase sürücüsü register seviyesinde: 200 Hz kesme, görevi uyandırma, debug pinini (GPIO23) her kesmede değiştirme. Kesme içinde ALARM_EN bitini yeniden set etmeyi unutmayın. | 10 saniyede tam 2000 bildirim sayılıyor. Mantık analizörü varsa GPIO23'te 100 Hz kare dalga görülüyor (her kesmede değiştiği için 200 Hz'in yarısı). |
| 5.7 | button_reg | button sürücüsü register seviyesinde: pull-up, her iki kenarda kesme, ISR sadece sayıcı artırır. | Her basışta sayıcının 1'den fazla arttığı görülür. Bu, debounce'un neden gerektiğinin kanıtıdır; rapora koyun. |
| 5.8 | tones | buzzer sürücüsü: 500 Hz, 1 kHz, 1.2 kHz, 1.5 kHz, 2 kHz ve 2.4 kHz'i birer saniye çalın. | Her ton duyuluyor; GPIO18'de ölçülen frekans hedefin ±%5 içinde. |
| 5.9 | wdt_test | wdt sürücüsü: bir süre beslendikten sonra bilerek sonsuz döngüye girin. | 500 ms civarında reset oluyor; yeni BOOT satırı watchdog'u sebep olarak gösteriyor. |
| 5.10 | stream | 5.5 + 5.6 + frame_codec: her 5 ms'de bir sensörü okuyup ham çerçeveyi UART'tan gönderin. PC'de record.py ile 2 dakika kaydedin. | decode.py raporu: yaklaşık 24 000 çerçeve, 0 checksum hatası, kayıp \< %0.1. **İlk gerçek veriniz bu.** |

**Register seviyesinde takılırsanız:** Aynı sürücüyü geçici olarak
ESP-IDF fonksiyonlarıyla yazıp çalıştığını görün. Sonra iki sürümün
register değerlerini yazdırıp karşılaştırın. Fark eden bit, hatanın
yeridir.

**Bitti kriteri:** On bring-up programının hepsi kendi kriterini
sağlıyor ve her birinin kanıtı docs/test_records/ altında.

## Adım 6: Servisler

Servisler sürücüleri ve çekirdeği kullanıcının gördüğü davranışlara
çevirir. Her servisi iki parça halinde yazın: girdi alıp karar veren saf
bir fonksiyon (örneğin "buton seviyesi + zaman → olay") ve bu fonksiyonu
sürücüye bağlayan ince bir katman. Saf kısım PC'de test edilir, ince
kısım kartta denenir.

| Sıra | Servis | PC'de test | Kartta deneme |
|----|----|----|----|
| 6.1 | button_handler | Zıplayan bir sinyalden tek SHORT çıkması; 1 s basılı tutunca tek LONG; açılışta basılıysa HELD_AT_BOOT | 50 kısa basışta 50 SHORT, 10 uzun basışta 10 LONG |
| 6.2 | feedback_player | Sahte zamanla adımların doğru sırada ve sürede ilerlemesi; yeni desenin eskisini kesmesi; öncelik sırası | Tüm desenler sırayla çalınır; kulağa ve göze doğru gelir |
| 6.3 | settings_store | Doğrulama: bozuk CRC, yanlış sürüm ve aralık dışı değerler varsayılana döner | Hassasiyeti değiştirip 10 kez güç kesme; bilerek bozuk kayıt yazıp açma |
| 6.4 | calibration | Yapay hareketsiz sinyalde doğru bias; hareketli sinyalde FAIL | Kart masadayken 5 kez kalibrasyon; bias değerleri ±0.5 °/s içinde tutarlı |
| 6.5 | event_reporter | Her olay türü için doğru satır; log modunda susma | event_check.py artık seri porttan okuyacak şekilde tamamlanır ve satırları doğrular |
| 6.6 | raw_logger | Sıra numarasının dönmesi (255 → 0), bayrak bitlerinin doğru konması | 5.10'daki kayıt artık bu servis üzerinden; buton işaretinin CSV'de görünmesi |
| 6.7 | fault_monitor | 3 hatada kurtarma isteği; kurtarma da başarısız olursa FAULT; 200 aynı örnekte "sensör takıldı" | Adım 7'de, sürücülerle birlikte (kablo çekme testi) |
| 6.8 | loop_stats | Gerek yok | Adım 7'de STAT satırlarıyla |

**Bitti kriteri:** Altı servisin PC testleri geçiyor ve 6.1–6.6'nın kart
denemeleri başarılı. 6.7 ve 6.8 Adım 7'de tamamlanır.

## Adım 7: Entegrasyon ve ilk uçtan uca sürüm

Bu adımda tüm parçalar firmware/ içinde birleşir ve kart ilk kez gerçek
bir "büyü" yapar. Parçalar tek tek test edildiği için burada çıkan
sorunlar genellikle sıralama ve zamanlama sorunlarıdır.

1.  **app_main:** Başlatma sırasını yazın: NVS → ayarlar → sürücüler →
    açılışta buton kontrolü → örnekleme görevini çekirdek 1'de yüksek
    öncelikle oluştur → zamanlayıcıyı başlat.

2.  **app_controller:** Mod durum makinesi (BOOT, SELFTEST, RUN,
    CALIBRATE, LOG, FAULT). Önce sadece BOOT → SELFTEST → RUN yolunu
    çalıştırın. Diğer modları birer birer ekleyin.

3.  **sampling_task:** Mimari plandaki 9 adımlık döngü, sabit sırada.

4.  **İlk deneme:** Kart masada, RUN modunda. Elinizle kartı silkeleyin,
    kaldırın, itin. LED yanmasa bile seri portta EVT ya da ret bilgisi
    görünmeli. Bu aşamada eşikler henüz tahmin olduğu için yanlış
    sınıflar normaldir.

5.  **Modları tek tek deneyin:** Kısa basış → CFG satırı + bip; uzun
    basış → kalibrasyon + CAL satırı; butona basılı açılış → LOG modu,
    ikili çerçeveler.

6.  **Hata zinciri:** Çalışırken SDA kablosunu çekin. Hata LED'i 1 s
    içinde yanmalı, ERR satırı gelmeli, kart yeniden başlamalı. Kablo
    geri takılınca 1 s içinde normale dönmeli.

7.  **Zaman bütçesi:** Debug derlemesinde STAT satırlarına bakın. En
    uzun döngü 1 ms'nin altında ve kaçırılan tik sayısı 0 olmalı.

Bu noktada depoya bir sürüm etiketi koyun: git tag v0.1-first-e2e.
Sonraki adımlarda bir şey bozulursa çalışan bu sürüme dönebilirsiniz.

**Bitti kriteri:** Kart PC'siz, sadece powerbank ile çalışıyor. Üç
hareketten en az biri ara sıra doğru tanınıyor. Bütün modlar ve hata
zinciri çalışıyor. STAT değerleri bütçe içinde.

## Adım 8: Veri toplama ve eşik ayarı

Eşikler tahminle değil kayıtlı veriyle belirlenir. Bu adımda hareketler
kaydedilir, PC'de analiz edilir, eşikler güncellenir ve sonuç kart
takmadan tüm kayıtlar üzerinde doğrulanır.

**8.1 Hazırlık**

- Kartı ve sensörü bilekliğe sabitleyin. Sensörün yönünü bilekliğe bir
  kalemle işaretleyin: X parmaklara, Z elin sırtından yukarı. Yön her
  kayıtta aynı olmalı.

- Kartı butona basılı açarak LOG moduna alın.

**LOG modu nasıl kullanılır:** Kullanıcı butonunu (GPIO4) basılı tutarken kartın **EN** tuşuna basın (veya gücü verin). Açılışta tek bir `BOOT` satırı gider, kart ~1,5 s kalibre olur ve ardından 3 kısa bip (`PAT_SENS_HIGH`) ile LOG moduna geçip 200 Hz'de 16 byte'lık ikili çerçeveler göndermeye başlar; artık butonu bırakabilirsiniz (LOG'dan yalnızca reset ile çıkılır). Kayıt sırasında her hareketten hemen önce butona kısa basınca o tick'lerde `flags` bit 2 (`PD_FLAG_BUTTON`) 1 olur; tanınan hareketler LED/ses verir ve karar bit 1:0'a yazılır. **Uyarı:** Kayıt sürerken reset atmayın (yarım çerçeve ve sıra numarasının sıfırlanması sahte checksum/kayıp hatası üretir); kartı önce normal açın, PC'de kaydı başlatın, sonra butona basılı EN ile LOG'a geçin. PC'de seri monitör kapalıyken şu komutla kaydedin (bitince `decode.py` otomatik çalışıp CSV ve rapor üretir):

```
python tools/record.py --port COM9 -o data/raw/ece_web_01.bin
```

(Süreli kayıt için `--seconds 120` ekleyin; `COM9` yerine Aygıt Yöneticisi'ndeki port numarasını yazın.)

**8.2 Kayıt protokolü** (her kişi için)

| Oturum | İçerik | Dosya adı örneği |
|----|----|----|
| Web | 20 bilek silkme. Her hareketten hemen önce diğer elle butona kısa basılır (işaret). Hareketler arasında 2–3 s beklenir. | ece_web_01.bin |
| Ice | 20 ani kaldırma, aynı şekilde | ece_ice_01.bin |
| Fire | 20 sert itme, aynı şekilde | ece_fire_01.bin |
| Normal | 2 dakika: klavye kullanma, yürüme, bardak kaldırma, telefona bakma. Butona basılmaz. | ece_normal_01.bin |
| Dönük bilek | 0°, 30° ve 60° dönmüş önkolla 20'şer silkme | ece_webrot30_01.bin |

Her kaydın hemen ardından decode.py raporuna bakın. Kayıp çerçeve çoksa
kaydı tekrarlayın.

**8.3 Analiz**

1.  Tüm .bin dosyalarını decode.py ile CSV'ye çevirin.

2.  analyze.py'ı yazın. Bu araç her CSV'yi replay programından geçirir
    ve her işaretten sonraki 1 saniyede oluşan tepe değerleri toplar.
    Çıktısı her hareket ve "normal" için tepe değerlerin dağılım
    grafiğidir.

3.  Her eşiği, o hareketin en düşük tepesi ile normal hareketlerin en
    yüksek tepesi arasına koyun ve iki yandan pay bırakın. Bu iki küme
    çakışıyorsa bu, kuralın kendisinin değişmesi gerektiğini gösterir
    (örneğin baskınlık oranı).

4.  Yeni değerleri sadece sensitivity.c içindeki tabloya yazın.

**Nasıl çalıştırılır (`tools/analyze.py`):** Önce `build_host/replay(.exe)` derlenmiş olmalıdır (`cmake --build build_host`). Kayıt klasöründeki (ör. `data/`) dosyalar `<kisi>_<hareket>_<oturum>.bin` (aynı adda `.bin` yoksa `.csv`) kuralına uymalıdır; `<hareket>` ∈ `web`, `ice`, `fire`, `normal`, `webrot0`, `webrot30`, `webrot60` (`webrot*` kayıtları WEB sayılır, kurala uymayan dosyalar atlanıp listelenir). Ezber tuzağını önlemek için `--holdout 02` (varsayılan) oturumundaki bütün dosyalar eşik ayarından (`esik`) hariç tutulur ve yalnızca doğrulamada (`dogrula`) kullanılır. Üç komut depo kökünden şöyle çalıştırılır:

```powershell
python tools/analyze.py dagilim data/
python tools/analyze.py esik data/ --pay 10
python tools/analyze.py dogrula data/ --th web_w_min=3600,ice_a_min=1300,fire_a_min=1600
```

Grafikler (`docs/analysis/*.png`), eşik önerisi (`docs/analysis/esik_onerisi.md`) ve doğrulama raporu (`docs/analysis/dogrulama.md`) otomatik üretilir; `.bin` kayıtlarının CSV önbelleği `build/analyze/` altında tutulur. Kayıt sırasında `CAL` satırı varsa bias ondan okunur, istenirse `--bias bx,by,bz` ile elle verilebilir.

**8.4 Doğrulama (kart takmadan)**

analyze.py yeni eşiklerle tüm kayıtları tekrar oynatır ve iki sayı
verir: hareket başına doğruluk ve 2 dakikada yanlış tetik. Hedef: her
hareket ≥ %90, yanlış tetik ≤ 1.

**Ezber tuzağına dikkat:** Eşikleri bütün kayıtlara göre ayarlarsanız,
sonuç hep iyi çıkar ama yeni bir harekette tutmayabilir. Her kişinin
kayıtlarından bir oturumu kenara ayırın. Eşik ayarında bu oturumları
kullanmayın, doğrulamayı sadece onlarla yapın.

**Bitti kriteri:** Kenara ayrılan kayıtlarda hedefler tutuyor. Yeni
eşiklerle yüklenen kart bilekte canlı denendiğinde de benzer sonuç
veriyor. Dağılım grafikleri rapora konmak üzere docs/ altında.

## Adım 9: Sistem testleri ve kanıtlar

Proje önerisindeki test tablosu (Bölüm 16) bu adımda maddesi maddesine
uygulanır. Her test için docs/test_records/ altına kısa bir kayıt
yazılır: tarih, firmware sürümü (BOOT satırından), yöntem, ham sonuç,
geçti/kaldı. Raporun test bölümü bu kayıtlardan yazılır.

| Test | Araç / kanıt | Önceden hazır olan |
|----|----|----|
| Sensör | Seri port çıktısı | 5.5 |
| Tanıma doğruluğu (Medium) | event_check.py sayacı + not | 8.4'teki replay sonuçları |
| Aktüatör (LED, ses frekansı) | Mantık analizörü / osiloskop ekran görüntüsü | 5.8 |
| Zamanlama (200 Hz, cooldown, gecikme) | Mantık analizörü: GPIO23 + LED pini aynı ekranda | 5.6, STAT satırları |
| Kalibrasyon | 5 kez CAL satırı | 6.4 |
| Buton / debounce | 50 + 10 basış, CFG satırlarının sayısı | 6.1 |
| Hassasiyet seviyeleri | Low ve High'da tanıma testi | 8.4 replay'i Low/High eşikleriyle |
| Çok kullanıcı | Üç kişi × 20 deneme | 8.2 kayıtları |
| Yerçekimi sızıntısı | 0°/30°/60° silkme | 8.2 dönük bilek kayıtları |
| UART olayları | event_check.py raporu | 6.5 |
| NVS ayarları | 10 güç kesme + bozuk kayıt | 6.3 |
| Ham veri log'u | decode.py raporu (2 dk) | 5.10 |
| Hata yönetimi | SDA/SCL çekme, video | 7 (adım 6) |
| Sistem seviyesi | 10 dk giyilebilir kullanım, her hassasiyette | — |

Zamanlama testinde gecikme şöyle ölçülür: Firmware'de, hareket penceresi
açıldığı anda (ARMED) ikinci bir debug pinini (örneğin GPIO19) 1 yapın;
mantık analizöründe bu kenarla LED pininin yandığı kenar arasındaki
süreyi okuyun. Bu, hareketin başlangıcından tepkiye kadar geçen süredir
ve 100 ms'nin altında olmalıdır.

**Bitti kriteri:** On dört testin hepsinin kaydı var. Geçmeyen testler
için sebebi ve düzeltme planı yazılı. Son test edilen sürüm etiketlendi:
git tag v1.0.

## Adım 10: Opsiyonel Wi-Fi ve oyun bağlantısı

Bu adım sadece Adım 9 bittiyse ve zaman kaldıysa yapılır. Ana projenin
notu buna bağlı değildir. Sıra, her parçanın tek başına denenebileceği
şekilde kuruldu.

1.  **Seri köprü:** PC'de seri porttan EVT satırlarını okuyup ekrana
    yazan küçük bir program (bridge). Kablo ile çalışır, firmware'e
    dokunmaz.

2.  **SignalR hub + oyun sayfası:** ASP.NET Core ile bir hub ve
    WEB/ICE/FIRE efektlerini çizen basit bir HTML/JS sayfası. Önce köprü
    yerine elle gönderilen sahte olaylarla denenir.

3.  **Köprü → hub:** Köprü gelen her satırı hub'a iletir. Bu noktada
    kablolu demo tamamdır.

4.  **Kablosuz:** Firmware'de PD_WIFI_ENABLE açılır; net bileşeni
    (wifi_link, udp_sender, net_task) yazılır. Köprü seri port yerine
    UDP portunu dinler.

5.  **İzolasyon testi:** Wi-Fi açıkken GPIO23'teki 200 Hz ölçülür ve
    STAT satırlarına bakılır. Kaçırılan tik olmamalı.

**Bitti kriteri:** Bilekteki hareket, kablosuz olarak ekrandaki efekti
0.5 saniyeden kısa sürede tetikliyor. İzolasyon testi geçiyor.

## Adım 11: Teslim hazırlığı

Son adımda yazılım, başka birinin alıp çalıştırabileceği ve raporda
anlatılabileceği hale getirilir.

- [ ] Demo derlemesi: IDF logları kapalı, STAT kapalı, log modu
  derlemede var ama sadece butonla açılıyor.

- [ ] README güncel: kurulum, derleme, yükleme, PC testleri, araçların
  kullanımı.

- [ ] docs/protocol.md son haliyle firmware'le birebir aynı.

- [ ] Raporun yazılım bölümleri (11–14) son koda göre güncellendi;
  register tablosundaki değerler koddakilerle karşılaştırıldı.

- [ ] Rapora konacak görseller hazır: dağılım grafikleri, mantık
  analizörü ekranları, devre fotoğrafı, debounce kanıtı.

- [ ] Demo provası: kart powerbank ile, PC'siz; üç hareket, hassasiyet
  değiştirme, kalibrasyon ve kablo çekerek hata gösterimi. Yedek olarak
  bir video çekin.

- [ ] Son sürüm etiketi ve teslim edilen dosyaların listesi.

**Bitti kriteri:** Tüm kutular işaretli; demo provası aksamadan yapıldı.

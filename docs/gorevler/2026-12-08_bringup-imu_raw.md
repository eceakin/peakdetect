# Görev: 5.5 imu_raw – MPU-6500 sürücüsü ve ham veri

**Durum:** BİTTİ · **Seviye:** HIZLI · **Dal:** `bringup/imu_raw` · **Açılış:** 2026-12-08 · **Uygulayıcı:** firmware-dev

## 1. İstek

Kullanıcının isteği (aynen):

> bringup/imu_raw (yol haritası 5.5): drivers/ içinde mpu6500 sürücüsü yaz; 5.4'teki i2c_bus'ı kullansın.
> Adres board_pins.h'ten (PD_MPU_ADDR). Ayarlar öneri Bölüm 14'teki gibi: PWR_MGMT_1 = 0x01, SMPLRT_DIV = 4,
> CONFIG DLPF_CFG = 2, ACCEL_CONFIG2 = 0x02, GYRO_CONFIG = 0x08 (±500 °/s), ACCEL_CONFIG = 0x10 (±8 g).
> Okuma: 0x3B'den 14 byte'lık tek burst, big-endian, imu_raw_t'ye çözülür. Sürücü ileride sampling_task'ta
> 200 Hz'de kullanılacak; bring-up'a özel yazma.
>
> bringup/imu_raw programı:
> - Açılışta WHO_AM_I'yi okusun. BOOT satırında imu_id gerçek değer olsun (okunamazsa NONE). Ayrıca
>   "# IMU WHO_AM_I=0x.." satırı yazsın.
> - 10 Hz'de ham değerleri ve imu_convert ile birime çevrilmiş hallerini yazdırsın (mg, 0.1 dps), "# " önek kuralıyla.
> - D2 kontrolü için her satırda aim_tracker'ın kullandığı yön işaretleriyle şunları da yazdırsın: yaw hızı =
>   -w_z × PD_AIM_YAW_SIGN, pitch hızı = -w_y × PD_AIM_PITCH_SIGN (0.1 dps), bir de a_x (mg).
>
> Bitti kriteri: WHO_AM_I kaydedildi; kart düz dururken az ≈ 4096, ters çevrilince ≈ −4096; elle çevirince
> jiroskop değerleri değişiyor. D2: sensör elin sırtında, X parmaklara doğru, Z yukarı dururken sağa dönünce
> yaw hızı +, parmak uçlarını yukarı kaldırınca pitch hızı + ve a_x +.
>
> WHO_AM_I 0x70 değilse ya da D2'de bir işaret ters çıkarsa app_config.h'te (PD_WHO_AM_I_EXPECTED,
> PD_AIM_*_SIGN) değişiklik yapmadan önce bana sor. Karta yükleme ve monitör bende; çıktıyı yapıştırınca
> docs/test_records/'a kaydet ve README'deki 5.5 satırını güncelle.

Ek karar (kullanıcı, 2026-12-08): **S1 – FreeRTOS tick hızı 1000 Hz** (5.4 görevindeki açık soru).

## 3. Plan

1. `drivers/mpu6500.c` + `include/mpu6500.h`: `i2c_bus` üzerinden genel sürücü (`mpu6500_init()`,
   `mpu6500_read_who_am_i(&id)`, `mpu6500_read_raw(imu_raw_t *)`), öneri Bölüm 14 register değerleri,
   0x3B'den 14 byte tek burst, big-endian çözme. Register adresleri ve değerleri sürücüde adlandırılmış
   sabitler (donanım register haritası); ölçek `app_config.h`'teki var olan `PD_ACCEL_*`/`PD_GYRO_*` ile
   uyumlu. `app_config.h`, `board_pins.h`, `pd_types.h` değişmez.
2. S1: ana firmware `firmware/sdkconfig`'te `CONFIG_FREERTOS_HZ=1000`; `bringup/imu_raw/sdkconfig.defaults`'a
   `CONFIG_FREERTOS_HZ=1000`. Eski bring-up'lar (5.1–5.4) olduğu gibi kalır (kanıtları o ayarla alındı).
   `i2c_bus` zaman aşımı 1000 Hz'de 3 ms olur.
3. `bringup/imu_raw`: `BOOT` satırında `imu_id` = WHO_AM_I (okunamazsa `NONE`; biçim `docs/protocol.md`'den),
   `# IMU WHO_AM_I=0x..`, sonra 10 Hz'de `#` önekli satırlar: ham a/g, `imu_convert` ile mg / 0.1 dps
   (`calib_set_default`), D2 alanları `yaw` = −w_z × `PD_AIM_YAW_SIGN`, `pitch` = −w_y × `PD_AIM_PITCH_SIGN`,
   `ax` (mg). Satır 64 byte'ı aşarsa birkaç satıra bölünür.
4. `bringup/README.md`: 5.5 deneme bölümü (D2 hareket adımları dahil). Durum satırı kart sonucu gelince.
5. Doğrulama: bring-up derlemesi, ana firmware derlemesi, host testleri.

Onay: HIZLI; paylaşılan dosya değişmiyor. WHO_AM_I ya da D2 işareti beklenenden farklı çıkarsa
`app_config.h` değişikliği kullanıcıya sorulur.

## 4. Uygulama (uygulayıcı)

**Değişen / yeni dosyalar**

- Yeni: `firmware/components/drivers/include/mpu6500.h`, `firmware/components/drivers/mpu6500.c`
- Yeni: `bringup/imu_raw/CMakeLists.txt`, `bringup/imu_raw/sdkconfig.defaults`,
  `bringup/imu_raw/main/CMakeLists.txt`, `bringup/imu_raw/main/main.c`
- Değişti: `firmware/components/drivers/CMakeLists.txt` (`mpu6500.c`; `core` → `REQUIRES`),
  `firmware/sdkconfig` (`CONFIG_FREERTOS_HZ=1000`), `bringup/README.md` (5.5 istisna maddesi +
  "5.5 kartta deneme" bölümü; durum tablosu satırı değişmedi)
- Değişmedi: `app_config.h`, `board_pins.h`, `pd_types.h`, `docs/protocol.md`, core, eski bring-up'lar.

**Kararlar**

1. Sürücü API'si: `mpu6500_init()` (i2c_bus_init + cihaz ekleme bir kez + 6 ayar yazımı öneri
   Bölüm 14 sırasıyla; her yazım geri okunup doğrulanır, fark → `ESP_ERR_INVALID_RESPONSE`;
   tekrar çağrılabilir), `mpu6500_read_who_am_i(&id)`, `mpu6500_read_raw(imu_raw_t *)` (tek
   14 byte burst, big-endian, hata olursa `*out` değişmez). Cihaz yoksa `ESP_ERR_NOT_ALLOWED`
   (i2c_bus ile aynı "init yok" kodu). Yazdırma, tekrar deneme (`PD_I2C_RETRIES`), bus recover ve
   WHO_AM_I karşılaştırması sürücüde değil, çağıranda (sampling_task/servis).
2. Register adresleri/değerleri `mpu6500.c`'de adlandırılmış donanım sabitleri. Ölçek uyumu
   `_Static_assert` ile: `PD_ACCEL_LSB_PER_G == 4096`, `PD_GYRO_DPS10_NUM/DEN` = 65.5 LSB/°/s.
3. **drivers CMake: `core` artık `REQUIRES`** (önceden `PRIV_REQUIRES`): genel başlık
   `mpu6500.h`, `imu_raw_t` için `pd_types.h` içeriyor (adsız struct typedef'i ileri bildirilemez).
   Bağımlılık yönü aynı (drivers → core). 5.3'teki D2/C2 kararının genişlemesi → bölüm 8.
4. Cihaz sıfırlama (PWR_MGMT_1 H_RESET) ve açılış bekleme yok: öneri Bölüm 14'te yok. İlk
   okumalar jiroskop açılış süresi (~35 ms) içinde kalırsa birkaç örnek oturmamış olabilir;
   bring-up'ta önemsiz, sampling_task'ta kalibrasyon zaten sonra gelir.
5. Bring-up: BOOT, IMU init + WHO_AM_I'den sonra gönderilir (imu_id gerçek değer, okunamazsa
   `line_boot(..., -1)` → `NONE`). 10 Hz `vTaskDelayUntil`, her örnek 3 satır (`# RAW <n>`,
   `# SI`, `# D2`; en uzun 63 B ≤ `PD_LINE_MAX`). Init hatalıysa 1 s'de bir yeniden dener.
   `# IMU CFG` satırı gerçek zaman aşımını ve tick hızını da yazar (S1 kanıtı).
6. S1: `firmware/sdkconfig`'te yalnızca `CONFIG_FREERTOS_HZ` satırı değişti; ana derleme
   sdkconfig'i yeniden üretti ve dosya byte byte aynı kaldı (bağımlı başka satır yok).
   `bringup/imu_raw/sdkconfig.defaults`'ta da `CONFIG_FREERTOS_HZ=1000`; üretilen
   `bringup/imu_raw/sdkconfig`'te doğrulandı. i2c_bus zaman aşımı 1000 Hz'de 3 ms.

**Komut → sonuç**

| Komut | Sonuç |
|---|---|
| `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\imu_raw build` | `Project build complete`; `-Wall -Wextra` ile uyarı yok; üretilen sdkconfig'te `CONFIG_FREERTOS_HZ=1000` |
| `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 build` | `Project build complete` (`mpu6500.c` derlendi); `sdkconfig.h`'te `CONFIG_FREERTOS_HZ 1000` |
| `cmake --build build_host` + `ctest --test-dir build_host --output-on-failure` | 12/12 geçti |

**Açık sorular / kart gerektiren adımlar** (kullanıcı çalıştırır; ayrıntı `bringup/README.md` 5.5)

1. Yükleme: `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\imu_raw -p COM9 flash`
2. Monitör: `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\imu_raw -p COM9 monitor`
3. Beklenen açılış: `BOOT,0.1.0,POWERON,0x70`, `# IMU CFG ADDR=0x68 HZ=400000 TIMEOUT_MS=3 TICK_HZ=1000`,
   `# IMU INIT ESP_OK`, `# IMU WHO_AM_I=0x70 EXPECTED=0x70`; ardından 10 Hz `# RAW`/`# SI`/`# D2`.
4. Düz: a_z ≈ 4096 LSB (≈ 1000 mg); ters: ≈ −4096; elle çevirince `g=` değişiyor.
5. D2 (X parmaklara, Z yukarı, elin sırtında): sağa dönüş → `yaw` +; parmak uçları yukarı →
   `pitch` + ve `ax` +.
6. WHO_AM_I ≠ 0x70 ya da D2 işareti ters → `app_config.h`'e dokunmadan kullanıcıya sorulur.

## 5. İnceleme – Claude (reviewer)

### Tur 1
Test: `cmake --build build_host` + `ctest --test-dir build_host --output-on-failure` → 12/12 geçti (firmware derlemeleri yöneticiden, yeniden koşulmadı)

Doğrulananlar (bulgu değil): register adresleri (0x19/0x1A/0x1B/0x1C/0x1D/0x3B/0x6B/0x75) ve değerleri
öneri Bölüm 14 ve MPU-6500 haritasıyla uyumlu; burst sırası ACCEL(0–5), TEMP(6–7), GYRO(8–13) doğru;
`be16` işaretli çözme doğru; 20/131 = 10/65.5 doğru; D2 `yaw`/`pitch` işaretleri `aim_tracker.c:191,214`
ile aynı, `ax` ile `pitch_from_accel` (SIGN × atan2(ax, …)) de tutarlı; BOOT `line_boot` ile
`0x%02X`/`NONE`, protocol.md'ye uygun; en uzun satır (`# RAW`) 63 B ≤ `PD_LINE_MAX`; ana firmware'de
(`firmware/main/main.c`, drivers) `i2c_bus.c` dışında tick'e bağlı kod yok, 1000 Hz bir şeyi bozmuyor;
eski bring-up'lar kendi `sdkconfig.defaults`'unu kullanıyor, etkilenmiyor; `REQUIRES core` bağımlılık
yönünü değiştirmiyor.

- C1 | KÜÇÜK | firmware/components/drivers/mpu6500.c:43 | İvme `_Static_assert`'i `PD_ACCEL_LSB_PER_G`'yi sınıyor, ama `imu_convert.c:21` dönüşümde `PD_ACCEL_MG_NUM/DEN` (125/512) kullanıyor; asıl kullanılan oran korunmuyor. Ayrıca 4096/655/100 sayıları adsız. | `PD_ACCEL_MG_NUM * PD_ACCEL_LSB_PER_G == PD_ACCEL_MG_DEN * 1000` kontrolü ekle; 4096 ve 65.5 için adlandırılmış donanım sabitleri tanımla (ör. `MPU_ACCEL_LSB_PER_G_8G`, `MPU_GYRO_LSB_PER_DPS_X10_500`).
- C2 | KÜÇÜK | bringup/imu_raw/main/main.c:109 | İlk `mpu6500_init` başarısız olup sonra yeniden denemede başarılı olursa WHO_AM_I yeniden okunmuyor/yazılmıyor (bitti kriteri "WHO_AM_I kaydedildi" o koşuda karşılanmaz). Yeniden deneme döngüsü `i2c_bus_recover()` da çağırmıyor; ESP32 bir I2C işleminin ortasında sıfırlanıp SDA'yı slave tutuyorsa init hiç düzelmeyebilir (doğrulanmadı). | Başarılı yeniden denemeden sonra `# IMU WHO_AM_I=...` satırını tekrar yaz; isteğe bağlı olarak yeniden denemeden önce `i2c_bus_recover()` çağır.

## 7. Karar ve düzeltmeler

| Bulgu | Yönetici kararı | Uygulayıcı yanıtı |
|---|---|---|
| C1, C2 | KÜÇÜK: HIZLI seviyede düzeltilmez, bölüm 8'e not. KRİTİK/ÖNEMLİ yok, düzeltme turu yok | — |

## 8. Ekip onayı bekleyen kararlar

- **Not (KÜÇÜK, düzeltilmedi):** C1 `mpu6500.c`'deki `_Static_assert` `PD_ACCEL_LSB_PER_G`'yi sınıyor,
  `imu_convert`'in kullandığı `PD_ACCEL_MG_NUM/DEN` oranını değil; 4096/655/100 adsız. C2 ilk init başarısız
  olup yeniden denemede başarılı olursa `# IMU WHO_AM_I=` satırı yeniden yazılmıyor; yeniden denemede
  `i2c_bus_recover()` çağrılmıyor (kartta ilk açılışta init başarılıysa etkisiz).

- **S1 – FreeRTOS tick 1000 Hz** (kullanıcı kararı): ana firmware ve 5.5'ten itibaren bring-up'lar.
- **drivers → core `REQUIRES`** (firmware-dev): `mpu6500.h` genel başlığı `pd_types.h`'i
  (`imu_raw_t`) içerdiği için core'un include yolu drivers kullanıcılarına yayılıyor (5.3 D2/C2'de
  `PRIV_REQUIRES` idi). Bağımlılık yönü değişmedi.
- **MPU-6500 açılışında cihaz sıfırlama/bekleme yok** (firmware-dev): öneri Bölüm 14'teki yazma
  listesine eklenmedi; ayarlar geri okumayla doğrulanıyor.
- **WHO_AM_I = 0x68 (kart testi):** modülün çipinde "MPU-6050" yazıyor. Kullanıcı kararıyla
  `app_config.h`'te `PD_WHO_AM_I_EXPECTED` 0x70 → 0x68 (paylaşılan dosyada var olan satır değişti).
- **Sensör MPU-6050 (öneride MPU-6500).** Ölçek, burst okuma ve 200 Hz ayarları iki çipte aynı.
  ACCEL_CONFIG2 (0x1D) 6050'de yok, yazmak etkisiz; ivme filtresi CONFIG DLPF_CFG=2'den geliyor.
  Rapor ve README'de sensör adı düzeltilecek.
- **0x1D çelişkisi:** Çipte MPU-6050 yazıyor ve WHO_AM_I 0x68; ancak 6050'de olmayan ACCEL_CONFIG2
  (0x1D) yazılıp geri okunabildi. Çip 6500 ailesine yakın bir klon ya da yanlış etiketli olabilir.
  Yazılım açısından fark yok (ölçek, burst, 200 Hz aynı); raporda 'MPU-6050 olarak etiketli, 0x68
  dönen modül' diye anılacak.
- **D2 yaw** çıkarımla doğrulandı (X, Y, Z eksenleri sağ el kuralına uyuyor); doğrudan kontrol oyunu
  karta bağlarken (M3) yapılacak.
  `PD_AIM_YAW_SIGN` = `PD_AIM_PITCH_SIGN` = 1 kalır (kullanıcı kararı).

## 9. Sonuç

- Son doğrulama (yönetici): aşağıdaki komut sonuçları, `PD_WHO_AM_I_EXPECTED` değişikliğinden sonra.
- Kart testi (kullanıcı, COM9): WHO_AM_I = 0x68, INIT ESP_OK; düz az ort 4089 (997 mg), ters −4242
  (−1036 mg); jiroskop elle çevirince değişiyor, hareketsiz sapma gx ≈ −164 LSB; D2 pitch + ve ax +
  (parmak uçları yukarı), yaw çıkarımla. Kanıt: `docs/test_records/2026-12-08_imu_raw.txt`.
  `bringup/README.md` 5.5 satırı "Bitti".
- Commit: `bringup: imu_raw (5.5) + mpu6500 sürücüsü` (2026-12-08, kullanıcı onayıyla).
- Özet: `i2c_bus` üzerine genel `mpu6500` sürücüsü (init + geri okuma doğrulaması, WHO_AM_I, 14 byte
  burst), `bringup/imu_raw`, S1 FreeRTOS 1000 Hz (ana firmware + imu_raw). Tek inceleme turu: 0 KRİTİK,
  0 ÖNEMLİ, 2 KÜÇÜK (bölüm 8).
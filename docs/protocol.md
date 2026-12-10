# PeakDetect – UART Protokolü

Sürüm: 4 · Firmware ile birebir aynı tutulur (Adım 11 kontrol listesi). Sürüm geçmişi belgenin sonunda.

Bağlantı: UART0, DevKit'in USB köprüsü üzerinden, **115200 baud, 8N1**, akış kontrolü yok.

Port iki moddan birinde çalışır:

| Mod | Ne gönderilir |
|---|---|
| Normal (RUN, CALIBRATE, FAULT) | Yalnızca ASCII metin satırları (Bölüm 1). `AIM` satırları yalnızca RUN'da gider |
| LOG (butona basılı açılış) | Önce tek bir `BOOT` satırı, sonra yalnızca 16 byte'lık ikili çerçeveler (Bölüm 2). `AIM` gönderilmez |

Demo derlemesinde ESP-IDF'in kendi açılış ve log mesajları kapatılır; port yalnızca bu belgede tanımlanan veriyi taşır.

---

## 1. Metin satırları

### Genel kurallar

- Yalnızca ASCII. Alanlar virgülle ayrılır, boşluk yoktur.
- Her satır tek `\n` ile biter (`\r` yok). Satır uzunluğu `\n` dahil en fazla **64 byte**.
- İlk alan satır türüdür (büyük harf). Sayılar ondalık tamsayıdır, gerekiyorsa başında `-` olur.
- Tanınmayan bir satır türü görülürse alıcı satırı atlar (ileride yeni tür eklenebilir).

### Satır türleri

| Tür | Biçim | Ne zaman |
|---|---|---|
| BOOT | `BOOT,<fw>,<reset>,<imu_id>` | Açılışta bir kez |
| EVT | `EVT,<gesture>,<peak_mg>,<t_ms>,<margin_pct>` | Kabul edilen her harekette |
| CFG | `CFG,<level>` | Hassasiyet değişince |
| CAL | `CAL,<result>,<bx>,<by>,<bz>` | Kalibrasyon bitince |
| ERR | `ERR,<fault>` | Hata algılanınca |
| STAT | `STAT,<loop_max_us>,<overruns>,<i2c_errors>` | Saniyede bir, **yalnızca debug derlemesinde** |
| AIM | `AIM,<yaw>,<pitch>` | RUN modunda her 4 tick'te bir (20 ms, 50 Hz). CALIBRATE, FAULT ve LOG'da gönderilmez |
| AIMMODE | `AIMMODE,<mode>` | PC → kart komutu; kart işleyince aynı satırı onay olarak bir kez gönderir (RUN/FAULT'ta hemen, CALIBRATE'de RUN'a dönünce, LOG'da yok sayılır) |

### Alanlar

| Alan | Değerler / birim |
|---|---|
| `fw` | Firmware sürümü, `PD_FW_VERSION` (ör. `0.1.0`) |
| `reset` | `POWERON`, `EXT`, `SW`, `PANIC`, `INT_WDT`, `TASK_WDT`, `WDT`, `BROWNOUT`, `OTHER` |
| `imu_id` | WHO_AM_I değeri, onaltılık: `0x70`. Okunamadıysa `NONE` |
| `gesture` | `WEB`, `ICE`, `FIRE` |
| `peak_mg` | Penceredeki en büyük \|a_lin\| (vektör), mg |
| `t_ms` | Açılıştan beri ms (tick × 5). 32 bit, ~49 günde başa döner |
| `margin_pct` | Belirleyici tepenin eşiği aşma oranı: (tepe − eşik) × 100 / eşik. WEB için tepe \|ω_y\|, ICE için a_lin,z, FIRE için a_lin,x |
| `level` | `LOW`, `MED`, `HIGH` |
| `result` | `OK`, `FAIL` |
| `bx`, `by`, `bz` | Ölçülen gyro bias, ham LSB (65.5 LSB = 1 °/s). FAIL'de ölçülen son değer |
| `fault` | `I2C`, `WHOAMI`, `STUCK`, `OVERRUN`, `NVS` |
| `loop_max_us` | Son 1 s'deki en uzun döngü süresi, µs |
| `overruns` | Açılıştan beri kaçırılan tik sayısı |
| `i2c_errors` | Açılıştan beri I²C hata sayısı |
| `yaw` | Nişanın yatay açısı, **0.1°**, aralık **[-1800, 1799]**. + = sağa. +179.9°'yi geçince -180.0°'ye sarar (ve tersi) |
| `pitch` | Nişanın dikey açısı, **0.1°**, aralık **[-900, 900]**. + = yukarı. Sınırlanır, sarmaz |
| `mode` | Nişan dondurma modu: `HOLD` (varsayılan, açılış değeri) ya da `FREE` (kesme modu) |

### Örnekler

```
BOOT,0.1.0,POWERON,0x70
CFG,MED
EVT,FIRE,2310,48215,54
EVT,WEB,620,51340,12
CAL,OK,-34,12,7
ERR,I2C
STAT,612,0,0
AIM,0,0
AIM,-125,40
AIM,-1800,-900
AIM,1799,900
AIMMODE,FREE
AIMMODE,HOLD
```

### AIM satırı (nişan)

- Sıfır noktası: `yaw` ve `pitch`, **RUN moduna her girişte bileğin baktığı yöne** göredir.
  RUN'a iki yoldan girilir: açılışta (NVS'teki bias ile) ve kalibrasyondan dönüşte (`CAL,OK` de
  `CAL,FAIL` de cihazı RUN'a döndürür). İkisinde de o an bilek nereye bakıyorsa orası `AIM,0,0`
  olur. Ekrana eşleme, kazanç ve ortalama oyunda yapılır; ayar için karta yeniden yükleme gerekmez.
- İşaret yönü (MVP duruşu, avuç aşağı): yaw + = sağa, pitch + = yukarı.
- Aralık dışı değer hiç gönderilmez: firmware yaw'ı sarar, pitch'i sınırlar. Alıcı aralık
  dışı ya da biçim dışı bir `AIM` satırını bozuk sayar ve atlar.
- Satırda **zaman alanı yoktur**. Alıcı bir `EVT` geldiğinde **ondan önce gelen son `AIM`**
  değerini kullanır. Aynı tick'te ikisi de üretilirse **önce `AIM`, sonra `EVT`** yazılır;
  böylece EVT o tick'in nişanını kullanır.
- Firmware nişan değerini hareket sırasında dondurabilir (`AIMMODE,HOLD`, ayrıntısı `aim_tracker`'da);
  `AIMMODE,FREE` modunda dondurma kapalıdır. Alıcı her durumda EVT'den önceki son `AIM`'i kullanır.
- Bir `BOOT` **ya da `CAL`** satırından sonra önceki `AIM` değerleri geçersizdir (sıfır noktası
  değişti). Alıcı yeni bir `AIM` gelene kadar nişanı bilinmiyor sayar.
- Yaw farkı alınırken (ör. kayma düzeltmesi, ortalama) sarma açılır: fark yaw'la aynı yarı açık
  **[-1800, 1799]** (0.1°) aralığına indirgenir; tam 180° fark -1800 olur. Örnek: 1790 → -1790
  farkı −3580 değil, +20'dir (sağa 2°).
- Bant genişliği: en uzun satır `AIM,-1800,-900\n` = 15 B. 15 B × 50 Hz = 750 B/s, 115200 baud
  8N1'in (yaklaşık 11 520 B/s) yaklaşık **%6,5**'i. Diğer satırlar seyrek olduğundan RUN modundaki
  toplam yük bunun çok az üstündedir.

### PC → kart komutları (`AIMMODE`)

- Biçim metin satırlarıyla aynıdır: yalnızca ASCII, virgülle ayrılmış, boşluksuz, tek `\n` ile
  biter, `\n` dahil en fazla **64 byte**.
- Kart gelen satırlarda `\r` karakterini yok sayar; bozuk, bilinmeyen ya da 64 byte'tan uzun
  satırı sessizce atar (uzun satır bir sonraki `\n`'e kadar atlanır, sonraki geçerli satır normal
  işlenir).
- Tanımlı komutlar: `AIMMODE,FREE\n` (kesme modu: hızlı hareket, hareket penceresi ve doymuş örnek
  nişanı dondurmaz; hareket algılandığında `EVT` gider ama hareket LED/buzzer tepkisi susar) ve
  `AIMMODE,HOLD\n` (varsayılan: büyü hareketi sırasında nişanı dondurur, LED/buzzer tepkisi açık).
- Onay (kart → PC): komut işlenince kart aynı satırı (`AIMMODE,FREE\n` ya da `AIMMODE,HOLD\n`)
  bir kez geri gönderir. Aynı tick'te `AIM` satırı da varsa **önce `AIM`**, sonra `AIMMODE` gider.
- Açılışta mod **`HOLD`**'dur ve NVS'e kaydedilmez. Kart yeniden başlarsa (`BOOT` satırı) PC
  istediği modu yeniden gönderir.
- Modlara göre davranış:
  - **RUN** ve **FAULT**: komut hemen işlenir ve onay satırı gönderilir.
  - **CALIBRATE**: mod kaydedilir, onay satırı cihaz **RUN'a dönünce** gider (`CAL` ve ilk `AIM`'den sonra).
  - **LOG**: komut yok sayılır, onay gönderilmez (port yalnızca ikili çerçeve taşır).

---

## 2. Ham veri çerçevesi (LOG modu)

Her 5 ms'de bir, **16 byte**. Çok byte'lı sayılar **little-endian**'dır. (Sensör big-endian gönderir; firmware çerçeveye yazarken çevirir.)

| Byte | Alan | Açıklama |
|---|---|---|
| 0 | `sync` | Sabit `0xA5` |
| 1 | `seq` | Sıra sayacı, 0–255, her çerçevede +1, 255'ten sonra 0 |
| 2 | `flags` | Aşağıdaki bit tablosu |
| 3–4 | `ax` | int16, ham LSB |
| 5–6 | `ay` | int16, ham LSB |
| 7–8 | `az` | int16, ham LSB |
| 9–10 | `gx` | int16, ham LSB (bias çıkarılmamış) |
| 11–12 | `gy` | int16, ham LSB |
| 13–14 | `gz` | int16, ham LSB |
| 15 | `chk` | Byte 1–14'ün XOR'u |

Değerler **ham**dır (bias ve ölçek uygulanmamış), böylece PC tarafında farklı ayarlarla yeniden işlenebilir.

### `flags` bitleri

| Bit | Anlam |
|---|---|
| 1:0 | ESP32'nin o örnekteki kararı: 0 yok, 1 WEB, 2 ICE, 3 FIRE (`gesture_t` ile aynı) |
| 2 | Buton işareti: bu örnekte kısa basış algılandı (kaydı etiketlemek için) |
| 3 | Doymuş örnek |
| 4 | Yerçekimi tahmini donuk |
| 5 | Sensör okuma hatası (I²C): bu örnek okunamadı. Eksen değerleri bir önceki başarılı örnektir; açılıştan beri hiç başarılı örnek yoksa 0'dır. Çerçeve atlanmaz, `seq` yine +1 artar |
| 7:6 | Ayrılmış, 0 gönderilir |

Bit 5'li çerçeve kayıp sayılmaz (çerçeve hatta geldi); alıcı onu ayrıca sayar (`decode.py` raporunda "sensor hatasi"). Bu çerçevelerdeki eksen değerleri ölçüm değildir: analizde ayıklanmalı ya da tekrar eden örnek olarak ele alınmalıdır.

### Alıcı (pdproto.py) kuralları

1. `0xA5` arayın. Bulunca 16 byte alın, checksum'ı kontrol edin.
2. Checksum tutmazsa (veri içinde tesadüfen `0xA5` geçmiş olabilir) bir byte ilerleyip tekrar arayın.
3. `seq` bir öncekinden +1 değilse aradaki fark kadar çerçeve kayıp sayılır (255 → 0 geçişi normaldir).
4. LOG modunda akıştan önce gelen `BOOT` satırı, ilk `0xA5` aranırken atlanır; içindeki sürüm bilgisi kayda not edilir.

### Bant genişliği

16 byte × 200 Hz = 3200 B/s. 115200 baud 8N1 yaklaşık 11 520 B/s taşır, yani hattın yaklaşık %28'i kullanılır. TX tamponu (1 KB) doluysa çerçeve atılır, örnekleme hiç beklemez. Kayıp, `seq` atlamasından anlaşılır.

---

## Değişiklik kuralı

Bu belgeyi değiştiren aynı commit'te `frame_codec` (C) ve `pdproto.py` (Python) da güncellenir ve testleri geçer. Sürüm numarası 1 artırılır.

## Sürüm geçmişi

| Sürüm | Değişiklik |
|---|---|
| 1 | İlk sürüm: BOOT, EVT, CFG, CAL, ERR, STAT satırları ve 16 byte'lık log çerçevesi |
| 2 | AIM satırı eklendi (`AIM,<yaw>,<pitch>`, 0.1°, RUN'da 50 Hz). İkili çerçeve değişmedi |
| 3 | Çerçeve `flags` bit 5 = sensör okuma hatası (eksenler önceki başarılı örnek, hiç yoksa 0). Ayrılmış bitler 7:5 → 7:6. Metin satırları değişmedi |
| 4 | PC → kart komutu ve kart → PC onay satırı eklendi: `AIMMODE,FREE` / `AIMMODE,HOLD`. İkili çerçeve değişmedi |

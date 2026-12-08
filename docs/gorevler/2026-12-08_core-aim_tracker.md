# Görev: aim_tracker modülünün incelenmesi

**Durum:** BİTTİ · **Seviye:** HIZLI · **Dal:** `core/aim_tracker` · **Açılış:** 2026-12-08 · **Uygulayıcı:** core-dev (yalnızca bulgu düzeltme)

## 1. İstek

> hızlı: core/aim_tracker dalındaki hazır aim_tracker modülünü incele. Dal zaten açık, Adım 0'da
> yeni dal açma; kodu ben verdim, uygulayıcı yalnızca bulguları düzeltsin. Host testleri, -Werror
> kontrolü ve ana firmware derlemesi yapılsın.

Kodu kullanıcı (Ece Akın) yazdı; dalda commit'lenmemiş olarak duruyor:

- `firmware/components/core/aim_tracker.c`, `firmware/components/core/include/aim_tracker.h` (yeni)
- `host_tests/test_aim_tracker.c` (yeni), `host_tests/CMakeLists.txt` (`pd_add_test(test_aim_tracker signals)`)
- `firmware/components/core/include/app_config.h`: `PD_AIM_*` sabitleri eklendi; var olan
  "süreler 5 ms'nin katı" `#if` kontrolü yeni sürelerle genişletildi; iki yeni `#error` kontrolü.

## 3. Plan

1. Yönetici ilk doğrulamayı yapar (aşağıdaki komutlar) ve sonucu bölüm 9'a yazar.
2. `reviewer` tek tur inceler (AGENTS.md kuralları, `docs/oyun-mvp-plani.md`, `docs/protocol.md`
   AIM satırı, öneri belgesi). Bulgular bölüm 5'e.
3. Yönetici KRİTİK/ÖNEMLİ bulgulara karar verir (bölüm 7); `core-dev` yalnızca `DÜZELT` kararlı
   bulguları düzeltir. KÜÇÜK bulgular bölüm 8'e not.
4. Yönetici son doğrulamayı yapar: host testleri, `-Werror` ile ayrı derleme (`build_werror`),
   ana firmware derlemesi (`tools\idf.ps1 build`). Python testleri gerekmez (`tools/` değişmiyor).

Onay: HIZLI seviye, plan onayı gerekmiyor. `app_config.h`'teki var olan `#if` satırının
genişletilmesi kullanıcının kendi kodu; bölüm 8'e ekip onayı için yazıldı.

## 4. Uygulama (uygulayıcı)

Kod kullanıcıdan geldi. Düzeltme turunun sonucu buraya yazılır.

### Düzeltme turu 1 (core-dev, C1)

Değişen dosyalar:

- `firmware/components/core/aim_tracker.c`: yeni `s_has_pitch_ref`. Yaw sıfır noktası eskisi gibi
  ilk örnekte; pitch sıfır noktası donuk olmayan yoldaki ilk `acc_ok && !saturated` örnekte alınır.
  O zamana kadar pitch'e jiroskop toplanmaz, tümleyen filtre çalışmaz, `pitch_q = ref = 0` → çıktı 0.
  Yaw, donma ve geçmiş itme aynen sürer.
- `firmware/components/core/include/aim_tracker.h`: "Sıfır noktası" yorumu ve `aim_reset()` yorumu
  yeni davranışa göre güncellendi.
- `host_tests/test_aim_tracker.c`: 4 yeni test (aşağıda); 2 var olan testin kurulumuna bir satır.
- `app_config.h`: değişmedi (yeni sabit gerekmedi, var olan `PD_AIM_ACC_GATE_MG` kullanıldı).

Kararlar:

1. Referans yalnızca donuk olmayan yolda alınır. Donukken alınsaydı çıktı `s_held` (referans öncesi,
   pitch 0) ile yeni referansın farkını, yani −ivme açısını gösterirdi. Doymuş örnek zaten donmaya
   yol açar; `!saturated` koşulu yine de açıkça yazıldı.
2. Referans alındığında halka tampondaki örneklerin `pitch_q`'su referansa eşitlenir. Referans öncesi
   örnekler "göreli 0" demektir; eşitlenmezse referanstan hemen sonra gelen donma, geriye bakışla
   referans öncesi örneği tutup −ivme açısı gösterirdi (`test_freeze_right_after_pitch_ref_holds_zero`
   eşitleme olmadan da düşer).
3. Referans örneğinde davranış eskisiyle aynı: `pitch_q = acc_q`, ardından aynı örnekte jiroskop ve
   tümleyen adım. İlk örnek geçerliyse (bütün eski testlerde olduğu gibi) çıktı eskisiyle aynıdır.
4. Var olan iki testin kurulumu değişti (beklenen değerler değişmedi):
   `test_pitch_up_from_gyro_is_positive` ve `test_pitch_is_clamped`, `gyro_only()` ile |a| = 2 g veriyor;
   bu örnek artık pitch referansı vermediği için pitch 0 kalıyordu. İkisinin başına
   `feed(FLAT, 1, false)` (pitch sıfır noktası) eklendi. Bu, C1 kararının doğrudan sonucu.

Yeni testler (`host_tests/test_aim_tracker.c`):

- `test_pitch_ref_waits_for_valid_sample`: 20 örnek |a| ≈ 1.5 g (a_x = 500 mg, ivme açısı ~19.5°) ve
  w_z = −30 °/s, ardından 3 s düz durgun el. Pitch her örnekte 0; yaw +3.0° (yaw değişmedi). Eski kod: −3,
  sonra ~−19.5°.
- `test_pitch_ref_skips_saturated_first_sample`: doymuş ve 30° eğik ilk örnekler → donar, pitch 0;
  sakinleşip 3 s düz → pitch 0. Eski kod: −297.
- `test_pitch_ref_from_first_valid_tilted_sample`: kapının hemen dışı (|a| = 1 g + kapı + 50 mg) 50 örnek
  referans vermez; ardından 30° eğik durgun → pitch 0 (referans burası); düzleşince −30° ± 0.5°.
  Eski kod: 296.
- `test_freeze_right_after_pitch_ref_holds_zero`: 10 hareketli örnek, 1 geçerli eğik örnek, sonra pencere
  açık → donuk, pitch 0 (geriye bakış referans öncesine düşse de). Eski kod: 1.

Eski kodla: yeni 4 testin 4'ü de düştü (26 test, 4 hata); düzeltmeden sonra 26/26 geçti.

### Doğrulama

| Komut | Sonuç |
|---|---|
| `cmake --build build_host` | uyarısız, çıkış 0 |
| `ctest --test-dir build_host --output-on-failure` | 12/12 geçti (`test_aim_tracker` 26/26) |
| `cmake --build build_werror` (`-DCMAKE_C_FLAGS=-Werror`) | uyarısız, çıkış 0 |
| `ctest --test-dir build_werror` | 12/12 geçti |
| `powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 build` | "Project build complete", çıkış 0 |

Python testleri çalıştırılmadı (`tools/` değişmedi, bölüm 3 plan 4).

Açık sorular: yok.

## 5. İnceleme – Claude (reviewer)

### Tur 1
Test: `cmake --build build_host` + `ctest --test-dir build_host --output-on-failure` → 12/12 geçti
(test_aim_tracker 22/22); `cmake --build build_werror` → uyarısız. Ek deneme (karalama alanında
kopya, depoya dokunulmadı): lookback kapatılınca ya da çözülürken `s_cur = s_held` kaldırılınca
yalnızca `test_window_freezes_with_lookback` düşüyor; üç uçtan uca hareket testi ikisinde de geçiyor.

- C1 | ÖNEMLİ | firmware/components/core/aim_tracker.c:161-166 | Pitch sıfır noktası (`s_pitch_ref_q`) reset sonrası ilk örneğin ivme açısından, `acc_ok` ve `saturated` bakılmadan alınıyor. RUN'a giriş anında el hareket ediyorsa (açılış yolu; kalibrasyon dönüşünde el zaten durgun) doğrusal ivme bu tek örnekte onlarca derecelik hata verebilir (ör. a_x'te 500 mg ≈ 30°). Tümleyen filtre `s_cur`'u gerçek mutlak açıya çektiği için çıktı = gerçek − yanlış_ref olur ve kalıcı bir pitch kayması kalır; bir sonraki `aim_reset()`'e kadar düzelmez. Tek örneğin gürültüsü de sıfır noktasına doğrudan girer. | Pitch referansını ilk `acc_ok && !saturated` örnekte al (o zamana kadar pitch çıktısı 0, jiroskop toplamı referansla birlikte başlasın) ya da ilk birkaç geçerli örneğin ortalamasını al. Yaw referansı ilk örnekte kalabilir. Bunu sınayan bir test ekle: ilk örnek |a| = 1.5 g / doymuş, ardından düz durgun el → pitch 0'a döner.
- C2 | KÜÇÜK | firmware/components/core/aim_tracker.c:198 ve :150-151 | İç pitch mutlak ±90°'ye sınırlanıyor, çıktı ise referansa göre göreli. Eğik başlanınca (ör. ref = +30°) yukarı yönde en fazla +60°, aşağıda −90° (göreli sınır) alınabiliyor; aralık asimetrik. MVP'de bilek yaklaşık düz başladığı için pratik etkisi küçük. | Davranışı `aim_tracker.h`'te belge olarak yaz ya da bir test ile sabitle; ekipçe karar (bölüm 8'e aday).
- C3 | KÜÇÜK | firmware/components/core/aim_tracker.c:74-85, include/aim_tracker.h:63-65 | `aim_atan2_ddeg` dışa açık ama girdi aralığı yalnızca `.c` yorumunda (`~16 000`). `ay * ATAN_Q10_ONE` |y| > ~2 097 151'de taşar; `abs32(INT32_MIN)` tanımsız davranış. | Başlıktaki yoruma "|x|, |y| ≤ 2 000 000 (mg ölçeğinde kullanılır)" gibi bir ön koşul ekle; istenirse hesabı `int64_t` ile yap.
- C4 | KÜÇÜK | firmware/components/core/include/app_config.h:111, :105-106 | Yeni sabitlerin güvenli aralığı derleme zamanında denetlenmiyor: `PD_AIM_ACC_GATE_MG >= 1000` olursa `aim_tracker.c:101`'deki `(MG_PER_G - PD_AIM_ACC_GATE_MG)` negatif olur ve `uint32_t`'ye dönüşünce kapı her zaman kapalı kalır; `PD_AIM_CALM_TICKS == 0` olursa donma aynı örnekte çözülür ve `frozen` hiç bildirilmez. | Var olan `#error` kontrollerinin yanına `PD_AIM_ACC_GATE_MG < 1000` ve `PD_AIM_CALM_TICKS >= 1` ekle.
- C5 | KÜÇÜK | host_tests/test_aim_tracker.c:296-336 | Uçtan uca testler (`run_gesture_keeps_aim`) lookback'i ve çözülürken eski yöne dönmeyi kanıtlamıyor: ikisi de kapatıldığında testler yine geçiyor (yukarıdaki deneme). Bu davranışları yalnızca `test_window_freezes_with_lookback` sınıyor. | Eşiğin altında yavaş başlayan bir dönüş (ör. sig_pulse ile `w_z`'de eşiğe yaklaşan bir ön dönüş, ardından hareket) içeren bir uçtan uca senaryo ekle ya da toleransı daralt. Yorumdaki "nişan hareket öncesindeki yerinde" iddiasını lookback olmadan da sağlandığını not et.
- C6 | KÜÇÜK | host_tests/test_aim_tracker.c:144 | İvme kapısı testi |a| = 10 g veriyor; ±8 g ölçekte bu değer gerçekte doymuş örnek olur (`saturated` bayrağı da gelir). Kapının asıl sınırı (1 g ± `PD_AIM_ACC_GATE_MG`) sınanmıyor. | Kapının hemen içi/dışı ile sınır testi yaz (ör. |a| = 1000 + GATE ve 1000 + GATE + 1 mg'ye karşılık gelen vektörler).

## 7. Karar ve düzeltmeler

| Bulgu | Yönetici kararı | Uygulayıcı yanıtı |
|---|---|---|
| C1 | DÜZELT: pitch referansı reset sonrası ilk **geçerli** örnekte alınsın (ivme kapısından geçen ve doymamış örnek; mevcut `PD_AIM_ACC_GATE_MG` kullanılır). Geçerli örnek gelene kadar pitch çıktısı 0 kalır. Hareketli başlangıcı sınayan test eklensin | DÜZELTİLDİ: `s_has_pitch_ref` eklendi; pitch referansı donuk olmayan yoldaki ilk `acc_ok && !saturated` örnekte alınır, o zamana kadar pitch toplanmaz ve çıktı 0; referans anında halka tampondaki pitch değerleri referansa eşitlenir (geriye bakış 0 tutsun). Yaw değişmedi. 4 yeni test (hareketli 1.5 g başlangıç, doymuş başlangıç, kapı dışı → ilk geçerli eğik örnek, referanstan hemen sonra donma); `gyro_only` kullanan 2 pitch testinin başına `feed(FLAT, 1, false)` eklendi. Ayrıntı bölüm 4 |
| C2–C6 | KÜÇÜK: HIZLI seviyede düzeltilmez, bölüm 8'e not | — |

## 8. Ekip onayı bekleyen kararlar

- **Not (KÜÇÜK bulgular, düzeltilmedi):** C2 iç pitch mutlak ±90°'ye sınırlanıyor ama çıktı göreli;
  bilek eğik başlarsa nişan aralığı asimetrik (ekip kararı gerekli). C3 `aim_atan2_ddeg` girdi aralığı
  başlıkta yazmıyor, büyük `y`'de taşma, `INT32_MIN`'de `abs32` UB. C4 eksik derleme kontrolleri:
  `PD_AIM_ACC_GATE_MG < 1000`, `PD_AIM_CALM_TICKS >= 1`. C5 uçtan uca testler geriye bakışı
  kanıtlamıyor. C6 ivme kapısı testi kapının sınırını (1 g ± kapı) sınamıyor.
- **Doğrulanmadı (kart gerekli):** sensör yalnızca X ekseni çevresinde ters takılırsa tek
  `PD_AIM_PITCH_SIGN` yetmeyebilir (D2).

- `app_config.h`: var olan "süreler 5 ms'nin katı" kontrolüne `PD_AIM_CALM_MS` ve
  `PD_AIM_LOOKBACK_MS` eklendi (paylaşılan dosyada var olan satır değişti; yalnızca genişletme).

## 9. Sonuç

- İlk doğrulama (kullanıcının kodu, düzeltme öncesi, yönetici):
  - `cmake --build build_host` + `ctest --test-dir build_host` → 12/12 geçti (`test_aim_tracker` dahil)
  - `-Werror`: `cmake -S host_tests -B build_werror ... -DCMAKE_C_FLAGS=-Werror` + `cmake --build build_werror` → uyarısız, çıkış 0
  - `tools\idf.ps1 build` → çıkış 0, `aim_tracker.c` derlendi, uyarı yok
- Son doğrulama (C1 düzeltmesinden sonra, yönetici):
  - `ctest --test-dir build_host` → 12/12 geçti; `test_aim_tracker` 26 test, 0 hata
  - `cmake --build build_werror` (-Werror) → uyarısız, çıkış 0
  - `tools\idf.ps1 build` → çıkış 0, "Project build complete", uyarı yok
  - Var olan iki teste (`test_pitch_up_from_gyro_is_positive`, `test_pitch_is_clamped`) yalnızca başa `feed(FLAT, 1, false);` eklendi; beklenen değerler aynı (yönetici kontrol etti). Kullanıcı (Ece Akın) onayladı, 2026-12-08; genişletilen "5 ms'nin katı" kontrolü de kullanıcı onayıyla kaldı.
- Commit: `core: aim_tracker + 26 test` (2026-12-08). `AGENTS.md` "Şu anki durum" güncellendi.
- Özet:

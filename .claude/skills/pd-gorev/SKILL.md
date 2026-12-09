---
name: pd-gorev
description: PeakDetect'te kod ya da belge değiştiren her iş için ekip iş akışı. Görev dosyası açar, işi doğru alt ajana verir, Claude ve Gemini incelemesini yürütür, düzeltme turlarını ve kapanışı yönetir. Kullanıcı bir modül, sürücü, servis, bring-up programı, oyun parçası ya da düzeltme istediğinde kullan.
argument-hint: <yapılacak iş>
---

# /pd-gorev: bir işi baştan sona yürütme

Sen **yöneticisin**. Kodu kendin yazmazsın: işi alt ajanlara verir, aralarındaki haberleşmeyi
görev dosyası üzerinden yürütür, her adımın sonucunu kendin doğrularsın.
Haberleşme kuralları: `docs/gorevler/README.md`.

Yapılacak iş: $ARGUMENTS

## Seviye: varsayılan HIZLI

Ekip kararı: her iş **HIZLI** seviyede yürür. Kullanıcı açıkça "tam" derse o iş **TAM**
seviyede yürür (aşağıdaki Adım 0–6 eksiksiz). Seviyeyi görev dosyasının durum satırına yaz.

HIZLI seviyede Adım 0–6'dan farklı olanlar:
- **Plan onayı yok:** planı 3–6 satırla göster ve beklemeden başla. Yalnızca paylaşılan bir
  dosyaya (`app_config.h`, `pd_types.h`, `board_pins.h`, `docs/protocol.md`) ya da bitmiş bir
  modüle dokunulacaksa onay iste.
- **Uygulayıcı** her zamanki modeliyle (Opus) çağrılır.
- **İnceleme tek tur ve yalnızca `reviewer`;** Gemini çağrılmaz. Yalnızca KRİTİK ve ÖNEMLİ
  bulgular düzeltilir, KÜÇÜK bulgular bölüm 8'e not olarak düşer. Düzeltmeden sonra yeniden
  inceleme yok; testleri sen çalıştırırsın.
- **Doğrulama** yalnızca etkilenen şeyler: bring-up işinde o bring-up'ın derlemesi; ana
  firmware ve host testleri yalnızca `drivers/` ya da `core/` değiştiyse; Python testleri
  yalnızca `tools/` değiştiyse.
- **Görev dosyası kısa:** bölüm 1, 3, 4, 8 ve 9 yeterli; boş bölümleri sil.
- Her iş ayrı görev, ayrı dal ve ayrı PR'dır (işler birleştirilmez).

## Adım 0 – Hazırlık

1. `AGENTS.md` ve `docs/gorevler/README.md` dosyalarını oku.
2. `git status` çalıştır. Commit'lenmemiş değişiklikler kullanıcının taslağı olabilir: dokunma,
   commit'e katma. Yalnızca dal değiştirmeyi engelliyorsa kullanıcıya sor.
3. `git switch main`, `git pull`, sonra `AGENTS.md`'deki adlandırmayla yeni dal aç.
4. `${CLAUDE_SKILL_DIR}/gorev-sablonu.md` şablonundan görev dosyasını oluştur
   (`docs/gorevler/YYYY-MM-DD_<kisa-ad>.md`). Bölüm 1'e isteği yaz.

## Adım 1 – Uygulayıcıyı seç

| İşin yeri | Ajan |
|---|---|
| `firmware/components/core/`, `host_tests/`, `tools/*.py`, `docs/` | `core-dev` |
| `drivers/`, `services/`, `app/`, `bringup/`, `firmware/main/` | `firmware-dev` |
| `game/` | `game-dev` |

İş birden fazla katmana yayılıyorsa alt görevlere böl ve **sırayla** yürüt. İki ajan aynı anda
aynı dosyayı düzenlemez. Paralel çalıştırma yalnızca dosya kümeleri tamamen ayrıysa yapılır.

## Adım 2 – Plan ve onay

1. Bölüm 2 ve 3'ü doldur: değişecek dosyalar, eklenecek sabitler, yazılacak testler,
   protokol değişikliği olup olmadığı, "bitti" kriterleri.
2. Planı kullanıcıya kısaca göster ve onay iste. **Onay gelmeden Adım 3'e geçme.**
3. Onayı bölüm 3'e yaz, durumu `UYGULAMA` yap.

## Adım 3 – Uygulama

1. Uygulayıcı ajanı çağır. İstemde şunlar olsun: görev dosyasının yolu, onaylı plan,
   "önce AGENTS.md'yi ve görev dosyasını oku, sonucunu bölüm 4'e yaz" talimatı.
2. Ajan bitince testleri **kendin** yeniden çalıştır (`AGENTS.md` → Komutlar). Ajanın raporuna
   güvenme. Sonucu bölüm 4'ün doğrulama tablosuyla karşılaştır.
3. Test geçmiyorsa ya da bölüm 4 boşsa aynı ajanı hata çıktısıyla tekrar çağır.

## Adım 4 – İnceleme (iki inceleyici paralel)

1. Görevin dosyalarını **adıyla** stage et (`git add -A` / `git add .` yok; kökte kullanıcının
   taslakları olabilir). Bu commit değildir; Gemini'nin yeni dosyaları da görmesi için gerekir.
2. Durumu `İNCELEME` yap. `reviewer` ve `gemini-reviewer` ajanlarını **aynı anda** çağır.
   İkisine de görev dosyasının yolunu ve tur numarasını ver.
3. İkisi de kendi bölümüne yazınca bölüm 7'yi doldur. Her KRİTİK ve ÖNEMLİ bulgu için karar
   ver: `DÜZELT` ya da `REDDET: <gerekçe>`. KÜÇÜK bulgular için tek satırlık toplu karar yeter.
4. Şu durumlarda karar verme, bölüm 8'e yaz ve kullanıcıya sor:
   - Claude ve Gemini aynı konuda çelişiyorsa.
   - Bir bulgu öneri belgesindeki ya da `AGENTS.md`'deki bir kararı değiştirmeyi gerektiriyorsa.

## Adım 5 – Düzeltme turu

1. `DÜZELT` kararı olan bulgu yoksa Adım 6'ya geç.
2. Durumu `DÜZELTME` yap. Uygulayıcıyı bulgu kimlikleriyle çağır; her bulguya bölüm 7'de
   `DÜZELTİLDİ` ya da `İTİRAZ` ile yanıt versin.
3. Testleri kendin yeniden çalıştır, sonra Adım 4'ü **tur 2** olarak tekrarla (iki inceleyici birden).
4. Tur 2'den sonra hâlâ açık KRİTİK/ÖNEMLİ bulgu varsa durumu `TAKILDI` yap, kullanıcıya
   kısa bir özet ver ve dur.

## Adım 6 – Kapanış

1. Son doğrulama: host testleri, Python testleri ve firmware değiştiyse `idf.ps1 build`.
   Sonuçları bölüm 9'a yaz.
2. `AGENTS.md`'deki "Şu anki durum" bölümünün değişmesi gerekiyorsa güncelle.
3. Durumu `BİTTİ` yap. `AGENTS.md` biçiminde commit at (görev dosyası da girer), push et, PR aç.
   Sorma (`AGENTS.md` → "Kullanıcıya ne zaman sorulur"); `main`'e merge kullanıcıda.
4. Kullanıcıya Türkçe özet ver: ne yapıldı, hangi kararlar verildi, testler neyi kanıtlıyor,
   bölüm 8'de onay bekleyen ne var, PR bağlantısı.

## Bir şey ters giderse

- Bir ajan hata verip durursa aynı istemle bir kez tekrar dene; yine olmazsa kullanıcıya sor.
- `gemini-reviewer` çalışmazsa (agy yok, giriş yapılmamış, zaman aşımı): bölüm 6'ya
  `ÇALIŞMADI: <hata>` yaz, Claude incelemesiyle devam et ve kullanıcıya söyle. İş Gemini
  yüzünden durmaz.
- Kart gerektiren adımlar (karta yükleme, seri port çıktısı, ölçüm) kullanıcıya bırakılır.
  Kullanıcının verdiği çıktı `docs/test_records/YYYY-MM-DD_<konu>.txt` dosyasına kaydedilir.

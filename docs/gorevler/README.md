# Görev dosyaları: ajanlar arası haberleşme

Ajanlar birbirine doğrudan mesaj atmaz. Her iş için bir **görev dosyası** açılır; Claude'un
ajanları da Gemini de bu dosyayı okur ve kendi bölümüne yazar. Dosya dalla birlikte commit'lenir:

- İşi kim, neden, nasıl yaptı kalıcı olarak kalır; oturum kapansa da bilgi kaybolmaz.
- Ekipten başka biri (ya da yeni bir Claude oturumu) kaldığı yerden devam edebilir.
- Rapordaki "geliştirme süreci" ve "test" bölümleri için hazır kanıt olur.

İşi yürüten ana oturum **yönetici**dir. Kodu yönetici yazmaz; `/pd-gorev` becerisini izler
(`.claude/skills/pd-gorev/SKILL.md`).

## Dosya

- Yer: `docs/gorevler/YYYY-MM-DD_<kisa-ad>.md`. Kısa ad dal adıyla aynıdır, `/` yerine `-`
  (ör. dal `core/aim_tracker` → `2026-12-09_core-aim_tracker.md`).
- Şablon: `.claude/skills/pd-gorev/gorev-sablonu.md`

## Kim hangi bölüme yazar

| Bölüm | Yazan |
|---|---|
| Durum satırı, 1 İstek, 2 Kapsam, 3 Plan | Yönetici |
| 4 Uygulama | Uygulayıcı ajan (`core-dev`, `firmware-dev` ya da `game-dev`) |
| 5 İnceleme – Claude | `reviewer` |
| 6 İnceleme – Gemini | `gemini-reviewer` (Gemini'nin çıktısını aynen aktarır) |
| 7 Karar ve düzeltmeler | Karar sütunu yönetici, yanıt sütunu uygulayıcı |
| 8 Ekip onayı bekleyen kararlar | Herkes ekleyebilir |
| 9 Sonuç | Yönetici |

## Kurallar

1. Her ajan işe başlamadan `AGENTS.md`'yi ve görev dosyasının **tamamını** okur.
2. Herkes yalnızca kendi bölümüne yazar. Başkasının yazdığını silmez ve değiştirmez; ekleme yapar.
3. Bulgu kimlikleri: Claude `C1, C2, …`, Gemini `G1, G2, …`. Numara turlar boyunca devam eder
   (2. turdaki ilk Claude bulgusu, 1. turda C4'e kadar gelindiyse C5 olur).
4. Önem dereceleri:
   - **KRİTİK**: yanlış çalışır, derlenmez, test kırılır ya da `AGENTS.md` kuralı çiğnenir.
   - **ÖNEMLİ**: eksik test, ele alınmamış kenar durum, belgeyle uyumsuzluk.
   - **KÜÇÜK**: isim, yorum, biçim.
5. Uygulayıcı her bulguya kimliğiyle yanıt verir: `DÜZELTİLDİ: <nasıl>` ya da `İTİRAZ: <gerekçe>`.
6. En fazla **2 inceleme turu** yapılır. Sonra hâlâ açık KRİTİK/ÖNEMLİ bulgu varsa ya da Claude
   ile Gemini aynı konuda çelişiyorsa durum `TAKILDI` olur ve karar ekibe kalır.
7. Test sonuçları "komut → sonuç" biçiminde yazılır (ör. `ctest --test-dir build_host` → 12/12 geçti).
   "Çalışıyor olmalı" gibi tahmin yazılmaz.
8. Öneri belgesinde net olmayan her yeni karar bölüm 8'e girer. Ekip onaylamadan `main`'e birleştirilmez.
9. Durum değerleri sırayla: `PLAN → UYGULAMA → İNCELEME → DÜZELTME → BİTTİ` (ya da `TAKILDI`).

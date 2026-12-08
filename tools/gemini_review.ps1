<#
 gemini_review.ps1 - Bir değişikliği Gemini'ye (agy) bağımsız olarak inceletir.

 Değişikliği (main'e göre, stage edilmiş haliyle), AGENTS.md'yi ve görev dosyasını geçici bir
 klasöre kopyalar ve agy'yi O KLASÖRDE çalıştırır. agy çalıştığı klasörde sormadan dosya
 yazabildiği için depodan uzak tutulur.

 Kullanım (depo kökünden; önce değişiklikler "git add -A" ile stage edilmiş olmalı):
   powershell -NoProfile -ExecutionPolicy Bypass -File tools\gemini_review.ps1 -Task docs\gorevler\<dosya>.md -Round 1

 Model: PD_GEMINI_MODEL ortam değişkeni (her bilgisayarda bir kez):
   agy models                                  # adları listeler
   setx PD_GEMINI_MODEL "<listedeki Pro modelinin tam adı>"
 Tanımlı değilse agy'nin varsayılan modeli kullanılır.
#>
param(
    [Parameter(Mandatory = $true)][string]$Task,  # görev dosyası (depo köküne göre)
    [int]$Round = 1,                              # inceleme turu
    [string]$Base = 'main'                        # karşılaştırılacak dal
)

# agy'nin Türkçe çıktısı bozulmasın
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$repo = (git rev-parse --show-toplevel).Trim()
if (-not $repo) { Write-Host 'HATA: git deposu bulunamadı.'; exit 2 }

$taskPath = Join-Path $repo $Task
if (-not (Test-Path $taskPath)) { Write-Host "HATA: görev dosyası yok: $taskPath"; exit 2 }

if (-not (Get-Command agy -ErrorAction SilentlyContinue)) {
    Write-Host 'HATA: agy bulunamadı (Antigravity CLI kurulu ve PATH üzerinde olmalı).'
    exit 2
}

# Geçici çalışma klasörü
$work = Join-Path $env:TEMP ('pd-review-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Path $work | Out-Null

# Diff'i git doğrudan dosyaya yazsın (Türkçe karakterler bozulmasın)
$diffFile = Join-Path $work 'diff.txt'
git -C $repo diff --cached --output=$diffFile $Base
if (-not (Test-Path $diffFile) -or (Get-Item $diffFile).Length -eq 0) {
    Write-Host "HATA: '$Base' dalına göre stage edilmiş değişiklik yok. Önce: git add -A"
    exit 2
}
Copy-Item (Join-Path $repo 'AGENTS.md') (Join-Path $work 'AGENTS.md')
Copy-Item $taskPath (Join-Path $work 'gorev.md')

$prompt = @"
Bu klasörde üç dosya var: diff.txt (incelenecek kod değişikliği), AGENTS.md (proje kuralları),
gorev.md (görevin amacı, planı ve önceki inceleme turları). Bu inceleme turu: $Round.

Değişikliği bağımsız bir kıdemli gömülü sistemler mühendisi gibi incele. Bak:
1) Doğruluk: mantık hatası, taşma, işaret/birim hatası, sınır değerleri.
2) AGENTS.md kurallarına aykırılık.
3) Eksik ya da zayıf testler.
4) Gömülü riskler (ISR, zamanlama, volatile, register ayarları).

Hiçbir dosyayı değiştirme ve komut çalıştırma; yalnızca yanıt yaz. Türkçe yaz.
Her bulgu tek satır olsun:
G<n> | KRİTİK/ÖNEMLİ/KÜÇÜK | dosya:satır | sorun | öneri
KRİTİK: yanlış çalışır, derlenmez ya da kural çiğnenir. ÖNEMLİ: eksik test, kenar durum.
KÜÇÜK: isim, yorum, biçim. Bulgu yoksa yalnızca BULGU YOK yaz. Emin olmadığın şeyi bulgu yapma.
"@

$agyArgs = @()
if ($env:PD_GEMINI_MODEL) { $agyArgs += @('--model', $env:PD_GEMINI_MODEL) }
$agyArgs += @('-p', $prompt)

Push-Location $work
try {
    & agy @agyArgs
    $code = $LASTEXITCODE
} finally {
    Pop-Location
}
exit $code

<#
 idf.ps1 - idf.py'ı, ESP-IDF ortamını yalnızca bu sürece yükleyerek çalıştırır.

 Neden: Host testleri normal PowerShell'de gcc ile derlenir. ESP-IDF ortamı aynı terminale
 yüklenirse cmake ESP32 derleyicisini seçer ve host testleri bozulur. Bu betik ortamı ayrı bir
 süreçte yükler; çağıran terminal temiz kalır.

 Kullanım (depo kökünden):
   powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 build
   powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -p COM5 flash

 Bring-up projeleri (bringup/<ad>/) -C ile seçilir; yol depo köküne göredir:
   powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\blink_idf build
   powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 -C bringup\blink_idf -p COM9 flash
 -C ya da --project-dir verilirse betik depo kökünde çalışır; verilmezse firmware/ klasöründe.
 Bitişik yazım da tanınır: -Cbringup\blink_idf (büyük harf C; algılama büyük/küçük harf duyarlı).

 Her bilgisayarda bir kez, ESP-IDF ortamını başlatan betiğin yolu kaydedilir:
   1) ESP-IDF yeni kurucuyla (EIM) kurulduysa başlatma betiği şöyledir:
        C:\Espressif\tools\Microsoft.v5.5.6.PowerShell_profile.ps1
      Bulmak için:  Get-ChildItem C:\Espressif\tools -Filter *.ps1
      (esp-idf klasöründeki export.ps1 bu kurulumda ÇALIŞMAZ: Python ortamını bulamaz.)
   2) Eski kurucuyla kurulduysa ESP-IDF klasöründeki export.ps1 kullanılır.
   3) Normal PowerShell'de:  setx PD_IDF_EXPORT "<betiğin tam yolu>"
   4) Terminali kapatıp yeniden açın. Deneme (depo kökünde):
        powershell -NoProfile -ExecutionPolicy Bypass -File tools\idf.ps1 --version
#>

$export = $env:PD_IDF_EXPORT
if (-not $export -or -not (Test-Path $export)) {
    Write-Host "PD_IDF_EXPORT tanımlı değil ya da dosya bulunamadı: '$export'"
    Write-Host "Başlatma betiğini arayın: Get-ChildItem C:\Espressif\tools -Filter *.ps1"
    Write-Host "Sonra: setx PD_IDF_EXPORT '<betiğin tam yolu>' ve terminali yeniden açın."
    exit 2
}

# ESP-IDF ortamını bu sürece yükle (çıktısı gizlenir)
. $export | Out-Null

# Proje klasörü: -C / --project-dir verildiyse yol depo köküne göre çözülsün diye depo kökünde,
# verilmediyse eskisi gibi firmware/ klasöründe çalış. Tanınan biçimler: "-C <yol>", bitişik "-C<yol>",
# "--project-dir <yol>", "--project-dir=<yol>". -clike büyük/küçük harf duyarlıdır; "-C*" kalıbı yalnızca
# tek tireden sonra büyük C ile başlayan argümanı yakalar ("--" ile başlayanları yakalamaz).
$projeVerildi = [bool]($args | Where-Object {
    ("$_" -clike '-C*') -or ("$_" -ceq '--project-dir') -or ("$_" -clike '--project-dir=*')
})
if ($projeVerildi) {
    Set-Location (Join-Path $PSScriptRoot '..')
} else {
    Set-Location (Join-Path $PSScriptRoot '..\firmware')
}
idf.py @args
exit $LASTEXITCODE

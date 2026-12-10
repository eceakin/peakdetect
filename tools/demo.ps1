<#
 demo.ps1 - ana firmware'in DEMO (teslim) derlemesi: STAT satırı kapalı.

 Geliştirme derlemesinden ayrı bir klasörde (firmware\build_demo) ve ayrı ayar dosyasıyla
 (firmware\build_demo\sdkconfig) derler; geliştirme derlemesine dokunmaz.
 Ayarlar: firmware\sdkconfig.defaults + firmware\sdkconfig.demo

 Kullanım (depo kökünden, normal PowerShell):
   powershell -NoProfile -ExecutionPolicy Bypass -File tools\demo.ps1 build
   powershell -NoProfile -ExecutionPolicy Bypass -File tools\demo.ps1 -p COM9 flash
#>
& "$PSScriptRoot\idf.ps1" -B build_demo -D "SDKCONFIG=build_demo/sdkconfig" -D "SDKCONFIG_DEFAULTS=sdkconfig.defaults;sdkconfig.demo" @args
exit $LASTEXITCODE

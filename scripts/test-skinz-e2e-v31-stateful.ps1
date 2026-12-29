param([ValidateSet('DryRun')][string]$Mode='DryRun')
$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
if ((git branch --show-current) -ne 'redesign') { throw 'Falscher Git-Branch.' }
$moduleDir='C:\nvm4w\nodejs\node_modules\@playwright\cli\node_modules'
if (-not (Test-Path "$moduleDir\playwright")) { throw 'Playwright-Modul nicht gefunden.' }
$env:NODE_PATH=$moduleDir
$port=5173
$existing=Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
if ($existing) { throw 'Port 5173 belegt. Bitte vorhandenen Server beenden, kein fremder Prozess wird beendet.' }
$server=$null
try {
  Write-Host 'SKINZ V3.1 STATEFUL MOCK - LOCAL ONLY' -ForegroundColor Cyan
  $server=Start-Process -FilePath 'cmd.exe' -ArgumentList @('/c','npm run dev -- --host 127.0.0.1 --port 5173 --strictPort') -PassThru -WindowStyle Hidden
  $ready=$false
  for ($i=0;$i -lt 30;$i++) {
    if ($server.HasExited) { throw 'Vite-Prozess vorzeitig beendet.' }
    Start-Sleep -Seconds 1
    try {
      $r=Invoke-WebRequest 'http://127.0.0.1:5173' -UseBasicParsing -TimeoutSec 2
      if ($r.StatusCode -eq 200) { $ready=$true; break }
    } catch {}
  }
  if (-not $ready) { throw 'Lokaler Server nicht erreichbar.' }
  node scripts/skinz-e2e-v31-stateful.mjs
  if ($LASTEXITCODE -ne 0) { throw 'Stateful E2E fehlgeschlagen; siehe Bericht.' }
  Write-Host 'SKINZ V3.1 STATEFUL MOCK: PASS' -ForegroundColor Green
  Write-Host "Bericht: $env:TEMP\skinz-e2e-v31-stateful\report.html"
} finally {
  if ($server -and -not $server.HasExited) { taskkill.exe /PID $server.Id /T /F | Out-Null }
  Remove-Item Env:NODE_PATH -ErrorAction SilentlyContinue
}

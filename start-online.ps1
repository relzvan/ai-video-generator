# Starts the AI Video Generator on this computer and makes it reachable online
# through a free Cloudflare quick tunnel. Run it with "Jalankan Website.bat".
param([switch]$Test)  # -Test: print the link and exit, leaving everything running

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
$python = Join-Path $root 'backend\.venv\Scripts\python.exe'
$logs = Join-Path $root 'storage\logs'
New-Item -ItemType Directory -Force $logs | Out-Null
$port = 8000

function Say($text, $color = 'Gray') { Write-Host $text -ForegroundColor $color }

Say ''
Say '  AI Video Generator - menyalakan website...' Cyan
Say ''

# Website files (built once).
if (-not (Test-Path (Join-Path $root 'frontend\out\index.html'))) {
    Say '  Menyiapkan tampilan website (sekali saja, 1-2 menit)...'
    Push-Location (Join-Path $root 'frontend'); npm.cmd run build | Out-Null; Pop-Location
}

# Stop anything left over from a previous run.
Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
    ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
Get-Process cloudflared -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue

# 0. Local AI (Ollama) that plans the scenes. Without it, a simpler rule-based planner is used.
$ollamaUp = $false
try { Invoke-RestMethod 'http://127.0.0.1:11434/api/version' -TimeoutSec 2 | Out-Null; $ollamaUp = $true } catch {}
if (-not $ollamaUp -and (Get-Command ollama -ErrorAction SilentlyContinue)) {
    Start-Process ollama -ArgumentList 'serve' -WindowStyle Hidden
    for ($i = 0; $i -lt 20 -and -not $ollamaUp; $i++) {
        Start-Sleep -Seconds 1
        try { Invoke-RestMethod 'http://127.0.0.1:11434/api/version' -TimeoutSec 2 | Out-Null; $ollamaUp = $true } catch {}
    }
}
if ($ollamaUp) { Say '  [ok] AI lokal (Ollama) siap' Green } else { Say '  [!] AI lokal tidak aktif, adegan disusun dengan aturan sederhana' Yellow }

# 1. Server (API + website + video rendering).
$server = Start-Process -FilePath $python -ArgumentList '-m', 'uvicorn', 'app.main:app', '--port', "$port" `
    -WorkingDirectory (Join-Path $root 'backend') -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput (Join-Path $logs 'server.out.log') -RedirectStandardError (Join-Path $logs 'server.log')
$ok = $false
for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Milliseconds 500
    try { Invoke-RestMethod "http://127.0.0.1:$port/api/health" -TimeoutSec 2 | Out-Null; $ok = $true; break } catch {}
}
if (-not $ok) { Say '  Server gagal menyala. Lihat storage\logs\server.log' Red; exit 1 }
Say '  [ok] Server menyala' Green

# 2. Free public link via Cloudflare quick tunnel.
$tunnelLog = Join-Path $logs 'tunnel.log'
Remove-Item $tunnelLog -ErrorAction SilentlyContinue
$tunnel = Start-Process -FilePath 'cloudflared' -ArgumentList 'tunnel', '--no-autoupdate', '--url', "http://localhost:$port" `
    -WindowStyle Hidden -PassThru -RedirectStandardError $tunnelLog -RedirectStandardOutput (Join-Path $logs 'tunnel.out.log')
$url = $null
for ($i = 0; $i -lt 90 -and -not $url; $i++) {
    Start-Sleep -Seconds 1
    if (Test-Path $tunnelLog) {
        $m = Select-String -Path $tunnelLog -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($m) { $url = $m.Matches[0].Value }
    }
}
if (-not $url) { Say '  Link online gagal dibuat. Cek koneksi internet, lalu coba lagi.' Red; Stop-Process -Id $server.Id -Force; exit 1 }

# Wait until the new link exists in DNS. Ask Cloudflare's resolver directly: asking Windows too early
# makes it cache "not found" and the link would not open on this computer for a while.
$hostName = ([Uri]$url).Host
for ($i = 0; $i -lt 30; $i++) {
    try { Resolve-DnsName $hostName -Server 1.1.1.1 -Type A -DnsOnly -ErrorAction Stop | Out-Null; break } catch { Start-Sleep -Seconds 2 }
}
Start-Sleep -Seconds 3
Say '  [ok] Link online siap' Green

$pw = (Get-Content (Join-Path $root 'backend\.env') | Where-Object { $_ -match '^APP_PASSWORD=' }) -replace '^APP_PASSWORD=', ''
Set-Content -Path (Join-Path $root 'LINK-WEBSITE.txt') -Value $url -Encoding utf8
try { Set-Clipboard -Value $url } catch {}

Say ''
Say '  ============================================================' Cyan
Say "   WEBSITE ONLINE:  $url" Yellow
if ($pw) { Say "   Password      :  $pw" Yellow } else { Say '   Password      :  (tidak ada, langsung bisa dipakai)' Yellow }
Say '  ============================================================' Cyan
Say '   Link sudah disalin (tinggal Ctrl+V) dan disimpan di LINK-WEBSITE.txt'
Say '   Link ini berubah setiap kali website dinyalakan ulang.'
Say ''

if ($Test) { "$url"; exit 0 }

Start-Process $url
Say '  Biarkan jendela ini terbuka selama website dipakai.' White
Read-Host '  Tekan Enter untuk MEMATIKAN website'
Stop-Process -Id $tunnel.Id -Force -ErrorAction SilentlyContinue
Stop-Process -Id $server.Id -Force -ErrorAction SilentlyContinue
Remove-Item (Join-Path $root 'LINK-WEBSITE.txt') -ErrorAction SilentlyContinue
Say '  Website dimatikan.' Green

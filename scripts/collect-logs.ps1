# Copies the Music Deck log to the Downloads folder for a bug report, without your Windows user name.
$ErrorActionPreference = 'Stop'
$log = Join-Path $env:APPDATA 'HotSpot\StreamDock\plugins\com.roi.musicdeck.sdPlugin\musicdeck.log'
if (-not (Test-Path $log)) { throw "No log found: $log" }
$text = [IO.File]::ReadAllText($log)
if ($env:USERNAME) { $text = $text -replace [regex]::Escape($env:USERNAME), '<user>' }
$out = Join-Path $env:USERPROFILE "Downloads\musicdeck-log-$(Get-Date -Format yyyyMMdd-HHmmss).txt"
[IO.File]::WriteAllText($out, $text)
Write-Host "Saved to $out. Read it before you share it."

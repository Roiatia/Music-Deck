# Removes Music Deck only. Keys that used it stay empty in your profiles.
$ErrorActionPreference = 'Stop'
$target = Join-Path $env:APPDATA 'HotSpot\StreamDock\plugins\com.roi.musicdeck.sdPlugin'
if (Get-Process 'fifine Control Deck' -ErrorAction SilentlyContinue) {
  throw 'Quit fifine Control Deck first (right-click its tray icon), then run this again.'
}
if (Test-Path $target) { Remove-Item $target -Recurse -Force; Write-Host "Removed $target" }
else { Write-Host 'Music Deck is not installed.' }

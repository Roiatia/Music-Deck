# Installs the built plugin. Touches only the Music Deck folder.
$ErrorActionPreference = 'Stop'
$name = 'com.roi.musicdeck.sdPlugin'
$source = Join-Path $PSScriptRoot $name # next to this script in a release, in dist in the repository
if (-not (Test-Path $source)) { $source = Join-Path $PSScriptRoot "..\dist\$name" }
$plugins = Join-Path $env:APPDATA 'HotSpot\StreamDock\plugins'
$target = Join-Path $plugins $name

if (-not (Test-Path "$source\manifest.json")) { throw 'The plugin files are missing. Extract the whole zip, or in the repository run: npm run build' }
if (-not (Test-Path $plugins)) { throw "StreamDock plugin folder not found: $plugins" }
if (Get-Process 'fifine Control Deck' -ErrorAction SilentlyContinue) {
  throw 'Quit fifine Control Deck first (right-click its tray icon), then run this again.'
}
if (Test-Path $target) { Remove-Item $target -Recurse -Force }
Copy-Item $source $target -Recurse
Write-Host "Installed to $target. Start fifine Control Deck."

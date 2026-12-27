@echo off
set "here=%~dp0"
if not exist "%here%uninstall.ps1" (
  echo Extract the whole zip first, then run this file from the extracted folder.
) else (
  powershell -NoProfile -ExecutionPolicy Bypass -Command "try { & (Join-Path $env:here 'uninstall.ps1') } catch { Write-Host $_.Exception.Message -ForegroundColor Yellow }"
)
pause

@echo off
REM Thin wrapper — all real logic lives in stop-ebayad.ps1.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0stop-ebayad.ps1" %*

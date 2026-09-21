@echo off
REM Thin wrapper so the script can be double-clicked or run from cmd.exe.
REM All real logic lives in start-ebayad.ps1 — do not duplicate it here.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-ebayad.ps1" %*

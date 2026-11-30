@echo off
title Atharva Homeopathy Clinic System
cd /d "%~dp0"

echo Starting Atharva Homeopathy Clinic System...
powershell -NoProfile -Command ^
  "$running = Test-NetConnection -ComputerName 127.0.0.1 -Port 3456 -InformationLevel Quiet -WarningAction SilentlyContinue;" ^
  "if (-not $running) {" ^
  "  Start-Process -FilePath 'node' -ArgumentList 'server/index.js' -WorkingDirectory '%~dp0' -WindowStyle Minimized;" ^
  "  Start-Sleep -Seconds 2;" ^
  "}" ^
  "Start-Process 'http://localhost:3456'"

echo Opened http://localhost:3456 in your browser.
timeout /t 2 /nobreak >nul

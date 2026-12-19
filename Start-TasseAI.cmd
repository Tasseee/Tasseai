@echo off
setlocal
cd /d "%~dp0"
title Tasse AI - Setup und Start
color 0B
echo.
echo  ================================================
echo                 TASSE AI
echo       Ein-Klick-Setup und lokaler Start
echo  ================================================
echo.
echo  Node.js und Ollama werden geprueft.
echo  Falls noetig, werden sie aktualisiert.
echo  Qwen3 wird direkt als GGUF geladen, geprueft und lokal in Ollama importiert.
echo  Kein Ollama-Registry-Pull und keine Cloud-KI-API.
echo  Electron wird vor dem Fensterstart separat vorbereitet.
echo  Standardstart nutzt kompatibles Software-Rendering gegen schwarze Fenster.
echo.
echo  Bitte dieses Fenster offen lassen.
echo.
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup\Setup-TasseAI.ps1"
set "RC=%ERRORLEVEL%"
if not "%RC%"=="0" (
  echo.
  echo  TASSE AI konnte nicht vollstaendig starten.
  echo  Bitte sende die Logdatei aus %%LOCALAPPDATA%%\TasseAI\logs.
  echo.
  pause
)
endlocal & exit /b %RC%

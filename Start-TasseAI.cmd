@echo off
setlocal EnableExtensions
cd /d "%~dp0"
chcp 65001 >nul
title TASSE AI  //  STARTUP
color 0B
cls

echo.
echo   ========================================================================
echo.
echo      T A S S E   A I
echo      LOCAL AI WORKSTATION  //  WINDOWS 11
echo.
echo      FIRST-RUN SETUP  ^|  VERIFY  ^|  LAUNCH
echo.
echo   ========================================================================
echo.
echo      [01]  System and runtime checks
echo      [02]  Node.js and Ollama, if missing or outdated
echo      [03]  Local Qwen model download and SHA-256 verification
echo      [04]  FFmpeg, FFprobe and Whisper tools
echo      [05]  App dependencies, Electron and final build
echo.
echo      Existing installations are reused. Only missing components download.
echo      The first setup may download several GB, depending on what is present.
echo      Downloads are verified before installation. No cloud LLM API is used.
echo.
echo      Keep this window open while setup is running.
echo.
echo   ------------------------------------------------------------------------
echo      LIVE STATUS  ^|  Full log: %LOCALAPPDATA%\TasseAI\logs
echo   ------------------------------------------------------------------------
echo.

powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup\Setup-TasseAI.ps1"
set "RC=%ERRORLEVEL%"
if not "%RC%"=="0" (
  echo.
  echo   [X] TASSE AI could not finish setup.
  echo       Open the latest log in %LOCALAPPDATA%\TasseAI\logs
  echo.
  pause
)
endlocal & exit /b %RC%

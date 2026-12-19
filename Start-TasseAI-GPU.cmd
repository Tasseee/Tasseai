@echo off
setlocal
cd /d "%~dp0"
title Tasse AI - Hardware Rendering
set "TASSE_ENABLE_UI_GPU=1"
echo.
echo  TASSE AI - Hardware-Rendering
 echo  Diese Variante aktiviert die GPU fuer die Electron-Oberflaeche.
echo  Bei schwarzem Fenster bitte die normale Start-TasseAI.cmd verwenden.
echo.
call "%~dp0Start-TasseAI.cmd"
endlocal

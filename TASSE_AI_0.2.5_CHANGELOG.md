# Tasse AI 0.2.5 – Electron-Startkorrektur (historische Patchnotizen)

## Behebung des endlosen „Downloading Electron binary…“

Electron 42 und neuer lädt die Binärdatei nicht mehr zwingend während `npm install`; der Download kann beim ersten Aufruf des Electron-CLI starten. Tasse AI ruft jetzt `install-electron --no` ausdrücklich nach dem npm-Abhängigkeits-Setup auf. Der Prozess hat zwei Versuche mit jeweils maximal 15 Minuten Zeitlimit und ein separates Protokoll. Danach wird `electron.exe --version` geprüft.

## Behebung bzw. Diagnose des schwarzen Fensters

- Windows-Standardstart nutzt Software-Rendering via `app.disableHardwareAcceleration()`; Ollama/CUDA ist ein separater Prozess und bleibt GPU-beschleunigt.
- Fenster wird erst nach `ready-to-show` eingeblendet.
- `did-fail-load`, `render-process-gone`, Renderer-Konsole und leere React-Root werden erkannt.
- Bei einem Startfehler zeigt das Fenster eine verständliche Diagnose statt leer/schwarz zu bleiben.
- Protokolle liegen in `%APPDATA%\Tasse AI\logs\electron-main.log` und `%LOCALAPPDATA%\TasseAI\logs\electron-install.log`.
- `Start-TasseAI-GPU.cmd` erlaubt einen gesonderten Hardware-Rendering-Test.

## Was nicht behauptet wird

Die Änderungen sind statisch und automatisiert geprüft. Der echte Download und die Anzeige des Electron-Fensters müssen auf Windows 11 verifiziert werden; das kann diese Linux-Testumgebung nicht simulieren.

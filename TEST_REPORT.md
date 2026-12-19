# Tasse AI 0.5.0 Alpha 1 – Testbericht

## GitHub Actions – geprüfter Stand
Pull-Request-Lauf für Commit `37a6e99f36d731979a2b21584d14f3ca7378a4fc` ist erfolgreich:
- **60 Tests bestanden, 0 fehlgeschlagen.**
- npm-Abhängigkeitsinstallation erfolgreich.
- Vite-Renderer-Produktionsbuild erfolgreich.
- Node-Syntaxchecks für Electron-, Script- und Testdateien erfolgreich.

Lauf: https://github.com/Tasseee/Tasseai/actions/runs/50480527499

## Neue gezielte Tests
- Coding-Agent: ein konkreter major-Review-Befund muss einen Vorschlag verwerfen und eine Korrektur auslösen.
- Bestehende Coding-Agent-Tests prüfen Self-Review und den explizit freizugebenden `npm test`-Vorschlag.
- Clip Studio: TikTok-Postpaket muss Dateinamen, Titel, Hashtags und manuelle Upload-Hinweise enthalten.
- Chat-Videojobs bleiben beim Navigieren zwischen App-Bereichen aktiv.
- Chat, Coding Studio und Clip Studio verwenden die gemeinsame Animationsanzeige; Tests prüfen die Statusbindung und Reduced-Motion-Regel.

## Nicht ausgeführt / bekannte Grenzen
- Kein echter Electron-Desktopstart auf Windows 11.
- Kein echter PowerShell-Setup-Smoke-Test auf dem Ziel-PC.
- Kein echter Ollama-Modelllauf / Review-Pass und keine GPU-Performance-Messung auf der GTX 1660 SUPER.
- Kein echter FFmpeg-/FFprobe-/whisper.cpp-End-to-End-Lauf mit einer Videodatei.
- Keine automatische TikTok-Veröffentlichung: Videoexport und Upload sind getrennt; der Nutzer lädt selbst hoch.
- Visuelle Analyse arbeitet mit bis zu 180 zeitgestempelten Bildstichproben; schnelle Ereignisse zwischen Stichproben können fehlen.
- Untertitel-Einbrennen hängt vom `subtitles`-/libass-Filter in der installierten FFmpeg-Version ab.


## Anfängerfreundliche Oberfläche – zusätzliche Tests
Drei neue automatisierte UI-Tests prüfen:
- Geführte Clip-Ansicht als Standard, fünf Clips, Hochformat und versteckte Detailoptionen.
- Geführte Code-Hilfe als Standard, vier Beispielaufgaben und ausgeblendeten Datei-Explorer in der einfachen Ansicht.
- Chat-Hinweise für Videoimport und Code-Hilfe sowie die verständlichen Navigationsnamen.

Pull-Request-CI für Commit `bee821d5b5a949d8614b8450a8ebd3374280f52a` ist erfolgreich: **63 Tests bestanden, 0 fehlgeschlagen**. Vite-Produktionsbuild und Node-Syntaxchecks waren ebenfalls erfolgreich. Lauf: https://github.com/Tasseee/Tasseai/actions/runs/50481116583

# Tasse AI 0.5.0 Alpha 1 – Testbericht

## Automatisierte Prüfung
Der CI-Lauf für den neuen Branch ist noch auszuwerten. Bis zum Abschluss werden keine neuen Testzahlen als bestanden ausgegeben.

Neue gezielte Tests:
- Coding-Agent: ein konkreter major-Review-Befund muss einen Vorschlag verwerfen und eine Korrektur auslösen.
- Bestehende Coding-Agent-Tests müssen den Self-Review-Schritt und den explizit freizugebenden `npm test`-Vorschlag abbilden.
- Clip Studio: TikTok-Postpaket muss Dateinamen, Titel, Hashtags und manuelle Upload-Hinweise enthalten.

## Nicht ausgeführt / bekannte Grenzen
- Kein echter Electron-Desktopstart auf Windows 11.
- Kein echter PowerShell-Setup-Smoke-Test auf dem Ziel-PC.
- Kein echter Ollama-Modelllauf / Review-Pass und keine GPU-Performance-Messung auf der GTX 1660 SUPER.
- Kein echter FFmpeg-/FFprobe-/whisper.cpp-End-to-End-Lauf mit einer Videodatei.
- Keine automatische TikTok-Veröffentlichung: Videoexport und Upload sind getrennt; der Nutzer lädt selbst hoch.
- Visuelle Analyse arbeitet mit bis zu 180 zeitgestempelten Bildstichproben; schnelle Ereignisse zwischen Stichproben können fehlen.
- Untertitel-Einbrennen hängt vom `subtitles`-/libass-Filter in der installierten FFmpeg-Version ab.

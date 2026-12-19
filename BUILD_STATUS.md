# Build-Status Tasse AI 0.5.0 Alpha 1 Preview

## GitHub Actions
Die 0.5.0-Änderungen wurden auf einem separaten Feature-Branch erstellt. Der ursprüngliche Alpha-2-Stand und `main` bleiben unberührt.
CI-Ergebnisse für diesen Stand werden nach dem Push geprüft und hier ergänzt.

Geplante CI-Schritte:
- Node.js Unit-Tests einschließlich Self-Review-Korrekturschleife und TikTok-Postpaket.
- Vite-Renderer-Produktionsbuild.
- Node-Syntaxchecks für Electron-, Script- und Testdateien.

## Neue Funktionen
- Coding-Agent mit unabhängigem lokalem Diff-Review vor jedem Änderungsvorschlag.
- Konkrete blocker-/major-Befunde führen zu Verwerfen und Korrekturschleife; Restunsicherheit wird angezeigt.
- Test-/Build-Befehle werden vorgeschlagen und müssen vom Nutzer einzeln freigegeben werden.
- Videoimport direkt im normalen Chat.
- Lokale Transcript-/optionale Vision-Analyse und vertikaler MP4-Export.
- TikTok-Postpaket mit MP4, Cover, Beschreibung/Hashtags und manueller Upload-Checkliste.
- Offizielle TikTok-Uploadseite wird geöffnet; keine automatische Veröffentlichung und keine gespeicherten TikTok-Logins.

## Noch nicht auf Windows 11 ausgeführt
- Echter Electron-Desktopstart und PowerShell-Ersteinrichtung.
- Echtes lokales Ollama-Review und GPU-/VRAM-Verhalten auf der GTX 1660 SUPER.
- End-to-End-Test mit FFmpeg, FFprobe, whisper.cpp, Vision-Modell und realer Videodatei.
- TikTok-Upload und Plattformprüfung erfolgen manuell durch den Nutzer.
- Self-Review ist eine zusätzliche Modellkontrolle, keine Garantie für Fehlerfreiheit.

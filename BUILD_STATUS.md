# Build-Status Tasse AI 0.5.0 Alpha 1 Preview

## GitHub Actions – geprüfter Stand
- Pull-Request-CI für Commit `37a6e99f36d731979a2b21584d14f3ca7378a4fc`: **erfolgreich**.
- Automatisierte Tests: **60/60 bestanden**.
- Vite-Renderer-Produktionsbuild: **erfolgreich**.
- Node-Syntaxchecks für Electron-, Script- und Testdateien: **erfolgreich**.
- Lauf: https://github.com/Tasseee/Tasseai/actions/runs/50480527499
- Draft-PR: https://github.com/Tasseee/Tasseai/pull/2
- Alle Änderungen liegen auf `feat/0.5.0-verified-coding-chat-video`; `main` wurde nicht verändert und nichts wurde gemergt.

## Neue Funktionen
- Coding-Agent mit unabhängigem lokalem Diff-Review vor jedem Änderungsvorschlag.
- Konkrete blocker-/major-Befunde führen zum Verwerfen und Korrekturschleifen; Restunsicherheit wird angezeigt.
- Test-/Build-Befehle werden vorgeschlagen und müssen vom Nutzer einzeln freigegeben werden.
- Videoimport direkt im normalen Chat und lokaler Video-/Clipworkflow.
- Lokale Transcript-/optionale Vision-Analyse und vertikaler MP4-Export.
- TikTok-Postpaket mit MP4, Cover, Beschreibung/Hashtags und manueller Upload-Checkliste.
- Offizielle TikTok-Uploadseite wird geöffnet; keine automatische Veröffentlichung und keine gespeicherten TikTok-Logins.
- Animierte Live-Statusanzeige im Chat, Coding Studio und Clip Studio, basierend auf tatsächlichen Ereignissen; reduzierte Bewegung wird respektiert.

## Noch nicht auf Windows 11 ausgeführt
- Echter Electron-Desktopstart und PowerShell-Ersteinrichtung.
- Echtes lokales Ollama-Review und GPU-/VRAM-Verhalten auf der GTX 1660 SUPER.
- End-to-End-Test mit FFmpeg, FFprobe, whisper.cpp, Vision-Modell und realer Videodatei.
- TikTok-Upload und Plattformprüfung erfolgen manuell durch den Nutzer.
- Self-Review ist eine zusätzliche Modellkontrolle, keine Garantie für Fehlerfreiheit.

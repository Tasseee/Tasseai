# Build-Status Tasse AI 0.4.0 Alpha 2 Preview

## GitHub Actions – aktueller Branch-Stand

Vorheriger geprüfter Commit: 408268b40bef9a9901357e4d72606fee5f747d2b

Alpha 2 enthält neue Änderungen; die erneute GitHub-Actions-Prüfung läuft nach dem Commit.

- Automatisierte Node-Tests: **48/48 im vorherigen Stand bestanden; Alpha-2-Tests müssen erneut laufen**.
- npm-Installation der Abhängigkeiten: erfolgreich.
- Vite-Produktionsbuild: erfolgreich.
- Node-Syntaxchecks für Electron-, Script- und Testdateien: erfolgreich.
- Geprüfte GitHub-Actions-Läufe:
  - Push: https://github.com/Tasseee/Tasseai/actions/runs/50472953640
  - Pull Request: https://github.com/Tasseee/Tasseai/actions/runs/50472957344

Der Renderer-Build meldet eine große Monaco-/Editor-Bundle-Datei als Größenwarnung. Der Build selbst ist erfolgreich.

## Noch nicht auf Windows 11 ausgeführt

- Echter Electron-Desktopstart und sichtbare Oberfläche.
- PowerShell-Ersteinrichtung einschließlich Electron-Vorbereitung.
- Ollama-Modelllauf und GPU-/VRAM-Verhalten auf der GTX 1660 SUPER.
- FFmpeg-/FFprobe-Ausführung unter Windows.
- whisper.cpp-Transkription mit einem lokal ausgewählten GGML-Modell.
- Vollständiger Clip-Export mit echter Videodatei und Prüfung von Bild, Ton, Untertiteln und Cover.

## Clip Studio – Alpha-2-Funktionsumfang

- Videoauswahl und Metadatenprüfung über FFprobe.
- Lokale Audioextraktion und whisper.cpp-Transkription.
- Transkriptbasierte Highlight-Bewertung durch ein lokales Ollama-Modell.
- Optionale visuelle Bildstichprobenanalyse über ein lokales Vision-Modell (Standard: bis 180 Frames; kurze Ereignisse zwischen Stichproben können fehlen).
- Zusammenführen und Deduplizieren visueller und transkriptbasierter Kandidaten.
- Optionales Einbrennen der SRT-Untertitel in die MP4; falls FFmpeg den libass-Filter nicht hat, gibt es einen Warnhinweis und die SRT bleibt separat.
- Profile: Universal, Gaming/Minecraft, Podcast/Stream, Reaction und Tutorial/Wissen.
- Manuelle Auswahl der Highlight-Vorschläge und lokaler MP4-Export in 9:16 oder Originalformat.
- Separater Export von Cover-JPG, SRT, Beschreibung/Hashtags und Exportübersicht.
- Keine automatische TikTok-Veröffentlichung.
- Keine kontinuierliche frame-by-frame Bewegungsanalyse; Bildstichproben können schnelle Aktionen übersehen.

## Chat-Dateiexport

- Einzelne Codeblöcke können über den nativen Speicherdialog in unterstützte Dateiformate exportiert werden.
- Sonstige Chat-Antworten werden als Markdown gespeichert.
- Dateigröße ist auf 2 MB begrenzt; ausführbare Dateien und nicht freigegebene Dateitypen werden abgewiesen.

## Sicherheits- und Betriebsgrenzen

- Medienwerkzeuge müssen lokal vorhanden und in Clip Studio ausgewählt werden.
- Es wird nur eine Analyse gleichzeitig ausgeführt.
- Große Videos über 40 GB werden abgewiesen; vor der WAV-Extraktion wird der verfügbare Speicher grob geprüft.
- Temporäre WAV-Dateien werden nach der Transkription entfernt, auch bei Fehler oder Abbruch.
- Keine automatische Veröffentlichung auf Social-Media-Konten.
- Materialrechte und Kampagnenregeln müssen vor dem Upload geprüft werden.


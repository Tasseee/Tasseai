# Build-Status Tasse AI 0.4.0 Alpha Preview

## GitHub Actions – aktueller Branch-Stand

Geprüfter Branch-Commit: 408268b40bef9a9901357e4d72606fee5f747d2b

- Automatisierte Node-Tests: **48/48 bestanden**.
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

## Clip Studio – aktueller Funktionsumfang

- Videoauswahl und Metadatenprüfung über FFprobe.
- Lokale Audioextraktion und whisper.cpp-Transkription.
- Transkriptbasierte Highlight-Bewertung durch ein lokales Ollama-Modell.
- Profile: Universal, Gaming/Minecraft, Podcast/Stream, Reaction und Tutorial/Wissen.
- Manuelle Auswahl der Highlight-Vorschläge und lokaler MP4-Export in 9:16 oder Originalformat.
- Separater Export von Cover-JPG, SRT, Beschreibung/Hashtags und Exportübersicht.
- Keine automatische TikTok-Veröffentlichung.
- Keine visuelle Spielereignis-Erkennung und keine fest eingebrannten Untertitel in dieser Preview.

## Sicherheits- und Betriebsgrenzen

- Medienwerkzeuge müssen lokal vorhanden und in Clip Studio ausgewählt werden.
- Es wird nur eine Analyse gleichzeitig ausgeführt.
- Große Videos über 40 GB werden abgewiesen; vor der WAV-Extraktion wird der verfügbare Speicher grob geprüft.
- Temporäre WAV-Dateien werden nach der Transkription entfernt, auch bei Fehler oder Abbruch.
- Keine automatische Veröffentlichung auf Social-Media-Konten.
- Materialrechte und Kampagnenregeln müssen vor dem Upload geprüft werden.


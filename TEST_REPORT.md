# Tasse AI 0.4.0 Alpha Preview – Testbericht

## Automatisierte Prüfung auf GitHub Actions

Geprüfter Commit: 408268b40bef9a9901357e4d72606fee5f747d2b

- **48 Tests bestanden, 0 fehlgeschlagen.**
- npm-Abhängigkeitsinstallation erfolgreich.
- Vite-Produktionsbuild erfolgreich.
- Node-Syntaxchecks für Electron-Dateien, Skripte und Testdateien erfolgreich.

Läufe:
- Push: https://github.com/Tasseee/Tasseai/actions/runs/50472953640
- Pull Request: https://github.com/Tasseee/Tasseai/actions/runs/50472957344

## Abgedeckte Clip-Studio-Tests

Neun zusätzliche Tests prüfen:
- SRT-Parsing einschließlich Komma-/Punkt-Zeitstempeln.
- Ignorieren ungültiger oder leerer Untertitelblöcke.
- Zeitformatierung.
- Aufteilung langer Transkripte in Analyseabschnitte.
- Begrenzung der Clipdauer, Zeiten, Scores und Hashtags.
- Verwerfen von Zeitstempeln außerhalb des Quellvideos.
- Entfernen stark überlappender Kandidaten.
- Verschieben von Untertitel-Zeitstempeln auf Clip-Beginn.
- Bereinigung ungültiger Dateinamenzeichen.

Die übrigen Tests prüfen weiterhin unter anderem Workspace-Pfadschutz, Dateivorschläge und Undo, Agentenabläufe, lokale Ollama-Modellrouten, Reasoning-Steuerung, Electron-Startprüfungen, Chat-/Gedächtnisspeicherung, Deep-Research-URL-Schutz, Live-Preview und Multi-Agent-Reihenfolge.

## Nicht ausgeführt / bekannte Grenzen

- Kein echter Electron-Desktopstart auf Windows 11.
- Kein echter PowerShell-Setup-Smoke-Test auf dem Ziel-PC.
- Kein echter Ollama-Modelllauf und keine GPU-Performance-Messung auf der GTX 1660 SUPER.
- Kein echter FFmpeg-/FFprobe-/whisper.cpp-End-to-End-Lauf mit einer Videodatei.
- Die Highlight-Erkennung ist in dieser Preview transkriptbasiert und erkennt keine visuellen Ereignisse.
- Untertitel werden separat als SRT exportiert, noch nicht ins Video eingebrannt.
- TikTok-Upload ist nicht implementiert; die Veröffentlichung bleibt manuell.


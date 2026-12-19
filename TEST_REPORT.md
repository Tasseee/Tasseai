# Tasse AI 0.4.0 Alpha 2 Preview – Testbericht

## Automatisierte Prüfung auf GitHub Actions

Vorher geprüfter Commit: 408268b40bef9a9901357e4d72606fee5f747d2b

Die Alpha-2-Änderungen wurden ergänzt; die neuen CI-Ergebnisse werden nach dem nächsten Push dokumentiert.

- **48 Tests bestanden, 0 fehlgeschlagen im vorherigen Stand.** Alpha 2 ergänzt 5 Tests; neuer Gesamtstand erwartet: 56 Tests.
- npm-Abhängigkeitsinstallation erfolgreich.
- Vite-Produktionsbuild erfolgreich.
- Node-Syntaxchecks für Electron-Dateien, Skripte und Testdateien erfolgreich.

Läufe:
- Push: https://github.com/Tasseee/Tasseai/actions/runs/50472953640
- Pull Request: https://github.com/Tasseee/Tasseai/actions/runs/50472957344

## Abgedeckte Clip-Studio-Tests

Elf Clip-Studio-Tests prüfen:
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

## Zusätzliche Alpha-2-Tests

Drei weitere Tests prüfen den sicheren Chat-Dateiexport (zulässige Dateitypen, Größenlimit, bereinigte Dateinamen und tatsächliches Schreiben über einen simulierten Speicherdialog). Zwei Clip-Tests prüfen die Bildstichproben-Intervalle sowie die Umrechnung von Bildereignissen in Video-Zeitstempel und Clipgrenzen. Drei Tests prüfen die Erkennung einzelner HTML-/JavaScript-/TypeScript-Codeblöcke und den Markdown-Fallback.

## Nicht ausgeführt / bekannte Grenzen

- Kein echter Electron-Desktopstart auf Windows 11.
- Kein echter PowerShell-Setup-Smoke-Test auf dem Ziel-PC.
- Kein echter Ollama-Modelllauf und keine GPU-Performance-Messung auf der GTX 1660 SUPER.
- Kein echter FFmpeg-/FFprobe-/whisper.cpp-End-to-End-Lauf mit einer Videodatei.
- Die Bildanalyse arbeitet mit bis zu 180 zeitgestempelten Stichproben, nicht mit kontinuierlicher Bewegungsverfolgung. Schnelle Aktionen zwischen Stichproben können fehlen.
- Das Einbrennen der Untertitel benötigt in der konkreten FFmpeg-Version den `subtitles`-/libass-Filter; ohne ihn bleibt die SRT separat und die App zeigt eine Warnung.
- TikTok-Upload ist nicht implementiert; die Veröffentlichung bleibt manuell.


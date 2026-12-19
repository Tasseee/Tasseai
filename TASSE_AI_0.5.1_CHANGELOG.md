# Tasse AI 0.5.1 Alpha 1

## Einrichtungs-Assistent
- Prüft beim ersten Start Ollama-Verbindung, lokale Modelle, Video-Werkzeuge und Hardware.
- Verlinkt fehlende Komponenten mit den passenden Einstellungs- oder Clip-Seiten.
- Kann in den Einstellungen jederzeit erneut geöffnet werden.
- Installiert keine unbekannten Programme oder EXE-Dateien automatisch.

## Clip-Editor
- Clips können vor dem Export an Start und Ende beschnitten werden.
- Titel, Beschreibung und Hashtags lassen sich bearbeiten.
- Die Export-Pipeline verwendet die angepassten Zeitbereiche und Metadaten.
- Serverseitige Eingabeprüfung begrenzt Clipdauer und Textfelder und verhindert Zeitbereiche außerhalb der Quelldatei.

## Code-Hilfe
- Vier Vorlagen: Website, Mini-Spiel, Portfolio und Dashboard.
- Vorlagen erzeugen zuerst sichere Datei-Vorschläge, nicht direkte Dateischreibvorgänge.
- Jede Datei muss einzeln bestätigt werden; vorhandene Dateien werden übersprungen.
- Zusätzliche Bestätigung vor dem Anwenden eines Änderungsvorschlags.
- Bestehende Backup- und Undo-Mechanik bleibt aktiv.
- Lokaler Projekt-Verlauf mit Aufgaben, Dateiänderungen, Rücknahmen und Vorlagen. Aufgaben können erneut verwendet werden.

## Nicht enthalten
- Kein „Erklär mir das“-Knopf.
- Keine automatische TikTok-Veröffentlichung.
- Keine automatische Installation unbekannter FFmpeg-/Whisper-Programme.
- Keine frei bewegliche Video-Timeline; der Editor ändert Schnittzeiten per Zahlenfeld.

## Tests und noch offene Prüfungen
- Neue Tests prüfen Clip-Metadaten, Schnittzeit-Grenzen, Setup-Assistent, Vorlagen und lokalen Verlauf.
- Windows-11-Desktopstart, GPU-Verhalten sowie reale FFmpeg-/Whisper-Verarbeitung müssen auf dem Ziel-PC ausgeführt werden.

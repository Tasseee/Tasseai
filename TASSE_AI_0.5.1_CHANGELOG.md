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

## Neu: Videoinhalt und Streamer-Kamera
- Das Transkript wird über zeitlich verteilte Abschnitte lokal zusammengefasst und grob kategorisiert (Gaming, Podcast/Stream, Reaction, Tutorial, Vlog oder allgemein).
- Die optionale lokale Bildanalyse prüft bis zu 180 Bildstichproben zusätzlich auf sichtbare Highlights und eine separate Streamer-Webcam/Facecam.
- Eine stabile Kamera-Kachel wird im 9:16-Export als größeres separates Feld unten eingeblendet. Der ursprüngliche kleine Kamerabereich wird mit FFmpeg-Delogo geglättet.
- Wenn Kamera-Erkennung unsicher ist, bleibt das normale Hochformat-Layout. Bei nicht unterstütztem Delogo-Filter wird automatisch ohne Kamera-Neupositionierung exportiert.
- Das automatische Effektprofil passt Kontrast, Sättigung, Schärfe und teilweise Vignette an den Videotyp an. Erweiterte Einstellungen erlauben die Auswahl eines festen Profils oder das Ausschalten des Farbfilters.
- Das TikTok-Postpaket enthält jetzt auch die erkannte Video-Zusammenfassung und Kategorie.

## Grenzen
- Kamera-Erkennung braucht ein installiertes lokales Vision-Modell und kann wegen Bildstichproben kleine oder wechselnde Facecams übersehen.
- Die neue Kamera-Anordnung ist eine automatische Layout-Hilfe, keine vollständige Freistellung oder Motion-Tracking-Lösung.
- Die Effekte sind subtile FFmpeg-Farb-/Schärfe-Filter. Animierte Übergänge, Tracking und automatische Szenenregie sind nicht Teil dieser Alpha.
- Echter Windows-/GPU-/FFmpeg-E2E-Test steht weiterhin aus.


## Bedienungs- und Oberflächen-Polish
- Neue durchsuchbare Schnellnavigation mit **Strg+Umschalt+P**, Pfeiltasten, Enter und Escape.
- Schnellzugriff über die Such-Schaltfläche in der linken Navigation.
- Kompakte Symbol-Seitenleiste auf schmaleren Desktop-Fenstern, um mehr Platz für den Arbeitsbereich zu lassen.
- Die neue Palette berücksichtigt reduzierte Bewegung und hält den Tastaturfokus im Dialog.
- Vision-Modell-Erkennung reagiert auch auf verspätet geladene lokale Modelle (einschließlich Qwen-VL-Namen); eine manuelle Aktivierung/Deaktivierung wird nicht überschrieben.
- Drei zusätzliche Tests decken Schnellnavigation, responsive Seitenleiste und die Synchronisierung der Vision-Modellwahl ab.

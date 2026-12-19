# Tasse AI 0.4.0 Alpha 2 Preview

## Erweiterungen in Alpha 2
- Visuelle Highlight-Erkennung mit einem optionalen lokalen Vision-Modell `qwen2.5vl:3b`. FFmpeg extrahiert zeitgestempelte Schlüsselbilder; das Vision-Modell sucht nach sichtbaren Höhepunkten. Bildstichproben sind begrenzt und können schnelle Aktionen verpassen.
- Transkript- und Bildkandidaten werden zusammen bewertet und dedupliziert.
- Untertitel können beim MP4-Export fest ins Bild eingebrannt werden; eine separate SRT-Datei bleibt zusätzlich erhalten. Ohne FFmpeg-libass-Filter wird der Clip mit Warnung ohne Einblendung ausgegeben.
- Chat-Antworten können direkt als Dateien gespeichert werden. Einzelne erkannte Codeblöcke werden mit passender Erweiterung geschrieben, sonst wird eine Markdown-Datei angeboten.
- Erweiterte Unit-Tests für visuelle Clip-Zeitstempel und sichere Datei-Exporte.

## Neu: Clip Studio
- Neue Clip-Studio-Seite in der Desktop-Navigation.
- Lokale Video-Prüfung über FFprobe.
- Audio-Extraktion und Transkription über FFmpeg und whisper.cpp.
- Transkriptbasierte Highlight-Bewertung über ein lokales Ollama-Modell.
- Profile: Universal, Gaming/Minecraft, Podcast/Stream, Reaction und Tutorial/Wissen.
- Kandidaten werden anhand redaktionellen Potenzials sortiert und stark überlappende Vorschläge werden entfernt.
- Export als 9:16 (1080 × 1920) mit unscharfem Hintergrund oder im Originalformat.
- Jeder Clip erhält ein automatisch extrahiertes Cover, eine passende SRT-Untertiteldatei und eine Beschreibung mit Hashtags.

## Sicherheit und Datenschutz
- Medienprogramme werden als explizite lokale Dateipfade konfiguriert; Prozesse laufen ohne Shell-Interpolation.
- Medienverarbeitung und Highlight-Auswertung verwenden lokale Werkzeuge und lokale Ollama-Modelle.
- Kein automatischer TikTok-Upload. Direct Post ist nicht als verfügbar gekennzeichnet.
- Hinweise zu Materialrechten und Kampagnenregeln werden im Export beigefügt.

## Grenzen
- Die Bildanalyse ist stichprobenbasiert (maximal 180 ausgewählte Frames) und kann schnelle Aktionen zwischen zwei Bildern verpassen; kontinuierliches Action-Tracking ist nicht enthalten.
- Das Vision-Modell benötigt zusätzlichen RAM/VRAM und kann auf der 6-GB-GPU langsam sein oder auf CPU-Anteile ausweichen.
- Eingebrannte Untertitel setzen den FFmpeg-Filter `subtitles`/libass voraus. Fehlt dieser, wird eine Warnung angezeigt und die separate SRT-Datei bleibt erhalten.
- FFmpeg, FFprobe, whisper.cpp und ein GGML-Modell müssen auf dem PC vorhanden und konfiguriert sein.
- Ein echter Windows-Electron-/GPU-/Medienlauf ist vor Freigabe auf dem Ziel-PC auszuführen.

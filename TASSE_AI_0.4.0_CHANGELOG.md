# Tasse AI 0.4.0 Alpha Preview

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
- Highlight-Erkennung basiert in dieser Preview auf Transkript und Zeitstempeln, nicht auf visueller Ereigniserkennung.
- SRT-Dateien sind separat; Untertitel werden noch nicht ins Video eingebrannt.
- FFmpeg, FFprobe, whisper.cpp und ein GGML-Modell müssen auf dem PC vorhanden und konfiguriert sein.
- Ein echter Windows-Electron-/GPU-/Medienlauf ist vor Freigabe auf dem Ziel-PC auszuführen.

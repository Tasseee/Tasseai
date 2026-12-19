# Build-Status Tasse AI 0.5.1 Alpha 1

## Geprüfter Branch-Stand
- Branch: `feat/0.5.1-setup-clip-editor-templates-history`
- Geprüfter Code-Commit: `d91698b1bfbf385e950749af89bd6e51cebd91fe`
- GitHub Actions Push-CI: **erfolgreich**
- Automatisierte Tests: **82/82 bestanden, 0 fehlgeschlagen**
- Vite-Renderer-Produktionsbuild: **erfolgreich**
- Node-Syntaxchecks für Electron-, Script- und Testdateien: **erfolgreich**
- Lauf: https://github.com/Tasseee/Tasseai/actions/runs/50483922317
- Draft-PR 0.5.1: https://github.com/Tasseee/Tasseai/pull/3
- Basis ist der bestehende 0.5.0-Branch `feat/0.5.0-verified-coding-chat-video`; PR #2 bleibt davon getrennt.
- `main` wurde nicht verändert und nichts wurde gemergt.

## Neue Funktionen 0.5.1
- First-run Setup-Assistent prüft Ollama, lokale Modelle, Video-Werkzeuge und Hardware; in den Einstellungen erneut erreichbar.
- Clip-Inhaltszusammenfassung aus zeitlich verteilten lokalen Transkript-Stichproben.
- Optionale lokale Vision-Stichproben für visuelle Highlights und stabile Streamer-Webcam-/Facecam-Einblendungen.
- Erkannte Streamer-Kamera wird im 9:16-Export als eigenes größeres Feld platziert; der ursprüngliche Bereich wird mit FFmpeg-Delogo geglättet.
- Automatische, themenabhängige Bild-Effekte (Kontrast, Sättigung, Schärfe und teilweise Vignette), Expert-Auswahl für feste Profile oder keine Farb-Effekte.
- Clip-Editor für Start/Ende, Titel, Beschreibung und Hashtags vor dem Export.
- TikTok-Postpaket enthält Video-Thema, erkannte Kategorie, Kamera-/Effekt-Metadaten und manuelle Upload-Checkliste.
- Code-Vorlagen für Website, Mini-Spiel, Portfolio und Dashboard werden nur als einzelne Vorschläge erstellt.
- Explizite Bestätigung vor Dateiübernahme, bestehende Backup-/Undo-Mechanik und lokaler Projekt-Verlauf.
- Kein eigener „Erklär mir das“-Knopf; die vierte Beispielaufgabe fügt nun eine Funktion hinzu.

## Verbleibende Prüfungen
- Noch kein echter Windows-11-Electron-Desktopstart oder PowerShell-Setup-Smoke-Test auf dem Ziel-PC.
- Noch kein echter lokaler Ollama-/Vision-Modelllauf und keine GPU-/VRAM-Messung mit der GTX 1660 SUPER.
- Noch kein Ende-zu-Ende-Lauf mit einer echten Videodatei, Whisper und dem Windows-FFmpeg-Build.
- Kamera-Erkennung ist approximativ und stichprobenbasiert; kleine, bewegliche oder verdeckte Facecams können übersehen werden.
- Die Kamera-Neuplatzierung hängt vom FFmpeg-Delogo-Filter ab. Bei einem inkompatiblen Filter fällt Tasse AI auf das normale Hochformat zurück.
- Die Effekte sind subtile FFmpeg-Bildfilter, kein vollständiges Auto-Editing mit Motion-Tracking oder animierten Übergängen.
- TikTok-Veröffentlichung bleibt manuell.

## Bedienungs- und Oberflächen-Polish
- Schnellnavigation mit Strg+Umschalt+P, Suchfeld, Pfeiltasten und Enter.
- Kompaktere Sidebar bei schmalen Desktop-Fenstern; Reduced-Motion-Regel für Animationen.
- Vision-Modell-Synchronisierung nach späterem Ollama-Refresh; manuelle Einstellung bleibt unverändert.
- Drei zusätzliche Regressionstests; CI für Code-Commit: 82/82 Tests, Vite-Build und Node-Syntax erfolgreich.

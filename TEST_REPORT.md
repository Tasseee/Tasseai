# Tasse AI 0.5.1 Alpha 1 – Testbericht

## GitHub Actions – aktueller Branch
Code-Commit `7905349c2d23e000eb70e14b80b6d03d75b01d5d`:
- **90 Tests bestanden, 0 fehlgeschlagen.**
- npm-Abhängigkeitsinstallation erfolgreich.
- Vite-Renderer-Produktionsbuild erfolgreich.
- Node-Syntaxchecks für Electron-, Script- und Testdateien erfolgreich.

Lauf: https://github.com/Tasseee/Tasseai/actions/runs/50487307390

## Zusätzliche Tests in 0.5.1
- Setup-Assistent prüft Ollama, lokale Modelle, Clip-Werkzeuge und Hardware; kann erneut geöffnet werden.
- Keine separate „Erklär mir das“-Aktion im Anfängerbereich.
- Website-, Mini-Spiel-, Portfolio- und Dashboard-Vorlagen werden als Dateivorschläge erzeugt; vorhandene Dateien werden übersprungen.
- Code-Übernahme erfordert Bestätigung; lokaler Projekt-Verlauf speichert Aufgaben, Vorlagen, Änderungen und Rücknahmen.
- Clip-Editor prüft Start-/Endzeit und begrenzt Text-/Hashtag-Felder.
- Kamera-Erkennung verlangt eine konsistente Facecam-Position über mehrere unterschiedliche Bildstichproben; Duplikate aus demselben Frame zählen nicht als unabhängige Bestätigung.
- FFmpeg-Kamera-Layout, Crop-Koordinaten und Effektprofile werden über gezielte Unit-Tests geprüft.
- TikTok-Postpaket enthält Video-Kontext sowie Kamera- und Effekt-Metadaten.

## Zusätzlicher FFmpeg-Filter-Smoke-Test
Ein synthetischer Testclip wurde in der Linux-Entwicklungsumgebung mit dem Streamer-Kamera-Filtergraph verarbeitet:
- 1080 × 1920 MP4 wurde erzeugt.
- Delogo, Kamera-Crop, separates Kamera-Panel, Rahmen, Farbkorrektur, Schärfung und Vignette wurden vom installierten FFmpeg akzeptiert.
- Das ist kein Test des Windows-FFmpeg-Builds und kein E2E-Test einer echten Streamer-Aufnahme.

## Nicht ausgeführt / bekannte Grenzen
- Kein echter Electron-Desktopstart unter Windows 11 und kein PowerShell-Setup-Smoke-Test auf dem Ziel-PC.
- Kein echter Ollama- oder Vision-Modelllauf; Kamera-Erkennung und Themenklassifizierung müssen mit dem lokalen Modell geprüft werden.
- Keine GPU-/VRAM-Performance-Messung auf der GTX 1660 SUPER.
- Kein echter FFmpeg-/FFprobe-/whisper.cpp-End-to-End-Lauf mit einer Nutzer-Videodatei.
- Die Vision-Analyse verwendet bis zu 180 zeitgestempelte Bildstichproben, keine kontinuierliche Frame-für-Frame-Bewegungsanalyse.
- Kleine, verdeckte oder wechselnde Facecams können verpasst oder falsch eingerahmt werden.
- Wenn FFmpeg den Delogo-Filter nicht unterstützt, wird die Kamera nicht neu positioniert und auf das normale Hochformat zurückgefallen.
- Effekte sind leichte Farb-/Schärfe-Anpassungen, kein automatisches Motion-Tracking, Szenenwechsel- oder Übergangssystem.
- Keine automatische TikTok-Veröffentlichung.

## Zusätzliche Bedienungs- und Regressionstests
- Tastatur-Schnellnavigation: Öffnen mit Strg+Umschalt+P, Suchfilter, Pfeiltasten, Enter und Schließen.
- Kompakte responsive Navigation und Reduced-Motion-Regel.
- Automatische Erkennung lokal verfügbarer Vision-Modelle einschließlich Qwen-VL; manuelle Nutzerwahl bleibt erhalten.

## Neue automatische Clip-Einrichtung
- Der Ein-Klick-Start ruft `setup/Ensure-ClipTools.ps1` vor dem App-Fenster auf.
- Tests prüfen offizielle Bezugsquellen, SHA-256-Prüfungen, stabile Benutzerpfade und dass Clip Studio keine manuellen Datei-Auswahldialoge mehr anfordert.
- Die Windows-PowerShell-Installation und ein echter FFmpeg-/Whisper-Lauf wurden nicht auf einem Windows-Zielrechner ausgeführt.

## Code speichern und Debugging
- Tests prüfen den Code-only-Dateiexport mit passender Endung und unabhängigem Export des vollständigen Chattexts.
- Tests prüfen das Debug-Feld für Stacktraces/Konsolenausgaben und die Root-Cause-Anweisungen des Coding-Agenten.

## Aktueller Testumfang
- 90 Tests bestanden, 0 fehlgeschlagen.
- Vite-Renderer-Build und Node-Syntaxchecks erfolgreich.
- Lauf: https://github.com/Tasseee/Tasseai/actions/runs/50487307390

# Tasse AI 0.5.1 Alpha 1 – Testbericht

## GitHub Actions – aktueller Branch
Validierter Code-Stand `c560b599e18ed0b5020bf2c3e4e62fbc8fe36d25`:
- **114 Tests bestanden, 0 fehlgeschlagen.**
- npm-Abhängigkeitsinstallation erfolgreich.
- Vite-Renderer-Produktionsbuild erfolgreich.
- Node-Syntaxchecks für Electron-, Script- und Testdateien erfolgreich.

Lauf: https://github.com/Tasseee/Tasseai/actions/runs/50498296988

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

## Automatische Web- und Kontextrecherche
- Automatische Suche im normalen Chat bei Faktenfragen wie „Was ist X?“, kurzen Themenangaben wie „Minecraft Server“ und konkreten Einrichtungsfragen.
- Begrüßungen und klar erkennbare kreative Erstellungs-/Programmieraufträge lösen keine automatische Suche aus.
- Der lokale Suchplaner erhält die letzten Gesprächsnachrichten und erstellt kontextbezogene Suchbegriffe. Die exakte Originalschreibweise bleibt immer eine eigene Suchanfrage.
- DuckDuckGo-Suche und Abruf öffentlicher, SSRF-geprüfter HTTPS-Seiten werden gemockt; kein externer Ollama-/LLM-Dienst wird in Tests aufgerufen.
- Tests prüfen, dass vorheriger Gesprächskontext beim lokalen Antwortmodell ankommt, Treffer als nicht vertrauenswürdige Quelldaten behandelt werden und bei leeren Suchergebnissen keine Bedeutung erfunden werden soll.
- Explizite Einrichtungsfragen starten ebenfalls die Webprüfung; kreative Aufgaben bleiben lokal.

## FFmpeg-Setup-Reparatur und Regressionstest
- Der frühere Versionscheck hat die native Prozessausgabe mit `Select-Object -First 1` abgeschnitten. Der neue .NET-Process-Helfer liest stdout und stderr parallel bis zum Prozessende und prüft dann den Exit-Code. Jeder Tool-Starttest wird nach 30 Sekunden beendet, falls das Programm hängt.
- Bei einem wirklichen Startfehler enthält das Log jetzt Exit-Code und gekürzte Programmausgabe; beim Startfehler des Prozesses wird die Windows-Ausnahme protokolliert.
- Bereits vorhandene, nicht startbare FFmpeg-/FFprobe-Dateien lösen eine Reparatur aus.
- Regressionstest prüft getrennte Prozessausgabe, ReadToEndAsync, Exit-Code, Diagnoseformat und das Fehlen des alten Pipeline-Aufrufs.
- CI: 114/114 Tests bestanden, Renderer-Build und Node-Syntax erfolgreich. Ein echter Windows-PowerShell-/FFmpeg-Smoke-Test ist weiterhin erforderlich.

## Video-Link-Assistent und lokaler Auto-Clip-Flow
- YouTube-Video-/Shorts-, Twitch-VOD- und Twitch-Clip-Links werden validiert.
- Der Assistent öffnet die feste offizielle Creator-Seite je Linktyp. Er lädt keine Plattformvideos automatisiert herunter und nutzt keinen Scraper.
- Nach dem Download über die offizielle Plattformfunktion und der Auswahl der lokalen Datei startet die lokale Analyse und der Export automatisch.
- Regressionstests prüfen URL-Typen, Rechtebestätigung, feste Creator-Ziele, IPC-Anbindung und das Entfernen automatisierter Downloader-Abhängigkeiten.
- Windows-End-to-End-Test mit einem eigenen, offiziell heruntergeladenen Video bleibt offen.

## Coding-Agent: Mehrschrittige Fertigstellung
- Der Arbeitsschritt-Rahmen beträgt bis zu 48 Aktionen; Pläne müssen 3–8 überprüfbare Punkte enthalten.
- Ein separater lokaler Abschlussprüfer vergleicht Nutzeraufgabe, Plan, gelesene/geänderte Dateien, Änderungsvorschläge und unabhängige Datei-Reviews.
- Unvollständige Aufgaben oder erreichter Aktionsrahmen erzeugen `needs_attention`, nicht `complete`.
- Multi-Agent propagiert offene Anforderungen des Implementers an die Oberfläche.
- Regressionstests decken Dateibelege, ausstehende Anforderungen, nicht bestandene Reviews und die Multi-Agent-Weitergabe ab.

## Aktueller Testumfang
- 114 Tests bestanden, 0 fehlgeschlagen.
- Vite-Renderer-Build und Node-Syntaxchecks erfolgreich.
- Lauf: https://github.com/Tasseee/Tasseai/actions/runs/50498296988

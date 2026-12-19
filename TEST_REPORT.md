# Tasse AI 0.5.1 Alpha 1 – Testbericht

## GitHub Actions – aktueller Branch
Validierter Code-Stand `0b8152bbc2a49ede39e0f2df239f55a549ce3c11`:
- **124 Tests bestanden, 0 fehlgeschlagen.**
- npm-Abhängigkeitsinstallation erfolgreich.
- Vite-Renderer-Produktionsbuild erfolgreich.
- Node-Syntaxchecks für Electron-, Script- und Testdateien erfolgreich.

Lauf: https://github.com/Tasseee/Tasseai/actions/runs/50502266151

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

## Video-Link-Assistent und automatischer Download-Import
- YouTube-Video-/Shorts-, Twitch-VOD-/Clip- und Vimeo-Links werden validiert.
- Der Assistent öffnet die offizielle Plattformseite. Der Nutzer löst den Download dort selbst aus; Tasse AI verwendet keine inoffizielle Plattform-API oder Scraper.
- Ein neuer lokaler Datei-Watcher überwacht den Windows-Downloads-Ordner, wartet auf eine abgeschlossene/stabile Videodatei und lässt sie mit FFprobe prüfen. Danach startet die lokale Analyse und der Export automatisch.
- Bei Browsern mit anderem Downloadziel oder Fehlern bleibt eine manuelle Dateiauswahl verfügbar.
- Regressionstests decken Vimeo-URLs, offizielle Creator-Ziele, IPC-Ereignisse sowie vollständige und unvollständige Browserdownloads ab.
- Windows-End-to-End-Test mit einem eigenen, offiziell heruntergeladenen Video bleibt offen.

## Coding-Agent: Mehrschrittige Fertigstellung
- Der Arbeitsschritt-Rahmen beträgt bis zu 48 Aktionen; Pläne müssen 3–8 überprüfbare Punkte enthalten.
- Ein separater lokaler Abschlussprüfer vergleicht Nutzeraufgabe, Plan, gelesene/geänderte Dateien, Änderungsvorschläge und unabhängige Datei-Reviews.
- Unvollständige Aufgaben oder erreichter Aktionsrahmen erzeugen `needs_attention`, nicht `complete`.
- Multi-Agent propagiert offene Anforderungen des Implementers an die Oberfläche und blockiert den erfolgreichen Abschluss bei wesentlichen Reviewer-Befunden.
- Code-Reviews erhalten zusätzlich unveränderte Kontextzeilen um geänderte Bereiche; der Coding-Agent soll Tests für neues Verhalten vorschlagen.
- Regressionstests decken Dateibelege, ausstehende Anforderungen, nicht bestandene Reviews, Reviewer-Freigabe, Testvorschläge und Kontext-Diffs ab.

## Videoanalyse und Schnittqualität
- Transkriptstichproben kombinieren Zeitabdeckung über die gesamte Videolänge mit inhaltlich aussagekräftigen Aussagen und Wendepunkten.
- Highlight-Auswahl erhält stärkere Kriterien für Hook, Kontext und Auflösung und soll Füllpassagen/Wiederholungen vermeiden.
- Schnittgrenzen werden an nahe Whisper-Sprach-/Satzgrenzen angepasst, sofern die minimale und maximale Clipdauer nicht verletzt werden.
- Kandidaten werden über die Videolaufzeit diversifiziert und Überschneidungen werden entfernt.
- Vision-Analyse arbeitet mit vier Bildern pro Modellaufruf in 576-Pixel-Breite, um VRAM-Spitzen zu senken.
- Untertitel werden in kurze Zwei-Zeilen-Blöcke umgebrochen und bei ausreichender Sprechdauer mit eigener Zeitaufteilung exportiert.
- Export verwendet Lautstärke-Normalisierung, CRF 20, größere Untertitel und kontrolliert die tatsächliche Clipdauer sowie das 1080×1920-Hochformat.
- Unit-Tests decken Transkriptstichproben, Sprachgrenzen, zeitliche Vielfalt und Untertitel vollständig ab.

## Aktueller Testumfang
- 121 Tests bestanden, 0 fehlgeschlagen.
- Vite-Renderer-Build und Node-Syntaxchecks erfolgreich.
- Lauf: https://github.com/Tasseee/Tasseai/actions/runs/50498296988

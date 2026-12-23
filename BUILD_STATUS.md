# Build-Status Tasse AI 0.5.1 Alpha 1

## Geprüfter Branch-Stand
- Branch: `feat/0.5.1-setup-clip-editor-templates-history`
- Validierter Code-Stand: `a1826dbacf5ecd3c4c2d11256fc81ece75356d3d`
- GitHub Actions Push-CI: **erfolgreich**
- Automatisierte Tests: **124/124 bestanden, 0 fehlgeschlagen**
- Vite-Renderer-Produktionsbuild: **erfolgreich**
- Node-Syntaxchecks für Electron-, Script- und Testdateien: **erfolgreich**
- Lauf: https://github.com/Tasseee/Tasseai/actions/runs/50502620585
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

## Automatische Clip-Einrichtung
- `Start-TasseAI.cmd` ruft vor dem Fensterstart das automatische Werkzeug-Setup auf.
- FFmpeg/FFprobe, whisper.cpp und ein mehrsprachiges Whisper-Modell werden im lokalen Windows-Benutzerordner abgelegt.
- FFmpeg nutzt die veröffentlichte SHA-256-Liste; whisper.cpp und Whisper-Modell werden gegen festgelegte SHA-256-Prüfsummen geprüft.
- Clip Studio zeigt Installationsstatus statt vier Dateiauswahl-Schaltflächen.
- Erstinstallation lädt ca. 650–700 MB. Weitere Starts verwenden vorhandene, gültige Dateien.
- Windows-PowerShell-Smoke-Test ist noch offen.

## Code-Export und Debugging
- Codeblöcke im Chat haben einen eigenen Exportknopf, der nur den Code mit passender Dateiendung speichert.
- Separater Debug-Kontext für Stacktraces/Konsolenausgaben; Coding-Agent prüft Ursache, Aufrufkette und reproduzierbare Tests.
- Die vollständige Chatantwort kann weiterhin unabhängig als Datei gespeichert werden.

## Automatische Web- und Kontextrecherche
- Faktenfragen, kurze Themenangaben und konkrete Einrichtungsfragen lösen im normalen Chat automatisch eine öffentliche Websuche aus; Deep Research bleibt für ausführlichere Recherche verfügbar.
- Ein lokaler Modellschritt erstellt bis zu drei Suchanfragen anhand der letzten Gesprächsnachrichten. Die Original-Schreibweise wird immer separat gesucht; plausible Tippfehler-Varianten werden nur zusätzlich geprüft.
- Treffer werden mit dem Gesprächskontext verglichen. Bei mehrdeutigen Namen oder fehlenden Belegen soll Tasse AI nachfragen, statt willkürlich zu raten.
- Nur Suchbegriffe werden an DuckDuckGo gesendet. Kontextauswertung und Antwort erfolgen lokal über Ollama; keine externe LLM-API.
- Regressionstests decken Faktenfragen, kurze Themenbegriffe, Einrichtungsfragen, kreative Aufgaben, Gesprächskontext, Original-Schreibweise und fehlende Suchtreffer ab.



## FFmpeg-Setup-Reparatur
- FFmpeg/FFprobe/Whisper-Starttests erfassen stdout und stderr über .NET Process vollständig und parallel.
- Prüfung des echten Exit-Codes nach Prozessende; Windows-Startfehler werden mit Diagnoseausgabe protokolliert.
- Bereits vorhandene, nicht startbare Dateien werden zur Reparatur neu bereitgestellt.
- Regressionstests für Clip-Setup, offiziellen Link-Assistenten, Coding-Abschlussprüfung, Multi-Agent, Sprachgrenzen, Highlight-Verteilung, Untertitel-Umbruch und Transkriptstichproben; aktuelle CI: 121/121 Tests, Build und Node-Syntaxchecks erfolgreich.
- Echter PowerShell-/FFmpeg-Start auf dem Nutzer-Windows-PC bleibt als Smoke-Test offen.

## Link-Assistent und Coding-Agent-Abschlussprüfung
- YouTube-/Twitch-/Vimeo-Links werden validiert und öffnen die offizielle Plattformseite.
- Der Windows-Downloads-Ordner wird automatisch überwacht. Erst wenn die Videodatei fertig geschrieben ist, wird sie geprüft und ohne manuelle Dateiauswahl an die lokale Highlight-Analyse und den Auto-Export übergeben.
- Bei abweichendem Downloadordner oder Überwachungsfehler bleibt die manuelle Dateiauswahl als Rückfall verfügbar.
- Der Plattform-Downloadbutton muss vom Nutzer selbst ausgelöst werden. YouTube Studio beschränkt Downloads auf eigene Uploads; Twitch nutzt den Video Producer; Vimeo benötigt eine Freigabe durch den Eigentümer.
- Kein yt-dlp-Scraping, keine inoffizielle Download-API und keine Umgehung von Login, DRM oder Bezahlschranken.
- Coding-Agent kann bis zu 48 Schritte nutzen; der unabhängige Abschlusscheck prüft jeden Planpunkt gegen tatsächliche Dateibelege und bestandene Datei-Reviews. Bei offenen Anforderungen meldet der Agent noch keinen Abschluss.
- Multi-Agent propagiert `needs_attention` des Implementers und blockiert die Fertigmeldung auch bei wesentlichen Reviewer-Befunden.
- Der Coding-Agent erhält bei unabhängigen Reviews Kontextzeilen um Änderungen und soll passende Regressionstests ergänzen.

## Videoanalyse und Schnittqualität
- Themenanalyse nutzt gleichmäßige Transkriptverteilung plus inhaltlich aussagekräftige Aussagen/Wendepunkte.
- Highlight-Bewertung berücksichtigt Hook, Kontext, Pointe/Ergebnis sowie Wiederholungen und Füllpassagen.
- Clipgrenzen werden in der Nähe auf Sprach-/Satzgrenzen gesetzt, sofern die Zeitvorgaben bestehen bleiben; die finale Auswahl verteilt sich stärker über die Videolaufzeit.
- Vision-Analyse nutzt 4er-Bildgruppen mit 576-Pixel-Bildbreite zur Entlastung lokaler Vision-Modelle.
- Untertitel werden umgebrochen und zeitlich in kurze Blöcke geteilt; Export normalisiert die Lautstärke und kontrolliert 1080×1920-Format und Dauer.

## Aktuelle CI
- **121/121 Tests bestanden**, Vite-Renderer-Build erfolgreich, Node-Syntaxchecks erfolgreich.
- Lauf: https://github.com/Tasseee/Tasseai/actions/runs/50498296988

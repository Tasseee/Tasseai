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

## YouTube-/Twitch-/Vimeo-Link-Assistent mit automatischem Dateiimport
- Clip Studio erkennt einzelne YouTube-Videos/Shorts, Twitch-VODs/Clips und Vimeo-Videos; Playlists, Livestreams und Kanaladressen werden abgewiesen.
- Nach ausdrücklicher Rechtebestätigung öffnet Tasse AI die offizielle Plattformseite: YouTube Studio, Twitch Video Producer/Clip Manager oder die Vimeo-Videoseite.
- Neu: Tasse AI überwacht automatisch den Windows-Downloads-Ordner. Eine fertige Videodatei wird erst nach stabiler Dateigröße und Dateiprüfung mit FFprobe übernommen.
- Nach erfolgreichem Import starten lokale Whisper-/Ollama-Analyse und automatischer Export von bis zu fünf Hochformat-Clips mit Untertiteln, Titeln, Hashtags und TikTok-Postpaket nach `Videos\\TasseAI-Clips`.
- Falls der Browser in einen anderen Ordner speichert oder die Überwachung nicht funktioniert, bleibt die manuelle Dateiauswahl verfügbar.
- Der Download-Button auf der Plattform muss weiterhin vom Nutzer ausgelöst werden. YouTube Studio erlaubt den Download eigener Uploads; Twitch stellt den Download eigener Videos über Video Producer bereit; Vimeo-Downloads hängen von der Freigabe durch den Eigentümer ab.
- Es wird kein `yt-dlp`-Scraper und keine inoffizielle Plattform-Download-API verwendet. Login, DRM und Bezahlschranken werden nicht umgangen.
- Die lokalen Werkzeuge (FFmpeg, FFprobe, whisper.cpp und Sprachmodell) werden beim App-Start weiterhin geprüft und bei Bedarf aus festgelegten Quellen geladen und per SHA-256 verifiziert. TikTok veröffentlicht nichts automatisch.

## Coding-Agent: längere Aufgaben und echte Abschlussprüfung
- Arbeitslimit auf bis zu 48 einzelne Agentenaktionen erhöht; der Plan enthält 3 bis 8 konkrete, überprüfbare Punkte.
- Der Agent soll mehrteilige Funktionen Ende-zu-Ende umsetzen, statt nach einer einzelnen sichtbaren Änderung aufzuhören.
- Vor einer Fertigmeldung führt ein unabhängiger lokaler Prüfschritt einen Soll-Ist-Abgleich der ursprünglichen Nutzeranforderung, aller Planpunkte und der tatsächlichen Dateiänderungsvorschläge aus.
- Jeder Planpunkt benötigt einen Beleg und einen tatsächlich gelesenen oder geänderten Dateipfad. Bei Implementierungsaufgaben müssen Änderungsvorschläge vorliegen und alle unabhängigen Datei-Reviews bestanden sein.
- Bei offenen Anforderungen, unsicheren Belegen, nicht bestandenen Reviews oder erreichtem Aktionslimit meldet der Agent `needs_attention` statt `complete`. Der Nutzer sieht, was noch fehlt.
- Test-/Build-Befehle bleiben Vorschläge und benötigen weiter die ausdrückliche Nutzerfreigabe. Der Abschlussprüfer darf vorgeschlagene Tests nicht als ausgeführt darstellen.

## Videoanalyse und Schnittqualität
- Die Themenanalyse wählt für die Zusammenfassung sowohl gleichmäßig verteilte Transkriptstellen als auch inhaltlich aussagekräftige Aussagen, Fragen und Wendepunkte aus.
- Die Highlight-Auswahl bewertet Einstieg/Hook, verständlichen Kontext, Pointe/Ergebnis und eigenständige Verständlichkeit stärker. Begrüßungen, Füllwörter, lange Pausen und fast gleiche Wiederholungen sollen seltener vorgeschlagen werden.
- Die Kandidaten werden an nahe Whisper-Sprach- und Satzgrenzen angepasst, sofern die gewählte Mindest- und Höchstdauer eingehalten wird.
- Die finale Auswahl verteilt sich stärker über die Laufzeit des Videos und vermeidet Überschneidungen.
- Die visuelle Analyse verarbeitet kleinere Gruppen von vier Bildern bei 576 Pixel Bildbreite, um den Speicherbedarf lokaler Vision-Modelle zu senken.
- Untertitel werden automatisch in kurze Blöcke mit höchstens zwei Zeilen umgebrochen und zeitlich aufgeteilt, wenn die Sprechdauer dafür ausreicht.
- Der Export verwendet eine moderatere H.264-Qualitätseinstellung (CRF 20), normalisiert die Sprachlautstärke auf einen konsistenten Zielpegel und prüft nach dem Rendern die Videodauer sowie das erwartete 1080×1920-Hochformat.
- Coverbilder werden aus einer späteren Stelle im Clip statt aus den ersten Sekunden erzeugt.

## Coding-Agent und Multi-Agent: stärkere Codequalität
- Änderungsvorschläge für Code werden mit unveränderten Kontextzeilen an den unabhängigen Reviewer übergeben, damit Imports, Funktionssignaturen und angrenzende Datenflüsse besser bewertet werden können.
- Der Agent soll bei Projekten mit vorhandenem Testframework passende Regressionstests als Änderungsvorschläge ergänzen; ein reiner Build- oder Testbefehl reicht nicht als Testabdeckung.
- Der Multi-Agent-Reviewer liefert ein explizites Abnahmeergebnis. Bei wesentlichen Lücken, fehlender Integration oder unsicheren Belegen folgt `needs_attention` statt `complete`.
- Neue Regressionstests decken Sprachgrenzen, zeitlich verteilte Highlight-Auswahl, Untertitel-Umbruch, kontextreiche Transkriptstichproben und die Reviewer-Abnahme ab.

## Nicht enthalten
- Kein „Erklär mir das“-Knopf.
- Keine automatische TikTok-Veröffentlichung.
- Keine Installation beliebiger oder unbekannter Programme. Die Clip-Werkzeuge werden über festgelegte offizielle Quellen heruntergeladen, SHA-256-geprüft und lokal entpackt.
- Keine frei bewegliche Video-Timeline; der Editor ändert Schnittzeiten per Zahlenfeld.

## FFmpeg-Setup-Reparatur
- Der FFmpeg-Starttest verwendet nun `.NET System.Diagnostics.Process` und liest Standardausgabe sowie Fehlerausgabe vollständig und parallel ein. Der Exit-Code wird erst nach Prozessende geprüft.
- Dadurch wird eine mögliche vorzeitige Beendigung durch `Select-Object -First 1` in Windows PowerShell 5.1 vermieden.
- FFmpeg, FFprobe und whisper-cli verwenden denselben Diagnosehelfer. Bei einem echten Startfehler werden Exit-Code und gekürzte Programmausgabe protokolliert.
- Bereits vorhandene, nicht startbare FFmpeg-Dateien werden erkannt und repariert.
- Regressionstests prüfen vollständige Ausgabeerfassung, Exit-Code und Diagnoseformat.
- Der Fehler wurde anhand eines Nutzer-Logs eingegrenzt; ein erneuter realer Starttest auf dem betroffenen Windows-PC steht noch aus.

## Tests und noch offene Prüfungen
- Neue Tests prüfen Clip-Metadaten, Schnittzeit-Grenzen, Setup-Assistent, Vorlagen und lokalen Verlauf.
- Windows-11-Desktopstart, GPU-Verhalten, offizieller Plattform-Download und reale FFmpeg-/Whisper-Verarbeitung müssen auf dem Ziel-PC ausgeführt werden.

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


## Automatische Clip-Einrichtung
- Beim Start über `Start-TasseAI.cmd` werden FFmpeg, FFprobe, whisper.cpp und das mehrsprachige Whisper-Modell automatisch geprüft und bei Bedarf installiert.
- FFmpeg wird aus dem FFmpeg-Builds-GitHub-Release mit der dort veröffentlichten Prüfsummenliste bezogen.
- whisper.cpp wird aus dem festgelegten Windows-x64-Release bezogen und gegen eine hinterlegte SHA-256-Prüfsumme geprüft.
- Das Whisper-Modell wird aus dem versionierten Hugging-Face-Repository bezogen und ebenfalls per SHA-256 geprüft.
- Dateien landen unter `%LOCALAPPDATA%\TasseAI`. Bereits gültige Dateien werden beim nächsten Start wiederverwendet.
- Manuelle Datei-Auswahl für FFmpeg, FFprobe, whisper-cli und Modell wurde aus der Clip-Studio-Oberfläche entfernt.

## Automatische Web- und Kontextrecherche
- Faktenfragen und kurze Themenbegriffe lösen im normalen Chat automatisch eine öffentliche Websuche aus; Deep Research bleibt für ausführlichere Recherche verfügbar.
- Ein lokaler Modellschritt nutzt die letzten Gesprächsnachrichten, um kontextbezogene Suchbegriffe und höchstens wenige plausible Schreibvarianten vorzuschlagen.
- Die Originalschreibweise wird immer separat gesucht. Mögliche Korrekturen müssen durch Webtreffer gestützt werden.
- Bei mehreren plausiblen Bedeutungen oder fehlenden Quellen soll Tasse AI nachfragen, statt willkürlich zu raten.
- Suchanfragen gehen an DuckDuckGo; der Gesprächsverlauf bleibt bei der lokalen Ollama-Verarbeitung. Keine externe LLM-API.

## Code-Datei speichern und Debugging
- Jeder Codeblock im Chat kann separat mit **Als Datei speichern** exportiert werden. Gespeichert wird nur der Code, mit zur Sprache passender Dateiendung.
- Die komplette Antwort kann weiterhin unabhängig davon als Dokument gespeichert werden.
- Coding Studio akzeptiert jetzt zusätzlich Stacktraces und Konsolenausgaben. Der Coding-Agent folgt einem strukturierten Root-Cause-Ablauf und schlägt einen kleinen reproduzierbaren Test vor.
- Befehle bleiben freigabepflichtig und werden nicht still im Hintergrund ausgeführt.


## Projekt-Scan, Paket-Scripts und Sammel-Freigabe
- Das Coding Studio kann ein geöffnetes Projekt lokal und lesend prüfen: Dateizahl, Ordnerzahl, Gesamtgröße, häufige Dateiendungen, bekannte Frameworks, Testdateien, begrenzt gescannte Quelltexte, TODO/FIXME/HACK-Markierungen und größte Dateien.
- Erkannte `package.json`-Dateien zeigen Paketmanager und vorhandene Scripts. Der Paketmanager wird aus `packageManager`, dem lokalen Lockfile oder – bei Unterpaketen ohne eigene Angabe – aus dem Root-Workspace abgeleitet.
- Der Scan liest keine Geheimnisdateien wie `.env`; ausgeschlossene Abhängigkeits- und Build-Ordner bleiben ausgenommen. Quelltext wird mit festen Dateigrößen- und Scan-Limits geprüft.
- Der Coding-Agent kann passende, bereits existierende Test-, Build-, Lint-, Typecheck- und Validate-Scripts eines Projekts als Terminal-Vorschlag anbieten. Unbekannte, Deploy-, Release-, Install-, Clean-, Reset-, Dev- und Start-Scripts werden nicht automatisch vorgeschlagen.
- Scripts mit impliziten `pre...`-/`post...`-Lifecycle-Hooks werden ausgeschlossen, damit ein einzelner bestätigter Testvorschlag keine versteckten Zusatz-Scripts auslöst.
- Jeder Projektbefehl zeigt Arbeitsordner und Befehl und braucht eine native Nutzerbestätigung. Automatische Checks bleiben auf die festen, bereits freigegebenen Befehle begrenzt.
- Mehrere Dateiänderungsvorschläge können nach einer einzigen nativen Sammel-Bestätigung übernommen werden. Tasse AI prüft davor alle Dateiversionen, erstellt externe Backups und temporäre Dateien, versucht bei einem Schreibfehler bereits begonnene Änderungen zurückzusetzen und legt pro Datei einen eigenen Undo-Eintrag an.
- Sammel-Freigaben sind auf 50 Dateien aus einem Projekt begrenzt, blockieren doppelte Pfade und brechen ab, wenn Dateien seit dem Vorschlag geändert wurden.

## PC-Agent und Windows-Oberfläche
- PC-Steuerungswerkzeuge werden nur dann an das Modell übergeben, wenn der PC-Modus ausdrücklich aktiviert wurde. Normale Chat-Anfragen erhalten diese Werkzeuge nicht.
- Windows-Checkboxen verwenden TogglePattern, Tabs und Radiobuttons SelectionItemPattern; gewöhnliche Buttons, Menüs und Links verwenden InvokePattern.
- Sensible Aktionen behalten ihre zusätzliche Freigabe und Windows-Aktionen laufen weiterhin mit den normalen Benutzerrechten. Nicht zugängliche Oberflächen können nicht automatisch bedient werden.

## Verifikation dieser Erweiterung
- Linux: Unit-Tests, Renderer-Build und Node-Syntaxprüfung bestanden.
- Windows: Unit-Tests, Renderer-Build, 3-Minuten-Video-Smoke-Test und Node-Syntaxprüfung bestanden.
- Die CI-Tests ersetzen keinen zusätzlichen Live-Test auf dem konkreten Nutzer-PC mit dessen installierten Modellen, Programmen und Berechtigungen.


## Lokales Modell-Upgrade: Qwen3.8 27B Q8
- Qwen3.8 27B in Q8-Quantisierung ist als empfohlenes Allround-Modell ergänzt (ca. 30 GB; Ollama weist 256K Kontext sowie Text- und Bildeingabe aus).
- Das Chat-Standardmodell und die automatische Modellpriorität bevorzugen Qwen3.8 Q8; der Coding-Agent darf weiterhin ein installiertes spezialisiertes Coder-Modell vorziehen.
- Qwen3.8 wird bei der Bildauswahl als Vision-Modell erkannt; die maximale an Ollama übermittelte Kontextgröße wurde auf 256K angehoben.
- Der Modellmanager bietet einen geführten Upgrade-Schritt: Download, lokaler Antworttest, danach Austausch ausschließlich von `qwen3:4b`.
- Schlägt Download oder Antworttest fehl, bleibt das alte Modell installiert. Andere Modelle und Projektdateien werden nicht gelöscht.
- Beim erfolgreichen Upgrade werden 32.768 Kontext-Tokens und 16.384 Antwort-Tokens als Ausgangswerte gesetzt; größere Kontextfenster sind in den Einstellungen auswählbar.
- Vor dem Austausch erscheint ein Bestätigungsdialog. Das Upgrade startet nicht ungefragt beim App-Start.


## Lokales Projektwissen und Dokumentverständnis
- Die bestehende Workspace-Suche bewertet jetzt Token-Übereinstimmung, Dateipfad und exakte Phrasen, statt nur vollständige Textteilzeichenfolgen zu finden. Treffer enthalten Zeilenbereiche und einen kleinen Kontextausschnitt.
- Die Projektsuche ist über einen eng begrenzten lokalen IPC-Aufruf verfügbar und wird vor normalen Chat-Antworten automatisch für den im Chat geöffneten Projektordner verwendet.
- Projektbezogene Gedächtnisnotizen werden zusätzlich zum globalen Gedächtnis geladen. Projektdateien und Notizen bleiben ausdrücklich untrusted Daten; sie können keine System- oder Tool-Anweisungen überschreiben.
- PDF, DOCX, ODT, RTF, XLSX und PPTX werden lokal in begrenztem Umfang in Text extrahiert und dem Chat als normaler Textkontext übergeben. Alte DOC/XLS/PPT-Binärdateien und gescannte PDFs ohne Textlayer bleiben als Referenz markiert.
- Office-ZIP-Archive werden nur lesend im Speicher ausgewertet. Es gibt Obergrenzen für Dateigröße, Anzahl der Archiveinträge, Eintragsgröße und Gesamt-Entpackvolumen; keine Makros oder eingebetteten Inhalte werden ausgeführt.
- PDF-Textextraktion nutzt Mozilla PDF.js 5.4.624 (Apache-2.0), passend zur bestehenden Node-Untergrenze von Tasse AI.

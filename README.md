# Tasse AI 0.5.2 Preview – Chat Workspace, Faster Responses & Agent Improvements

## Aktueller Funktionsumfang 0.5.2

- **Chat:** sechs Modi (Schnell, Arbeit, Nachdenken, Deep Research, Coding sowie Cyber & OPSEC), lokale Modellinferenz, automatische Webprüfung bei passenden Faktenfragen, lokaler Gesprächsverlauf und gespeichertes Gedächtnis. Der Arbeitsmodus erstellt professionelle E-Mails, Angebotsentwürfe, Protokolle, Arbeitspläne, Tabellen und Excel-Formeln; fehlende Geschäftsdaten werden als Platzhalter markiert. Normale Erklärungen erhalten etwas mehr Antwortspielraum und bleiben freundlich, ohne kurze oder ausdrücklich knappe Fragen aufzublähen. Ein wiederaufrufbarer Kino-Showcase stellt die vier echten Workspace-Module vor und zeigt den aktuellen Ollama-/Modellstatus.
- **KI-Persönlichkeit:** Tasse AI kann lokal einen Stil wie freundlich, professionell, kurz oder Tsundere verwenden, eine gewünschte Anrede berücksichtigen und zusätzliche Antwortregeln speichern. Änderungen sind in den Einstellungen möglich oder direkt im Chat, z. B. „Ab jetzt schreibe wie eine Tsundere und nenn mich Boss.“ Die Anweisung wird nur auf Stil/Anrede angewandt und überschreibt keine Sicherheits- oder Datenschutzregeln; bei beruflichen Textentwürfen bleibt der kopierbare Text professionell.
- **Arbeitsassistent:** eigener Bereich für Ticket-/Meldungstexte mit strukturierter Ersteinschätzung, Antwortentwurf, sicherer Prüfliste, Übergabe und Textverbesserung. Entwürfe lassen sich anschließend gezielt kürzen, vereinfachen, formeller formulieren oder in Checklisten umwandeln sowie als Markdown exportieren. Nutzt das ausgewählte lokale Ollama-Modell; Eingaben/Ergebnisse werden nicht dauerhaft gespeichert und nichts wird automatisch versendet oder an Tickets geändert. Nur mit fiktiven bzw. freigegebenen und anonymisierten Daten verwenden; es gibt keine GSI-/Znuny-Anbindung.
- **Code-Hilfe:** Projektdateibaum, semantische/lexikalische Suche, Monaco-Editor, Coding-Agent mit Plan, Diff-Vorschlägen, Self-Review, optionalen Tests/Builds und Undo. Markierter Code kann direkt für Erklärungen, Fehlersuche, Refactoring oder gezielte Tests an den Agenten übergeben werden. Änderungen bleiben bis zur Freigabe Vorschläge. Java-Projekte lassen sich zusätzlich als JAR bauen (direkt mit JDK oder über Maven/Gradle); der Build braucht eine Bestätigung. Game-Dev-Starter für Minecraft Paper-Plugins, Datapacks und Fortnite-UEFN-Verse sind enthalten.
- **Adaptives Agent-Reasoning:** Tasse AI wählt je nach Aufgabenkomplexität unterschiedliche Tokenbudgets für Planung, Implementierung, Review und Abschlussprüfung. Der Coding-Agent arbeitet mit bis zu zwölf überprüfbaren Planpunkten, hält den Plan während der Tool-Schleife präsent und nutzt unabhängige Architektur-, Test- sowie bei interaktiven Projekten zusätzliche Interaktions-Scouts. Intensive und kritische Aufgaben erhalten eine zweite, separat kontextualisierte Integrationsprüfung.
- **Bestätigtes Projektlernen:** Review-Erkenntnisse werden erst nach deinem Klick als Lernregel gespeichert. Sie bleiben auf das jeweilige Projekt beschränkt, können bearbeitet oder gelöscht werden und werden späteren Coding-Agent-Läufen als überprüfbare Hinweise beigefügt.
- **Echte LSP-Anbindung:** Das Coding Studio kann installierte TypeScript-, Python-, Rust-, Go-, C/C++- und Lua-Language-Server über JSON-RPC/stdio verbinden. Monaco erhält Completion, Hover, Definitionen und Diagnosen. Der Serverstart braucht deine Freigabe; automatische Workspace-Edits werden abgelehnt. Die Language-Server werden nicht automatisch mit Tasse AI installiert.
- **Code-Navigation:** Der Coding-Agent kann Symboldefinitionen und Verwendungsstellen in unterstützten Quellsprachen finden. Die Treffer sind heuristische Navigationshinweise und ersetzen keinen vollwertigen Sprachserver.
- Bei umfangreichen Aufgaben können Architektur- und Test-Scouts parallel mit getrennten Kontexten recherchieren. Ihre Dateihinweise werden gegen den tatsächlichen Workspace geprüft; der Hauptagent muss die empfohlenen Quellen selbst lesen. Beide Scouts verwenden das ausgewählte lokale Ollama-Modell.
- **Clip Studio:** lokaler Videoimport, Transkript- und optionale Bildstichprobenanalyse, Highlight-Auswahl, Videovorschau mit IN-/OUT-Schnittpunkten, Untertitel-/Coverkontrolle und FFmpeg-Export. Vor jeder Analyse werden Ollama-Verbindung sowie das ausgewählte Text- und optionale Vision-Modell geprüft; der Clip-Editor kann die Verbindung aktualisieren und ein installiertes Textmodell auswählen. Es gibt keine automatische Veröffentlichung.
- **Bildstudio:** eigener Menüpunkt zum lokalen Erstellen von Bildern mit Forge oder Stable Diffusion WebUI. Es bietet Stile, Formate, Negative Prompt, Qualitätsschritte, Vorschau, Abbrechen und Speichern unter `Bilder/Tasse AI`. Dafür werden ein laufender lokaler Forge-/WebUI-Server mit aktivierter `--api`-Schnittstelle UND ein installiertes Diffusions-Checkpoint-Modell benötigt. Qwen3.8 ist ein Chat-/Vision-Modell und ersetzt dieses Bildmodell nicht. Tasse AI prüft Server und Modell getrennt und zeigt an, was fehlt; Prompts werden nicht an einen Cloud-Bilddienst gesendet.
- **Artefakte:** lokale Entwürfe und Chat-Antworten, Markdown-Bearbeitung/-Vorschau, CSV-/TSV-Import und DOCX/PDF/PPTX/XLSX-Export.
- **Sicherheit:** Electron-Renderer ohne Node-Integration, isolierte Preload-Bridge, validierte IPC-Aufrufe, lokale Projektpfadprüfungen und explizite Freigaben für PC-Aktionen.

## Neu in 0.5.2

- ChatGPT-ähnliche Chat-Seitenleiste links mit Suche, neuen Gesprächen und Datumsgruppen.
- Das Eingabefeld bleibt am unteren Rand; beim Lesen älterer Nachrichten springt der Verlauf nicht mehr automatisch zurück.
- Die irreführende Anzeige „~0 Antwort bisher“ vor dem ersten Text wurde korrigiert.
- Normale Chatantworten werden intern vollständig gesammelt und erst nach Abschluss als ein fertiger Antwortblock angezeigt. Dadurch gibt es kein sichtbares Wort-für-Wort-Tröpfeln; die tatsächliche Modellgeschwindigkeit (Tokens/s) wird dadurch nicht erhöht und hängt weiter von Modell, Kontext und GPU-/CPU-Auslastung ab. Recherche-/Werkzeug-Zwischenschritte bleiben verborgen, bis die endgültige Antwort bereit ist.
- Die automatische Chat-/Coding-Modellwahl berücksichtigt jetzt konservative RAM-/VRAM-Schätzungen. Das Schnellprofil kann bei zu großen ausgewählten Modellen auf eine kleinere installierte Variante ausweichen und reduziert den Kontext anhand der Hardware-Empfehlung. Es lädt keine Modelle ungefragt herunter; manuell gewählte Modelle bleiben im ausgewogenen Profil erhalten. Die Speicherwerte sind Näherungen und keine Messung des tatsächlichen Modellverbrauchs.
- Ein eigenes Bildstudio ergänzt die vorhandene lokale Bildgenerierung: mehrere Stilvoreinstellungen, Formate, Negative Prompt, Bildvorschau, Abbrechen und lokales Speichern.
- Der Modellmanager bietet Katalogsuche, erneutes Ziehen installierter Modell-Tags zur Aktualisierung und direkte Chat-Standardauswahl. Dolphin 3.0 (Llama 3.1 8B, ca. 4,9 GB) kann direkt aus dem Katalog installiert und danach als Chat-Standard oder im Coding Studio als Agent-Modell ausgewählt werden. Es ist ein Textmodell ohne Bild-Eingabe.
- Die visuelle Clip-Analyse passt die Zahl der Bildstichproben an das erkannte Hardwareprofil an (180 bis 720 Frames). Dadurch erhalten schwächere Systeme weniger Vision-Aufrufe; stärkere Systeme können mehr Bildmaterial für die Highlight-Suche auswerten.

Tasse AI ist eine Windows-Desktop-Anwendung auf Basis von **Node.js, Electron, React und Vite**. Chat, Coding-Agent und Multi-Agent verwenden lokale Modelle über Ollama unter `http://127.0.0.1:11434`. Es sind keine OpenAI-, ChatGPT-, DeepSeek- oder sonstigen Cloud-LLM-API-Schlüssel erforderlich.

## Windows-11-Schnellstart

1. Das ZIP in einen neuen Ordner entpacken.
2. `Start-TasseAI.cmd` doppelklicken.
3. Das Setup stellt Node.js im Benutzerprofil bereit, prüft/startet Ollama, lädt das Qwen3-GGUF von einem fest gepinnten Hugging-Face-Commit, verifiziert SHA-256, importiert das Modell mit `ollama create`, installiert npm-Abhängigkeiten, bereitet Electron vor, führt Tests aus und erstellt den Vite-Build.
4. Nach erfolgreichem Setup wird Tasse AI gestartet.

Das Setup verwendet keinen `ollama pull` für das Startmodell. Dadurch wird der zuvor beobachtete Registry-401-Pfad vermieden. Der GGUF-Download benötigt beim ersten Start Internet; danach läuft die lokale LLM-Inferenz auf dem PC. Die Anwendung benötigt normalerweise keine dauerhaften Administratorrechte.

## Lokale Bildgenerierung einrichten

Das Bildstudio verwendet eine lokale Stable-Diffusion-kompatible API. Forge ist nicht im Tasse-AI-Installationspaket enthalten und wird nicht automatisch im Hintergrund installiert. Für Windows: Installiere Forge über das [offizielle Forge-Projekt](https://github.com/lllyasviel/stable-diffusion-webui-forge), entpacke das Paket und führe `update.bat` und anschließend `run.bat` aus. Die offizielle Anleitung beschreibt dieses Verfahren.

Lege danach ein kompatibles Diffusions-Checkpoint-Modell (`.safetensors` oder `.ckpt`) in `models/Stable-diffusion` im Forge-Ordner. Starte Forge mit aktivierter API-Schnittstelle (`--api`). Tasse AI sucht den lokalen Server auf `127.0.0.1` an den Ports `7860`, `7861` und `7862`. Öffne anschließend **Bilder erstellen** und klicke auf **Server prüfen**. Der Status unterscheidet zwischen nicht erreichbarem Server und fehlendem Checkpoint. Erst wenn Server und Modell verfügbar sind, ist die Bildgenerierung bereit.

Hinweis: Der Download des Forge-Backends und des Checkpoint-Modells erfolgt separat. Die Größe des Modell-Downloads und die Generierungsgeschwindigkeit hängen vom ausgewählten Modell und der Hardware ab.

**Hinweis:** Dieser Quellcode wurde in einer Linux-Entwicklungsumgebung statisch geprüft und getestet. Der Windows-PowerShell-Setupablauf, der Electron-Installer, der sichtbare Windows-Desktopstart und die GPU-Inferenz müssen auf deinem Windows-PC ausgeführt werden. Es wird nicht behauptet, dass diese Umgebungsprüfungen bereits hier erfolgt sind.

## Automatische Tokenplanung

- Tasse AI schätzt pro Anfrage den Eingabeumfang anhand der tatsächlich zusammengestellten System-, Chat-, Gedächtnis-, Projekt- und Anhangstexte. Das ist eine Näherung; die exakte Tokenisierung hängt vom installierten Modell ab.
- Die Antwortgröße wird nach Modus und Aufgabenmerkmalen gewählt (kurze Frage, ausführliche Erklärung, Coding, Recherche, Schritte oder Diagramme) und bleibt unter dem eingestellten Antwortlimit.
- Vor dem Senden wird das gewählte Antwortbudget vom Kontextfenster abgezogen. Ein Sicherheitsabstand und eine Reserve für Bildanhänge bleiben frei. Falls nötig werden ältere Gesprächsteile gekürzt oder ausgelassen; die aktuelle Nutzerfrage und Systemregeln haben Vorrang.
- Unter jeder Antwort zeigt ein besser gegliederter Token-Plan Eingabe, bisherige Antwortschätzung, maximales Antwortbudget und Kontextlimit. Echte Ollama-Zähler und Tokens/s erscheinen separat, sobald sie vorhanden sind. Schätzungen werden klar von exakten Messwerten getrennt.
- Das Modell darf weniger Tokens erzeugen und kann früher stoppen; das eingestellte Antwortmaximum ist kein Zielwert.

## Visuelle Antworten, Artefakte und Office-Export

- Mermaid-Flowcharts, Sequenzdiagramme und Gantt-Zeitpläne werden als lokale SVG-Grafiken gerendert. Unterstützt wird eine klar begrenzte Mermaid-Teilmenge, keine vollständige Mermaid-Laufzeit.
- `chart`-Codeblöcke unterstützen Balken-, Linien-, Kreis- und Streudiagramme. Zusätzlich gibt es strukturierte Dashboard- und Infografik-Ausgaben sowie durchsuchbare CSV-/TSV-Tabellen.
- Visualisierungen können als SVG gespeichert werden. Diagramme und Tabellen werden lokal gerendert; sie werden nicht an einen externen Visualisierungsdienst gesendet.
- Der Artefaktbereich speichert Chat-Antworten und eigene Entwürfe lokal. Inhalte lassen sich umbenennen, bearbeiten, als Markdown prüfen, löschen und aus CSV/TSV importieren.
- DOCX-, PDF-, PPTX- und XLSX-Dateien werden lokal erzeugt. Die Exporte bilden Text und einfache Tabellen ab; eingebettete Bilder und komplexe Markdown-Formatierung werden nicht in jedem Format vollständig übernommen.

Beispiel für einen Ablauf:

```mermaid
flowchart TD
  A[Start] --> B{Eingabe gültig?}
  B -->|Ja| C[Weiterarbeiten]
  B -->|Nein| D[Fehler anzeigen]
```

Beispiel für ein Diagramm:

```chart
{"type":"bar","title":"Beispielwerte","labels":["A","B","C"],"datasets":[{"label":"Wert","data":[12,18,9]}]}
```

## Die fünf Chat-Modi

- **Schnell:** normale Unterhaltung ohne erzwungenes Reasoning. Bei Faktenfragen und kurzen Themenbegriffen prüft Tasse AI automatisch passende öffentliche Webquellen; Begrüßungen und kreative Schreibaufträge bleiben lokal.
- **Nachdenken:** schaltet natives Modell-Reasoning ein, sofern das ausgewählte Modell es unterstützt (aktuell insbesondere Qwen3 und DeepSeek-R1). Die UI zeigt Fortschritt und die abschließende Antwort, keine verborgenen internen Gedankengänge.
- **Deep Research:** führt mehrere öffentliche Websuchen aus, öffnet eine begrenzte Anzahl öffentlicher HTTPS-Quellen, extrahiert begrenzte Textauszüge und lässt das lokale Modell eine quellenbasierte Analyse erstellen. Die verwendeten Quellen werden anschließend angezeigt.
- **Coding:** verwendet einen Coding-orientierten Systemprompt für verbreitete Web-, App- und Programmiersprachen. Für dateiübergreifende Projektarbeit ist die kontextuelle Code-Hilfe mit Projektordner, Diffs und Freigabe vorgesehen.
- **Cyber & OPSEC:** unterstützt defensive Sicherheit, Datenschutz, sichere Gerätekonfiguration und Prüfungen eigener Projekte. Es ist kein Modus für Angriffe auf fremde Systeme.

Deep Research ist keine LLM-Cloud-API, benötigt jedoch normales Internet und sendet Suchbegriffe an DuckDuckGo sowie Seitenabrufe an die ausgewählten öffentlichen Websites. Private, lokale und reservierte Netzwerkziele werden blockiert. Inhalte der gefundenen Seiten werden als nicht vertrauenswürdige Quelldaten behandelt.

### Automatische Begriffs- und Kontextrecherche
- Bei Faktenfragen wie „Was ist X?“, kurzen Themenangaben wie „Minecraft Server“ und konkreten Einrichtungsfragen sucht Tasse AI automatisch im Internet, auch außerhalb des Deep-Research-Modus.
- Vor der Suche wertet ein lokaler Modellschritt den bisherigen Gesprächsverlauf aus. Er erstellt Suchanfragen, behält die Originalschreibweise bei und kann eine mögliche Tippfehler-Variante als zusätzliche Suche prüfen.
- Die Antwort gleicht Treffer mit dem Gesprächskontext ab. Wenn ein Name mehrere Bedeutungen haben kann oder keine zuverlässigen Treffer auftauchen, soll Tasse AI nachfragen statt eine Bedeutung zu erfinden.
- Nur die daraus abgeleiteten Suchbegriffe (nicht der vollständige Chatverlauf) werden an DuckDuckGo gesendet. Private Angaben wie Adressen, Kontaktdaten oder Zugangsdaten sollen nicht in Suchanfragen übernommen werden. Die lokale Ollama-KI erstellt die Suchanfragen und formuliert die Antwort; es wird keine externe LLM-API verwendet. Ausgewählte öffentliche Webseiten werden abgerufen und als nicht vertrauenswürdige Quelldaten behandelt.
- Begrüßungen und erkennbare kreative Erstellungsaufträge lösen keine automatische Websuche aus.

## Historischer Funktionsstand 0.3.0 Alpha

Die folgenden Unterabschnitte dokumentieren den damaligen Entwicklungsstand. Sie sind keine vollständige oder aktuelle Feature-Liste für 0.5.2. Spätere Änderungen und die noch geltenden Grenzen stehen in den Abschnitten zu 0.5.1/0.5.2 weiter unten.

### Chat, Verlauf und Gedächtnis
- Antworten mit einem Codeblock können über **Als Datei speichern** direkt als HTML, CSS, JS/TS, JSON, Markdown, Python, Lua/Luau und weitere unterstützte Formate über den Windows-Speicherdialog exportiert werden. Antworten ohne einzelnen erkennbaren Codeblock werden als Markdown gespeichert.
- Streaming-Chat mit Markdown- und Codeblockdarstellung.
- Historisch: vier Modusschalter (Schnell, Nachdenken, Deep Research und Coding); der aktuelle Chat hat zusätzlich Cyber & OPSEC.
- Lokaler Gesprächsverlauf mit Laden, Löschen und neuem Chat.
- Globales Gedächtnis und projektbezogene Notizen. Einträge werden nur auf ausdrückliche Nutzeraktion gespeichert.
- Gesprächs- und Notizdaten werden lokal im Electron-User-Data-Ordner gespeichert.

### Coding Studio und Agent
- Projektordner über den nativen Windows-Ordnerdialog auswählen.
- Dateibaum, Dateisuche, Monaco-Editor und Syntaxhervorhebung für viele verbreitete Sprachen.
- Coding-Agent mit strukturiertem Arbeitsplan, Projektdateisuche, gezieltem Zeilenlesen, vollständigen Änderungsvorschlägen und präzisen Patch-Vorschlägen.
- Der Agent kann bis zu 48 Arbeitsschritte ausführen. Nach jeder vorgeschlagenen Änderung läuft ein unabhängiger Self-Review; dieser erhält auch unveränderte Kontextzeilen rund um geänderte Stellen.
- Bei Projekten mit Testframework soll er passende Regressionstests als Änderungsvorschläge ergänzen, nicht nur einen Testbefehl vorschlagen.
- Bei sehr komplexen Änderungen prüft zusätzlich ein zweiter Integrations-Reviewer den Diff in einem getrennten Kontext. Nur wenn beide Review-Perspektiven bestehen, wird der Vorschlag als bestanden markiert; bei Unsicherheit bleibt er offen.
- Eine einzelne Schaltfläche oder ein Platzhalter reicht nicht als Abschlussbeleg. Bei offenen Anforderungen oder erreichtem Arbeitslimit meldet der Agent ausdrücklich „noch nicht abgeschlossen“ statt fälschlich „fertig“.
- Große Dateien können über gezielte Patches bearbeitet werden, ohne sie vollständig in den Modellkontext zu laden.
- Jede Dateiänderung wird zunächst als Diff-Vorschlag angezeigt. Bestehende Dateien benötigen eine passende Dateirevision. Anwenden erfordert ausdrückliche Freigabe; Backups und Undo sind vorhanden.
- Nach einem fehlgeschlagenen bestätigten Testbefehl kann der Nutzer die Ausgabe an den Agenten geben und einen Reparaturvorschlag anfordern. Es wird kein Reparaturcode automatisch ausgeführt oder angewendet.

### Live Preview
- Lokaler Preview-Server ist an `127.0.0.1` gebunden und verwendet eine zufällige Sitzungstoken-URL.
- HTML, CSS und JavaScript können als Workspace-Vorschau geladen werden. Ungespeicherte Editorinhalte werden als temporäre Overlays gezeigt.
- Der iframe läuft in einer Sandbox. Die Preview sperrt Geheimnisdateien, `.git`, private Schlüssel, Credentials und übliche interne Ordner.
- Die Vorschau führt Projekt-JavaScript im isolierten Frame aus. Öffne nur Projekte, denen du vertraust.

### Git
- Git-Status, Diff und Kurzverlauf lesen.
- Commit nach expliziter Bestätigung. Der Commit-Befehl staged derzeit alle Änderungen (`git add -A`); prüfe vorher den angezeigten Status und stelle sicher, dass keine Geheimnisse oder unerwünschten Dateien im Projekt liegen.
- Erfordert Git for Windows bzw. eine lokale Git-Installation.

### Lokaler Modellmanager und Hardwareprofil
- Installierte lokale Ollama-Modelle anzeigen, den Modellkatalog durchsuchen, weitere Modell-Tags herunterladen, vorhandene Tags per erneutem Ollama-Pull aktualisieren und Modelle entfernen.
- Jedes installierte Modell kann direkt als Chat-Standard gesetzt werden; die Auswahl wird zwischen Chat und Modellmanager synchronisiert.
- Lokale GGUF-Datei über den nativen Dateidialog importieren (`ollama create`).
- Erkennt CPU, logische Kerne, RAM und – falls `nvidia-smi` verfügbar ist – NVIDIA-GPU und VRAM.
- Kontextgrößen können in den Einstellungen angepasst werden. Größere Kontextfenster benötigen deutlich mehr RAM/VRAM.
- Bei Registry-Problemen kann der direkte lokale GGUF-Import als Alternative verwendet werden. Der Modellmanager kann Registry-Downloads nicht unabhängig vom installierten Ollama-Registry-Zugang garantieren.

### Multi-Agent
- Sequenzieller Ablauf: **Planner → Implementer → Reviewer**.
- Der Planner erstellt Schritte, der Coding-Agent erzeugt Änderungsvorschläge, der Reviewer prüft die Änderungen unabhängig und bewertet, ob die Aufgabe wirklich abgeschlossen ist.
- In dieser Alpha-Version laufen die Rollen nacheinander und verwenden dasselbe ausgewählte lokale Modell. Es handelt sich nicht um parallele Modelle oder drei separate KI-Dienste.
- Der Reviewer markiert die Aufgabe erst nach seiner Prüfung als abgeschlossen.
- Auch der Coding-Agent führt vor „Fertig“ eine separate Anforderungsprüfung durch. Unvollständige Läufe bleiben als offen markiert; der Agent kann bis zu 48 Aktionsschritte nutzen.
- Wenn der Multi-Agent-Reviewer wesentliche Lücken oder unsichere Integration findet, meldet auch er „noch nicht abgeschlossen“ statt erfolgreich abzuschließen.

### Windows-PC-Agent (historischer Ausgangspunkt 0.3.0)
- Der aktuelle Stand kann auf ausdrücklichen Auftrag sichtbare Windows-Fenster und zugängliche Steuerelemente über Windows UI Automation untersuchen und bedienen.
- Die Auswahl wird über Prozess-ID, Fenstertitel und Elementkennung eingegrenzt. Nicht zugängliche App-Oberflächen werden nicht per Pixel- oder beliebiger Mausautomatisierung umgangen.
- Passwortfelder werden nicht automatisch ausgefüllt; sensible und riskante Aktionen benötigen eine zusätzliche Bestätigung.
- Shell-Befehle laufen mit den normalen Rechten des Windows-Benutzerkontos. Der ausgewählte Projektordner ist ein Arbeitsverzeichnis, keine Betriebssystem-Sandbox.

### Sprache (aktueller Stand)
- Sprachausgabe verwendet die verfügbare lokale Chromium-/Windows-Speech-Synthesis-Stimme.
- Spracheingabe und Freisprechen verwenden MediaRecorder und ein lokales Whisper.cpp-Modell. Die Audio-Transkription erfolgt lokal; benötigt werden FFmpeg, whisper-cli und ein GGML-Whisper-Modell.

## Modelle und Hardware

Das Setup installiert `qwen3:4b` als kleines Startmodell aus einer geprüften GGUF-Quelle. Als größeres optionales Modell bietet der Modellmanager `qwen3.8:27b-q8_0` (Q8, ca. 30 GB Download) sowie Q4 (ca. 18–19 GB) und Coding-Modelle an. Beim Übernehmen prüft Tasse AI nur die installierten Modellmetadaten über Ollamas `/api/show`; es startet keinen 30-GB-Inferenztest und löscht das bisherige Modell nicht. Nach dem Wechsel gelten zunächst Schnellprofil, 8K-Kontext und ein kleineres Antwortbudget. Der optionale Benchmark prüft vorab den geschätzten freien RAM-/VRAM-Speicher und entlädt das Modell nach der Messung. Die Werte sind konservative Näherungen; ein lokales Modell ist nicht automatisch auf dem Leistungsniveau großer Cloud-Modelle.

## Technischer Aufbau

- Renderer: React 19, Vite 7, TypeScript-kompatibles JSX und Monaco Editor.
- Desktop-Main: Electron 45 und Node.js.
- Local LLM runtime: Ollama HTTP API auf Loopback.
- Persistenz: lokale JSON-Stores für Chats und Gedächtnis (atomarisierte, serialisierte Schreibvorgänge).
- Workspace: lokale Datei- und Proposal-Services, Backups, SHA-256-Revisionsprüfung.
- Git/PC/Preview/Hardware/ModelManager/MultiAgent: Electron-Main-Services hinter einer schmalen Preload-Bridge.

## Java-Projekte als JAR exportieren

1. Öffne in **Code-Hilfe** den Java-Projektordner oder starte mit der Vorlage **Java-App (JAR)**.
2. Installiere ein JDK 17 oder neuer, das **javac** und **jar** bereitstellt. Bei Maven-Projekten muss zusätzlich **mvn**, bei Gradle-Projekten **gradle** verfügbar sein.
3. Trage bei Bedarf die vollständige Hauptklasse ein (zum Beispiel **de.tasseai.Main**). Wenn genau eine passende main-Methode gefunden wird, erkennt Tasse AI sie automatisch.
4. Klicke auf **JAR erstellen** und bestätige den nativen Sicherheitsdialog. Bei Maven und Gradle werden die Projekt-Build-Skripte mit den normalen Rechten deines Benutzerkontos ausgeführt; führe nur Builds aus Projekten aus, denen du vertraust.
5. Das Ergebnis wird im Projekt unter **dist/TasseAI.jar** gespeichert. Startbare JARs kannst du mit **java -jar dist/TasseAI.jar** starten.

Für einfache Java-Projekte kompiliert Tasse AI die Quelldateien direkt mit javac und packt sie mit jar. Maven-Projekte verwenden **mvn -B clean package**, Gradle-Projekte **gradle --no-daemon clean build**. Lokale JAR-Abhängigkeiten aus **lib/** oder **libs/** werden beim direkten Kompilieren berücksichtigt, aber nicht automatisch in das Ergebnis eingebettet. Maven-/Gradle-Ergebnisse sind ebenfalls keine automatisch erzeugten Fat JARs; dafür muss das jeweilige Projekt eine passende Plugin-/Packaging-Konfiguration besitzen. JDK und Build-Werkzeuge werden nicht ungefragt installiert.

## Manuelle Entwicklung

Voraussetzungen: Node.js 22.12+, npm, Git (optional für Git-Funktionen), Ollama und ein installiertes lokales Modell.

```powershell
npm install
npm test
npm run build
npm start
```

Windows-Installer erstellen:

```powershell
npm run package:win
```

## Electron-Start und schwarze Fenster

- Electron wird durch `scripts/ensure-electron.mjs` vor dem App-Start separat vorbereitet und geprüft.
- Unter Windows verwendet Tasse AI standardmäßig Software-Rendering, damit problematische Grafiktreiber nicht zu einem schwarzen Electron-Fenster führen. Ollamas CUDA-Inferenz bleibt davon unabhängig.
- `Start-TasseAI-GPU.cmd` ist ein separater Teststart mit aktivierter UI-GPU-Beschleunigung.
- Start- und Rendererfehler werden in `electron-main.log` protokolliert. Der Electron-Binärdownload wird unter `%LOCALAPPDATA%\TasseAI\logs\electron-install.log` protokolliert.

## Datenschutz und Sicherheitsgrenzen

- Chat, Coding und Agenten nutzen nur lokal installierte Ollama-Modelle. Cloud-Modell-Tags werden blockiert.
- Deep Research ist die Ausnahme für normale Webkommunikation: Suchanfragen und ausgewählte öffentliche HTTPS-Webseiten werden online abgerufen; die LLM-Synthese bleibt lokal.
- Der Renderer hat keinen direkten Node-Zugriff. IPC-Aufrufe werden im Main-Prozess validiert.
- Workspace-Dateien werden nur im zuvor ausgewählten Projektordner gelesen. Symlinks/Junctions, Pfad-Traversal, Geheimnisdateien und bekannte Credential-Verzeichnisse sind blockiert.
- Der Coding-Agent führt keinen Modellcode aus und wendet keine Änderung automatisch an.
- Terminal-Vorschläge stammen aus einer festen Allowlist und benötigen eine ausdrückliche Bestätigung. Projekt-Testbefehle können selbst Code aus dem Projekt starten – nur in vertrauenswürdigen Projekten ausführen.
- Die lokale HTML-Vorschau führt Projekt-JavaScript in einem sandboxed iframe aus; deshalb nur vertrauenswürdige Projektquellen öffnen.
- PC-Aktionen sind an explizite Aufträge, lokale Freigabeeinstellungen und zusätzliche Bestätigungen für sensible Aktionen gebunden. Windows UI Automation verwendet nur zugängliche Bedienelemente sichtbarer Fenster. Shell-Befehle haben die normalen Rechte des Benutzerkontos und laufen nicht in einer Betriebssystem-Sandbox.
- Die Spracheingabe verwendet das lokale Whisper.cpp-Modell; temporäre Audiodateien werden nach der Transkription gelöscht.
- Das Setup löscht, verschiebt oder erneuert keine privaten Ollama-Schlüssel.

## Tests und bekannte Grenzen

Der Testumfang und die Ergebnisse ändern sich mit jedem Commit. Die aktuellen GitHub-Actions-Prüfungen und ihr genauer Commit-Stand stehen im [Pull Request #3](https://github.com/Tasseee/Tasseai/pull/3). Ältere Testzahlen in historischen Release-Notizen sind keine Aussage über den heutigen Branch.

Die CI prüft die automatisierten Node-Tests, den Vite-Produktionsbuild und die Node-Syntax. Die Windows-Pipeline prüft zusätzlich den Windows-Build, PowerShell-Setupteile und einen zeitlich begrenzten Clip-Export-Smoke-Test. Ein CI-Erfolg ersetzt nicht den Test der konkreten Ollama-/GPU-Leistung auf dem späteren Ziel-PC.

Der Renderer enthält Monaco und kann deshalb ein großes Bundle melden. Ein erfolgreicher Produktionsbuild bedeutet nicht automatisch, dass die App auf jeder Hardware gleich schnell startet.

**Noch auf dem tatsächlichen Ziel-PC zu prüfen:** Modellgeschwindigkeit und VRAM-Auslastung der installierten Hardware, Mikrofon-/Lautsprecherintegration, die Qualität der konkreten Videos und die Bedienbarkeit der Windows-Oberfläche unter der vorhandenen Desktopumgebung.

Clip Studio analysiert Transkriptabschnitte und – falls ein lokales Vision-Modell aktiviert ist – je nach Hardwareprofil 180 bis 720 ausgewählte Videobilder. Es ist keine lückenlose Frame-by-frame-Erkennung; kurze Ereignisse zwischen Stichproben können übersehen werden. Die Streamer-Kamera-Erkennung ist ebenfalls stichprobenbasiert. Untertitel können als SRT exportiert und bei passendem FFmpeg-Build in die MP4 eingebrannt werden. TikTok wird nicht automatisch veröffentlicht; der Upload bleibt manuell.

## Offizielle Modell-/Runtime-Quellen

- Qwen3 GGUF: https://huggingface.co/Qwen/Qwen3-4B-GGUF
- Ollama GGUF-Import: https://github.com/ollama/ollama/blob/main/docs/import.mdx
- Ollama Windows: https://ollama.com/download/windows
- Electron: https://www.electronjs.org/docs/latest/


## Historische technische Notizen: Clip Studio 0.4.0 Alpha

Dieser Abschnitt beschreibt den damaligen 0.4.0-Stand. Für die aktuelle automatische Einrichtung und den aktuellen Clip-Editor siehe die Abschnitte „Automatische Clip-Einrichtung“ und „Tasse AI 0.5.1 Alpha 1“ weiter unten.

Clip Studio erkennt redaktionell interessante Stellen in langen Videos und bereitet kurze Clips vor. Die Verarbeitung ist lokal:

1. FFprobe liest Videolänge und Streams.
2. FFmpeg extrahiert Mono-Audio mit 16 kHz.
3. whisper.cpp erstellt ein Transkript mit Zeitstempeln.
4. Ein lokales Vision-Modell (`qwen2.5vl:3b`, optional) wertet je nach Hardwareprofil 180 bis 720 ausgewählte Videobilder in Zeitstempelgruppen aus. Zusätzlich bewertet ein lokales Ollama-Textmodell Transkriptabschnitte anhand eines Profils: Universal, Gaming/Minecraft, Podcast/Stream, Reaction oder Tutorial/Wissen.
5. Visuelle und transkriptbasierte Kandidaten werden zusammengeführt und stark überlappende Vorschläge entfernt. FFmpeg rendert die ausgewählten Clips. Untertitel werden als SRT gespeichert und können zusätzlich direkt in die MP4 eingebrannt werden. Der Export enthält außerdem Cover-Bilder, Beschreibung/Hashtags und eine Exportübersicht.

Der Highlight-Score ist eine redaktionelle Einschätzung, keine Vorhersage von Aufrufen oder Viralität. Die visuelle Analyse arbeitet mit ausgewählten Einzelbildern (Standardabstand 5 Sekunden, hardwareabhängig 180 bis 720 Bilder pro Video). Sie erkennt erkennbare Bildinhalte und sichtbare Zustandsänderungen, analysiert aber keine lückenlose Bewegung. Sehr kurze Minecraft-Aktionen zwischen zwei Stichproben können übersehen werden; Kamera-/Gesichtserkennung oder kontinuierliches Action-Tracking sind nicht enthalten. Das 9:16-Layout nutzt einen weichgezeichneten Hintergrund und setzt das vollständige Ausgangsbild davor, damit beim Gameplay nicht einfach große Teile des Bildes abgeschnitten werden.

### Clip-Werkzeuge und lokale Verarbeitung (historischer manueller Weg 0.4.0)

Der aktuelle Startassistent prüft FFmpeg, FFprobe, whisper.cpp und das Whisper-Modell und richtet fehlende Komponenten aus den dokumentierten Quellen ein. Details, Downloadprüfung und Speicherort stehen im Abschnitt „Automatische Clip-Einrichtung“ weiter unten. Die manuelle Pfadauswahl bleibt als Fehlerbehebung und Rückfallmöglichkeit verfügbar.

Videos, temporäre Audiodateien, Transkripte und fertige Clips werden lokal verarbeitet. Vor der Transkription prüft Tasse AI den verfügbaren freien Speicher anhand einer konservativen WAV-Schätzung. Der erste Clip-Lauf kann je nach Videolänge und Whisper-Modell lange dauern.

### TikTok

Clip Studio veröffentlicht nicht automatisch auf TikTok. Es exportiert TikTok-fertige Dateien und Metadaten, damit du jeden Clip prüfen und selbst hochladen kannst. Eine Direct-Post-Anbindung ist nicht Bestandteil dieser Version. Verwende nur Material, dessen Bearbeitung und Veröffentlichung dir erlaubt ist.

### Grenzen dieser Preview

- Die Bildanalyse ist stichprobenbasiert und kann schnelle Ereignisse zwischen zwei analysierten Frames verpassen. Für längere Aufnahmen wird der zeitliche Abstand automatisch vergrößert, um die Bildmenge zu begrenzen.
- Das Vision-Modell benötigt zusätzlichen RAM/VRAM. Auf GPUs mit 6 GB VRAM kann die Analyse langsam sein oder teilweise auf die CPU ausweichen.
- Untertitel werden als SRT gespeichert und können optional eingebrannt werden. Dafür muss die lokale FFmpeg-Version den `subtitles`-/libass-Filter enthalten; fehlt er, wird der Clip ohne Einblendung exportiert und eine Warnung angezeigt.
- Das Cover ist ein automatisch gewählter Frame aus dem Clip; eine manuelle Cover-Auswahl folgt später.
- Whisper.cpp wird vom Nutzer bereitgestellt; Tasse AI lädt keine unbekannten EXE-Dateien oder Modellgewichte ungeprüft herunter.
- Die Windows-Electron-Oberfläche, Medienwerkzeuge, tatsächliche Clipqualität und lokale GPU-/CPU-Leistung müssen auf Windows 11 getestet werden.


## Tasse AI 0.5.0 Alpha 1 – Coding-Review und Video aus dem Chat


### Live-Generierungsanzeige
- Einheitliche Animationsanzeige im Chat, Coding Studio und Clip Studio mit Orb, Schimmertext, Punkten und Fortschrittsstreifen.
- Coding Studio übernimmt die echten Agentenschritte wie Projektsuche, Datei lesen, Review und Testfreigabe.
- Deep Research und Videochat zeigen echte Fortschrittsmeldungen; normale Chatgenerierung zeigt „Antwort wird erstellt“.
- Die Anzeige respektiert `prefers-reduced-motion` und erfindet keine versteckten Gedankengänge.

### Coding-Agent: unabhängige Qualitätsprüfung
- Vor jedem Dateiänderungsvorschlag prüft ein separater lokaler Modellaufruf den Diff gegen die Aufgabe.
- Konkrete blocker-/major-Befunde verwerfen den Entwurf und geben dem Coding-Agenten eine Korrekturschleife.
- Nach zwei Korrekturen können verbleibende Befunde weiterhin nur mit sichtbarer Warnung/manueller Prüfung vorgelegt werden.
- Ein Review ist eine zusätzliche Modellprüfung, kein formaler Beweis für Fehlerfreiheit oder ein Ersatz für Compiler, Tests und Laufzeittests.
- Nach Codeänderungen schlägt der Agent einen passenden Test-/Build-Befehl vor. Testbefehle starten nicht automatisch: Der Nutzer muss jeden einzeln bestätigen. Projekt-Skripte können beliebigen Code ausführen; führe nur Tests in vertrauenswürdigen Projekten aus.
- Änderungen bleiben Diff-Vorschläge und werden erst nach Nutzerfreigabe geschrieben.

### Analyse- und Schnittqualität
- Die Videoanalyse nutzt für die Themenzusammenfassung sowohl eine gleichmäßige Verteilung über die gesamte Laufzeit als auch besonders aussagekräftige Transkriptstellen.
- Die Highlight-Auswahl achtet stärker auf Hook, verständlichen Kontext, Pointe/Ergebnis und vollständige Gedanken. Begrüßungen, Füllwörter, lange Pausen und fast gleiche Wiederholungen sollen seltener als Clips vorgeschlagen werden.
- Kandidaten werden an nahe Whisper-Sprach-/Satzgrenzen angepasst, sofern die gewählte Mindest- und Höchstdauer eingehalten wird. Die finale Auswahl verteilt sich stärker über den gesamten Film und vermeidet Überschneidungen.
- Die lokale Vision-Analyse verarbeitet kleinere Bildgruppen und Bildgrößen, damit sie auf Grafikkarten mit begrenztem VRAM stabiler läuft.
- Untertitel werden automatisch in kurze, höchstens zweizeilige Blöcke umgebrochen und zeitlich aufgeteilt. Die fertigen Exporte erhalten Lautstärke-Normalisierung und werden nach dem Rendern auf Dauer und 1080×1920-Hochformat geprüft.

### Video-Link direkt in Clip Studio
- Unterstützt werden einzelne YouTube-Videos/Shorts, Twitch-VODs/Clips und Vimeo-Videos. Kanal-, Playlist- und Livestream-Adressen werden abgewiesen.
- Nach ausdrücklicher Rechtebestätigung öffnet Tasse AI die passende offizielle Plattformseite: YouTube Studio, Twitch Video Producer/Clip Manager oder die Vimeo-Videoseite.
- Tasse AI überwacht danach automatisch den normalen Windows-Downloads-Ordner. Sobald eine Videodatei vollständig heruntergeladen ist, wartet die App auf eine stabile Datei, prüft sie mit FFprobe und startet die lokale Analyse sowie den Clip-Export ohne erneute Dateiauswahl.
- Bereits vor dem Start vorhandene Videos werden vom Download-Watcher ignoriert, damit kein älterer oder fremder Download versehentlich als Quelle verwendet wird. Twitch-VODs werden lokal mit Whisper transkribiert; der YouTube-Untertitelimport wird nur für YouTube-Links versucht.
- Falls der Browser in einen anderen Ordner lädt oder die Überwachung nicht möglich ist, bleibt die manuelle Dateiauswahl als Rückfall verfügbar.
- Du musst den Download auf der Plattform selbst auslösen: YouTube erlaubt den Studio-Download eigener Uploads; Twitch stellt Downloads für eigene Videos im Video Producer bereit; bei Vimeo muss der Eigentümer Downloads freigeben.
- Es wird kein `yt-dlp`-Scraper und keine inoffizielle Plattform-Download-API verwendet. Login, DRM und Bezahlschranken werden nicht umgangen.
- Bis zu fünf Hochformat-Clips mit Untertiteln, Titeln, Hashtags und TikTok-Postpaket landen unter `Videos\\TasseAI-Clips`. TikTok veröffentlicht nichts automatisch.
- Verwende den Ablauf nur für Material, dessen Bearbeitung und Veröffentlichung dir erlaubt ist.

### Video direkt im normalen Chat
1. Im Chat auf **Video importieren** klicken.
2. Danach z. B. „Mach TikTok-Clips daraus“ schreiben.
3. Tasse AI verwendet die lokale Whisper-Transkription und – wenn das lokale Vision-Modell installiert ist – visuelle Bildstichproben.
4. Bis zu fünf vertikale Highlights werden vorbereitet, mit Untertiteln eingebrannt (wenn FFmpeg den nötigen Filter hat) und als MP4 exportiert.
5. Der Exportordner öffnet sich. Das Paket enthält MP4, Cover, SRT (falls vorhanden), einzelne Beschreibungstexte und `TIKTOK-POSTPAKET.txt` mit Titeln, Hashtags und manueller Upload-Checkliste.
6. Über **TikTok öffnen** gelangst du auf die offizielle Upload-Seite. Du kontrollierst und veröffentlichst selbst.

**TikTok veröffentlicht nicht automatisch.** Tasse AI speichert keine TikTok-Zugangsdaten, verwendet keine inoffiziellen Upload-Automationen und drückt nicht selbst auf „Veröffentlichen“. Lade nur Videos hoch, die dir gehören oder für die du eine Erlaubnis hast.

### Grenzen und Voraussetzungen
- FFmpeg, FFprobe, whisper.cpp und das mehrsprachige GGML-Whisper-Modell werden beim Start über `Start-TasseAI.cmd` automatisch geprüft und bei Bedarf aus offiziellen Quellen heruntergeladen. Die Downloads werden per SHA-256-Prüfsummen geprüft; gültige Installationen werden bei späteren Starts wiederverwendet.
- Visuelle Analyse ist eine zeitlich begrenzte Bildstichprobe (hardwareabhängig bis zu 720 Bilder (auf kleinen Systemen 180)), keine lückenlose Echtzeit- oder Frame-by-frame-Erkennung.
- Ohne `qwen2.5vl:3b` läuft die Chat-Videoanalyse nur über Transkript/Zeitstempel.
- Automatisierte Tests prüfen Logik und UI-Build; echter Windows-11-Start, echte Videoverarbeitung und GPU-Auslastung müssen auf dem Ziel-PC geprüft werden.


## Einfacher Einstieg und aktuelle Navigation

Der Hauptbereich ist der Chat. Code-Hilfe und Clip Studio werden passend zum jeweiligen Auftrag aus dem Chat oder aus den zugehörigen Werkzeug-Einstiegspunkten geöffnet. Artefakte und Einstellungen bleiben eigene Hauptbereiche. Die internen Ansichten bleiben im Hintergrund gemountet, damit laufende Aufgaben bei einem Seitenwechsel nicht unnötig abgebrochen werden.

### Video-Clips
- Der Standardablauf hat nur zwei Hauptschritte: Video auswählen und Highlights finden.
- Drei Clips im Hochformat sind voreingestellt. Link-Downloads exportieren automatisch die drei bestbewerteten Treffer; wenn weniger als drei die Qualitätsgrenze erreichen, werden keine schwachen Clips ergänzt. Untertitel werden standardmäßig mit exportiert.
- FFmpeg, FFprobe, whisper.cpp und das Whisper-Modell werden bereits vor dem Öffnen der App automatisch eingerichtet. Im Clip Studio muss keine Programm- oder Modelldatei ausgewählt werden.
- Nach dem Finden der Highlights sind die Vorschläge bereits ausgewählt. Du kannst auswählen/abwählen und die Clips speichern.
- „Mehr Einstellungen“ öffnet Profil, Clipanzahl, Länge, Bildanalyse und weitere Details.

### Code-Hilfe: schneller arbeiten
- Die Expertenansicht bietet jetzt eine projektweite semantische Suche mit Textsuche als Rückfall. Treffer zeigen Dateipfad und Zeilenbereich; beim Öffnen springt der Editor direkt zur Fundstelle.
- Neue Dateien können im Explorer vorbereitet werden. Sie erscheinen erst als Änderungsvorschlag und werden wie andere Änderungen nur nach deiner Freigabe angelegt.
- Im Monaco-Editor erstellt **Strg+S** einen prüfbaren Änderungsvorschlag. **Strg+Umschalt+F** fokussiert die projektweite Suche.

### Game-Dev: Minecraft und Fortnite
- **Minecraft Paper-Plugin:** Java-/Gradle-Projekt mit plugin.yml, Join-Begrüßung und /tasse-Beispielbefehl. Die Vorlage zielt auf Paper 26.3 und benötigt Java 25 sowie Gradle.
- **Minecraft-Datapack:** Startprojekt mit pack.mcmeta und einer Load-Funktion für Minecraft Java 26.3. Für andere Versionen muss das Datenpaketformat angepasst werden.
- **Fortnite UEFN / Verse:** Beispielgerät mit einer im Editor änderbaren Begrüßung. UEFN muss das eigentliche Inselprojekt und die Verse-Datei erstellen; Tasse AI bereitet den Code und die Anleitung vor.
- Die Vorlagen erscheinen als Dateiänderungsvorschläge. Bestehende Dateien werden übersprungen; du prüfst und bestätigst jede Datei.

### Code-Hilfe
- Statt sofort Dateibaum und Editor zu zeigen, fragt die einfache Ansicht zuerst: „Was soll Tasse AI für dich machen?“
- Beispielaufgaben: Website erstellen, Fehler beheben, Spiel verbessern oder eine neue Funktion einbauen.
- Für die Fehlersuche kannst du Stacktraces und Konsolenausgaben direkt in ein eigenes Debug-Feld einfügen.
- Wähle einen Projektordner, beschreibe dein Ziel und starte mit „Für mich erledigen“.
- Tasse AI zeigt seine Arbeit in verständlichen Schritten. Dateiänderungen bleiben Vorschläge und werden erst nach deiner Bestätigung übernommen.
- Testbefehle erklären, dass sie Projektcode starten können, und benötigen weiterhin eine ausdrückliche Bestätigung.
- „Expertenansicht“ zeigt wieder Dateibaum, Editor, Git, Modellwahl und technische Details.

### Chat und Navigation
- Die Hauptnavigation gruppiert Chat, Artefakte und Einstellungen. Coding- und Clip-Werkzeuge sind kontextuelle Arbeitsansichten und keine zusätzlichen Hauptmenüpunkte.
- Der Chat kann je nach Anfrage Code-Hilfe, Video-Workflow und Bildfunktionen starten.


## Aktueller Qualitätscheck 0.5.0 Alpha 1
- GitHub Actions: **63/63 Tests bestanden**.
- Vite-Produktionsbuild erfolgreich.
- Node-Syntaxchecks erfolgreich.
- Geprüfter PR-Lauf: https://github.com/Tasseee/Tasseai/actions/runs/50481116583


## Tasse AI 0.5.1 Alpha 1 – Setup, Clip-Editor und Projekte

### Einrichtungs-Assistent
- Beim ersten Start prüft ein Assistent, ob Ollama erreichbar ist, mindestens ein lokales Modell vorhanden ist und die Video-Werkzeuge eingerichtet sind.
- Er zeigt erkannte Hardware-Informationen und führt bei fehlendem Modell in die Einstellungen oder bei fehlenden Clip-Werkzeugen zum Bereich Video-Clips.
- Der Assistent kann jederzeit in den Einstellungen erneut geöffnet werden.
- Es werden keine unbekannten EXE-Dateien automatisch installiert. FFmpeg/Whisper müssen weiterhin aus vertrauenswürdigen Quellen bereitgestellt und lokal ausgewählt werden.

### Clip-Editor vor dem Export
- Bei jedem erkannten Highlight lassen sich Start- und Endzeit, Titel, Beschreibung und Hashtags bearbeiten.
- Die Änderungen werden an den lokalen Export übergeben; Zeitbereiche müssen innerhalb der Quelldatei liegen und zwischen 3 und 180 Sekunden lang sein.
- Titel, Beschreibung und Hashtags werden begrenzt und bereinigt, bevor der Render-Vorgang startet.
- Der eigentliche Schnitt erfolgt weiterhin mit lokalem FFmpeg. Es gibt keine automatische Veröffentlichung auf TikTok.

### Video-Inhalt, Streamer-Kamera und Effekte
- Tasse AI erstellt aus zeitlich verteilten Transkriptstellen eine kurze Inhalts-Zusammenfassung und ordnet das Video grob als Gaming, Podcast/Stream, Reaction, Tutorial, Vlog oder allgemein ein.
- Wenn die lokale Bildanalyse aktiviert ist und ein lokales Vision-Modell installiert ist, werden zusätzlich je nach Hardwareprofil 180 bis 720 Bildstichproben geprüft. Die Analyse sucht dabei auch nach einer separaten Streamer-Webcam/Facecam-Kachel.
- Eine Kamera-Position wird nur übernommen, wenn ähnliche Bildbereiche in mehreren Stichproben mit ausreichender Sicherheit erkannt wurden. Im 9:16-Export wird dieser Bereich als größeres Kamerafeld unten platziert; der ursprüngliche Bereich wird mit FFmpeg-Delogo geglättet.
- Erkennt Tasse AI keine Kamera sicher, bleibt das normale Hochformat-Layout erhalten. Unterstützt die installierte FFmpeg-Version das Delogo-Layout nicht, fällt der Export automatisch auf das normale Hochformat zurück.
- Die automatische Effektwahl passt Kontrast, Farbsättigung, Schärfe und bei manchen Profilen eine dezente Vignette an das erkannte Videothema an. In den erweiterten Einstellungen kann das Profil geändert oder der Farbfilter ausgeschaltet werden.
- Im TikTok-Postpaket stehen zusätzlich das erkannte Videothema und Profil. TikTok wird weiterhin nicht automatisch veröffentlicht.

### Code-Hilfe: Vorlagen und Projekt-Verlauf
- Neue Vorlagen: Website, Mini-Spiel, Portfolio, Dashboard, Minecraft Paper-Plugin, Minecraft-Datapack und Fortnite-UEFN-/Verse-Gerät.
- Vorlagen werden zuerst als Dateiänderungsvorschläge erstellt. Jede Datei muss einzeln geprüft und freigegeben werden; vorhandene Dateien werden übersprungen.
- Jede Übernahme zeigt eine zusätzliche Bestätigung. Bestehende Dateien werden vor dem Schreiben außerhalb des Projekts gesichert und können mit Undo wiederhergestellt werden.
- Der Projekt-Verlauf speichert lokal gestartete Aufgaben, übernommene Änderungen, Rücknahmen und Vorlagen. Frühere Aufgaben können wieder in das Eingabefeld übernommen werden.
- Es wurde **kein „Erklär mir das“-Knopf** ergänzt.

### Grenzen
- Der Einrichtungs-Assistent prüft Erreichbarkeit und Verfügbarkeit, installiert aber keine externen Programme automatisch.
- Der Clip-Editor bietet eine lokale Originalvideo-Vorschau mit Wiedergabe/Seeking, IN-/OUT-Punkten, Untertitel-Timeline und Covermarkierung. Es ist weiterhin kein vollwertiger Mehrspur-Editor mit frei verschiebbaren Clips, Keyframes oder frame-genauer Drag-and-drop-Timeline.
- Projekt-Verlauf liegt lokal im Browser-Speicher der App und ist kein synchronisierter Cloud-Verlauf.
- Windows-11-Desktopstart, echte FFmpeg-/Whisper-Verarbeitung und GPU-Auslastung müssen weiterhin auf dem Ziel-PC getestet werden.

### Grenzen der Videoanalyse und Effekte
- Die Inhalts-Zusammenfassung basiert auf Transkript-Stichproben und – falls aktiviert – ausgewählten Videobildern. Sie kann wichtige Details übersehen oder falsch einordnen.
- Die Streamer-Kamera-Erkennung braucht ein installiertes lokales Vision-Modell und ist stichprobenbasiert. Kleine, wechselnde oder verdeckte Kamera-Fenster können übersehen werden.
- Die Kamera wird im Hochformat als separates Feld neu angeordnet. Das ist keine perfekte Freistellung: Der ursprüngliche Bereich wird per FFmpeg-Delogo geglättet und kann dabei sichtbar weichgezeichnet sein.
- Die Bild-Effekte sind leichte Farb-/Schärfe-Anpassungen, kein automatisches Filmschnitt-System mit Szenenwechseln, Motion-Tracking oder frei animierten Übergängen.
- FFmpeg-Filter und Videoqualität müssen mit dem installierten Windows-Build auf dem Ziel-PC getestet werden.


### Schnellnavigation und Bedienung
- Mit **Strg+Umschalt+P** öffnest du die neue Schnellnavigation. Suche nach Chat, Code-Hilfe, Video-Clips oder Einstellungen.
- Pfeiltasten wechseln den markierten Bereich, Enter öffnet ihn und Escape schließt die Palette.
- Auf schmaleren App-Fenstern wird die Seitenleiste kompakt und zeigt die wichtigsten Symbole weiterhin direkt an.
- Animationen werden reduziert, wenn Windows bzw. das Betriebssystem „Bewegung reduzieren“ aktiviert hat.
- Die optionale Video-Bildanalyse erkennt unterstützte lokale Vision-Modelle auch dann, wenn Ollama sie erst nach dem Öffnen des Clip-Bereichs meldet. Eine manuell geänderte Auswahl bleibt erhalten.


### Automatische Clip-Einrichtung
- Beim Start über `Start-TasseAI.cmd` prüft Tasse AI FFmpeg, FFprobe, whisper.cpp und das Whisper-Modell.
- Fehlende Dateien werden einmalig aus den offiziellen FFmpeg-/whisper.cpp-Releases und dem mehrsprachigen Whisper-Modell-Repository geladen.
- Downloads werden mit SHA-256-Prüfsummen kontrolliert. Installierte Dateien liegen im Benutzerordner `%LOCALAPPDATA%\TasseAI`; beim nächsten Start werden gültige Dateien wiederverwendet.
- Das Erstsetup lädt ungefähr 650–700 MB herunter. Internetzugang ist dafür nur beim ersten Einrichten bzw. bei beschädigten/fehlenden Dateien nötig.
- Der Start kann ohne diese Komponenten nicht bis zur fertigen App fortfahren, falls der Download fehlschlägt. Die Setup-Logdatei nennt dann den Grund.

### Code-Ausgabe speichern und Debugging
- Jeder mehrzeilige Codeblock im Chat hat eine eigene Aktion **Als Datei speichern**. Sie speichert nur den Codeblock mit einer passenden Dateiendung, nicht den übrigen Antworttext.
- Die bisherige Aktion **Als Datei speichern** unter der kompletten Chatantwort bleibt für ganze Antworten bestehen.
- In der Code-Hilfe gibt es ein separates Feld für Fehlermeldungen, Stacktraces und Konsolenausgaben. Der Coding-Agent soll erst die Ursache nachvollziehen und danach eine kleine Korrektur samt passendem Test vorschlagen.
- Test- und Build-Befehle benötigen weiterhin deine ausdrückliche Bestätigung; Vorschläge sind keine bereits ausgeführten Tests.


## Creator- und Medien-APIs

Tasse AI kann optionale Dienste für Pexels-Mediensuche, DeepL-Übersetzung, Notion, Discord, Twitch, TikTok-Drafts, Hugging Face und GitHub Actions verbinden. Für Cloud-Bild- und Videogenerierung ist fal integriert; die lokale Forge/Stable-Diffusion-Generierung bleibt verfügbar. API-Einrichtung, Berechtigungen, Datenschutz und Preishinweise stehen in [API-INTEGRATIONS.md](API-INTEGRATIONS.md).

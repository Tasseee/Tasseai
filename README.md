# Tasse AI 0.3.0 Alpha – Local AI Workspace

Tasse AI ist eine Windows-Desktop-Anwendung auf Basis von **Node.js, Electron, React und Vite**. Chat, Coding-Agent und Multi-Agent verwenden lokale Modelle über Ollama unter `http://127.0.0.1:11434`. Es sind keine OpenAI-, ChatGPT-, DeepSeek- oder sonstigen Cloud-LLM-API-Schlüssel erforderlich.

## Windows-11-Schnellstart

1. Das ZIP in einen neuen Ordner entpacken.
2. `Start-TasseAI.cmd` doppelklicken.
3. Das Setup stellt Node.js im Benutzerprofil bereit, prüft/startet Ollama, lädt das Qwen3-GGUF von einem fest gepinnten Hugging-Face-Commit, verifiziert SHA-256, importiert das Modell mit `ollama create`, installiert npm-Abhängigkeiten, bereitet Electron vor, führt Tests aus und erstellt den Vite-Build.
4. Nach erfolgreichem Setup wird Tasse AI gestartet.

Das Setup verwendet keinen `ollama pull` für das Startmodell. Dadurch wird der zuvor beobachtete Registry-401-Pfad vermieden. Der GGUF-Download benötigt beim ersten Start Internet; danach läuft die lokale LLM-Inferenz auf dem PC. Die Anwendung benötigt normalerweise keine dauerhaften Administratorrechte.

**Hinweis:** Dieser Quellcode wurde in einer Linux-Entwicklungsumgebung statisch geprüft und getestet. Der Windows-PowerShell-Setupablauf, der Electron-Installer, der sichtbare Windows-Desktopstart und die GPU-Inferenz müssen auf deinem Windows-PC ausgeführt werden. Es wird nicht behauptet, dass diese Umgebungsprüfungen bereits hier erfolgt sind.

## Die vier Chat-Modi

- **Schnell:** normale Unterhaltung ohne erzwungenes Reasoning; für Begrüßungen, Erklärungen und kurze Fragen.
- **Nachdenken:** schaltet natives Modell-Reasoning ein, sofern das ausgewählte Modell es unterstützt (aktuell insbesondere Qwen3 und DeepSeek-R1). Die UI zeigt Fortschritt und die abschließende Antwort, keine verborgenen internen Gedankengänge.
- **Deep Research:** führt mehrere öffentliche Websuchen aus, öffnet eine begrenzte Anzahl öffentlicher HTTPS-Quellen, extrahiert begrenzte Textauszüge und lässt das lokale Modell eine quellenbasierte Analyse erstellen. Die verwendeten Quellen werden anschließend angezeigt.
- **Coding:** verwendet einen Coding-orientierten Systemprompt für HTML, CSS, JavaScript/TypeScript, React, Node.js, Python, Lua/Luau, Java, C#, C/C++, Go, Rust, PHP, Ruby, SQL, JSON, YAML, XML und PowerShell. Für dateiübergreifende Projektarbeit ist das Coding Studio vorgesehen.

Deep Research ist keine LLM-Cloud-API, benötigt jedoch normales Internet und sendet Suchbegriffe an DuckDuckGo sowie Seitenabrufe an die ausgewählten öffentlichen Websites. Private, lokale und reservierte Netzwerkziele werden blockiert. Inhalte der gefundenen Seiten werden als nicht vertrauenswürdige Quelldaten behandelt.

## Funktionen in 0.3.0 Alpha

### Chat, Verlauf und Gedächtnis
- Streaming-Chat mit Markdown- und Codeblockdarstellung.
- Vier Modusschalter: Schnell, Nachdenken, Deep Research und Coding.
- Lokaler Gesprächsverlauf mit Laden, Löschen und neuem Chat.
- Globales Gedächtnis und projektbezogene Notizen. Einträge werden nur auf ausdrückliche Nutzeraktion gespeichert.
- Gesprächs- und Notizdaten werden lokal im Electron-User-Data-Ordner gespeichert.

### Coding Studio und Agent
- Projektordner über den nativen Windows-Ordnerdialog auswählen.
- Dateibaum, Dateisuche, Monaco-Editor und Syntaxhervorhebung für viele verbreitete Sprachen.
- Coding-Agent mit Plan, Projektdateisuche, gezieltem Zeilenlesen, vollständigen Änderungsvorschlägen und präzisen Patch-Vorschlägen.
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
- Installierte lokale Ollama-Modelle anzeigen, weitere Modell-Tags herunterladen und Modelle entfernen.
- Lokale GGUF-Datei über den nativen Dateidialog importieren (`ollama create`).
- Erkennt CPU, logische Kerne, RAM und – falls `nvidia-smi` verfügbar ist – NVIDIA-GPU und VRAM.
- Kontextgrößen können in den Einstellungen angepasst werden. Größere Kontextfenster benötigen deutlich mehr RAM/VRAM.
- Bei Registry-Problemen kann der direkte lokale GGUF-Import als Alternative verwendet werden. Der Modellmanager kann Registry-Downloads nicht unabhängig vom installierten Ollama-Registry-Zugang garantieren.

### Multi-Agent
- Sequenzieller Ablauf: **Planner → Implementer → Reviewer**.
- Der Planner erstellt Schritte, der bestehende Coding-Agent erzeugt Änderungsvorschläge, der Reviewer prüft Diff-Auszüge und nennt Risiken/Folgeprüfungen.
- In dieser Alpha-Version laufen die Rollen nacheinander und verwenden dasselbe ausgewählte lokale Modell. Es handelt sich nicht um parallele Modelle oder drei separate KI-Dienste.
- Der Reviewer markiert die Aufgabe erst nach seiner Prüfung als abgeschlossen.

### Windows-PC-Agent
- Kann den ausgewählten Projektordner im Explorer öffnen, ausgewählte Projektdateien mit der Windows-Standardanwendung öffnen und eine kleine feste Liste freigegebener Anwendungen (Editor, Rechner, Explorer) starten.
- Jede Aktion wird separat bestätigt.
- Dies ist bewusst **kein uneingeschränkter Desktop-Klickagent**. Beliebige Fenster bedienen, Tastatur-/Mausautomatisierung und Adminaktionen sind in 0.3.0 Alpha nicht enthalten.

### Sprache
- Sprachausgabe verwendet die verfügbare Chromium-/Windows-Speech-Synthesis-Stimme.
- Spracheingabe nutzt die verfügbare Web-Speech-Recognition-Implementierung, sofern sie in Electron/Windows bereitsteht. Je nach Windows-/Chromium-Konfiguration kann die Spracherkennung einen externen Sprachdienst verwenden. Vollständig lokale Whisper-/Piper-Sprachverarbeitung ist in dieser Alpha noch nicht enthalten.

## Modelle und Hardware

Das Setup installiert `qwen3:4b` als Startmodell aus einer geprüften GGUF-Quelle. Weitere Modelle können im Modellmanager ausgewählt/importiert werden. Für den aktuellen Zielrechner (16 GB RAM, NVIDIA GTX 1660 SUPER mit 6 GB VRAM) ist 4K Kontext ein konservativer Startwert; 8K kann nach einem Leistungstest ausprobiert werden. Ein kleines lokales Modell ist nicht auf dem Leistungsniveau großer Cloud-Modelle. Qualität und Geschwindigkeit hängen von Modell, Quantisierung, RAM, VRAM und Kontextfenster ab.

## Technischer Aufbau

- Renderer: React 19, Vite 7, TypeScript-kompatibles JSX und Monaco Editor.
- Desktop-Main: Electron 45 und Node.js.
- Local LLM runtime: Ollama HTTP API auf Loopback.
- Persistenz: lokale JSON-Stores für Chats und Gedächtnis (atomarisierte, serialisierte Schreibvorgänge).
- Workspace: lokale Datei- und Proposal-Services, Backups, SHA-256-Revisionsprüfung.
- Git/PC/Preview/Hardware/ModelManager/MultiAgent: Electron-Main-Services hinter einer schmalen Preload-Bridge.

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
- Die PC-Aktionen sind auf eine feste Allowlist und bestätigte Datei-/Ordneröffnungen begrenzt.
- Spracherkennung kann je nach Windows-/Chromium-Konfiguration Netzwerkdienste verwenden.
- Das Setup löscht, verschiebt oder erneuert keine privaten Ollama-Schlüssel.

## Tests und bekannte Grenzen

`npm test` führt automatisierte Node-Tests aus. Der lokale Testlauf für diese Lieferung: **39 Tests bestanden, 0 fehlgeschlagen**. Zusätzlich wurden Node-Syntaxprüfungen und TypeScript-Parserprüfungen für JSX ausgeführt.

In der hier verwendeten Arbeitsumgebung war kein vollständiger npm-Dependency-Installationslauf möglich; daher wurde kein echter Vite-Produktionsbuild, kein Electron-Windows-Fensterstart und kein Test der NVIDIA-GPU-Inferenz behauptet. Diese Prüfungen erfolgen beim ersten Start über das Windows-Setup auf dem Ziel-PC.

## Offizielle Modell-/Runtime-Quellen

- Qwen3 GGUF: https://huggingface.co/Qwen/Qwen3-4B-GGUF
- Ollama GGUF-Import: https://github.com/ollama/ollama/blob/main/docs/import.mdx
- Ollama Windows: https://ollama.com/download/windows
- Electron: https://www.electronjs.org/docs/latest/

# Tasse AI 0.3.0 Alpha – Testbericht

## Automatisierte Tests

- `node --test tests/*.test.cjs`: **39 bestanden, 0 fehlgeschlagen**.
- Workspace-Pfadschutz, Symlink/Junction-Abwehr und Ausschluss von Geheimnisdateien.
- Change Proposals, Dateirevisionen, Backups, explizite Freigabe und Undo.
- Agent-Pläne, gezieltes Lesen, große Datei-Patches und Verbot automatischer Schreib-/Shell-Ausführung.
- Lokale Ollama-Modell-Tags und explizite Reasoning-Steuerung.
- Electron-Download-/Startprüfung und Software-Rendering-Standard.
- Chat-/Gedächtnisspeicherung bei parallelen Schreibvorgängen.
- Deep-Research-URL-Schutz gegen private/Loopback-Adressen und Weiterleitungen.
- Live-Preview-Zugriffsschutz.
- Multi-Agent-Abschluss erst nach Reviewer-Prüfung.
- Windows-Setup mit gepinntem Qwen-GGUF, SHA-256-Prüfung und lokalem Ollama-Import.

## Statische Prüfungen

- Node-Syntaxprüfung der Electron-Main-/Preload-/Service-/Script-Dateien.
- JSX/JavaScript-Parserprüfung der Renderer-Dateien.
- Testmetadaten und Release-Dokumentation auf 0.3.0 aktualisiert.

## Nicht ausgeführt / bekannte Grenzen

- Kein vollständiger `npm install` und damit kein verifizierter Vite-Produktionsbuild in dieser Umgebung.
- Kein echter Electron-Desktopstart auf Windows 11.
- Kein echter Ollama-Modelllauf und keine GPU-Performance-Messung auf der GTX 1660 SUPER.
- Windows-spezifische PC-Aktionen und optionale Git-Integration müssen auf dem Ziel-PC mit installierten Programmen getestet werden.
- Deep Research benötigt normalen Webzugriff; lokale LLM-Zusammenfassung bleibt auf Ollama.
- Spracheingabe kann den in Chromium/Windows verfügbaren Speech-Dienst nutzen; vollständig offline Whisper/Piper ist nicht enthalten.
- PC-Agent hat nur eine begrenzte Allowlist und ist keine freie Maus-/Tastatur-Automatisierung.
- Multi-Agent ist in dieser Alpha sequenziell und nutzt ein lokales Modell, nicht mehrere parallel geladene Modelle.


## Tasse AI 0.4.0 Alpha Preview – Clip Studio

Zusätzlich wurden neun Node-Testfälle für die Clip-Hilfsfunktionen ergänzt: SRT-Parsing, fehlerhafte Untertitel, Zeitformatierung, Chunk-Aufteilung, Zeit-/Dauergrenzen, ungültige Zeitstempel, überlappende Clip-Kandidaten, SRT-Zeitverschiebung und sichere Dateinamen.

Diese neuen Tests sind mit dem Commit noch nicht durch eine CI-Ausführung bestätigt. Ein GitHub-Actions-Workflow wurde ergänzt, der Tests, Vite-Renderer-Build und Node-Syntaxchecks bei Pushes auf main und feat/* sowie bei Pull Requests nach main ausführt.

Die vorherigen 39 Tests beziehen sich auf den ursprünglichen Stand 0.3.0 Alpha. Sie dürfen nicht als Ergebnis eines Laufs der 0.4.0-Branch-Version verstanden werden.

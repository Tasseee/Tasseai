# Build-Status Tasse AI 0.3.0 Alpha

## Geprüft
- `node --test tests/*.test.cjs`: 39/39 Tests bestanden.
- `node --check` für Electron CJS-Dateien, Setup-/Entwicklungsskripte und Testdateien.
- TypeScript-Parserprüfung für 6 Renderer-JS/JSX-Dateien.
- Archivprüfung nach Erstellung.

## Nicht erfolgreich / nicht ausgeführt
- `npm install --no-audit --no-fund` hat in der isolierten Build-Umgebung das Zeitlimit erreicht; `node_modules` wurde nicht vollständig angelegt.
- Daher schlägt `npm run build` hier erwartungsgemäß mit `vite: not found` fehl. Das ist kein gemeldeter Quellcode-Buildfehler, sondern die Folge fehlender installierter Abhängigkeiten.
- Kein echter Electron-Start auf Windows 11 und kein Ollama-/GTX-1660-SUPER-Lauftest.

## Erforderliche Prüfung auf dem Windows-PC
1. `Start-TasseAI.cmd` starten; das Setup installiert die npm-Abhängigkeiten.
2. Nach erfolgreicher Einrichtung sollte `npm test` erneut ausgeführt und `npm run build` erfolgreich beendet werden.
3. Anschließend Schnellmodus, Nachdenken (Qwen3), Deep Research, Coding Studio, Live Preview, Git, Modellmanager, Multi-Agent, PC-Aktionen und Sprachfunktionen einzeln testen.


## Clip Studio – 0.4.0 Alpha Preview
- Neue transkriptbasierte Clip-Pipeline, lokale Tool-Konfiguration und Clip-Exportoberfläche ergänzt.
- Zusätzliche Unit-Tests für SRT-Parsing, Chunking, Zeitgrenzen, Deduplizierung und Untertitel-Zeitverschiebung hinzugefügt.
- Der Testlauf dieser neuen Branch-Version ist noch auszuführen. Die vorherigen 39 Tests beziehen sich auf 0.3.0 Alpha.
- FFmpeg-/whisper.cpp-Integrationslauf, echter Windows-Export, Audio-/Transkriptqualität und Electron-UI müssen auf Windows 11 geprüft werden.


## CI-Konfiguration
- GitHub Actions Workflow: .github/workflows/ci.yml
- Prüft Node-Tests, Vite-Renderer-Build und Syntax der Electron-/Script-/Testdateien.
- Der Workflow wurde für Pushes auf main und feat/* sowie Pull Requests nach main eingerichtet.
- Ergebnis dieser Branch-Version erst nach Ausführung des Workflows bestätigen.

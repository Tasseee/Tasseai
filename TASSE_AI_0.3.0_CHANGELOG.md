# Tasse AI 0.3.0 Alpha – Änderungsprotokoll

## Chat-Modi
- Vier auswählbare Modi: Schnell, Nachdenken, Deep Research und Coding.
- Reasoning wird nur bei ausdrücklicher Auswahl eingeschaltet und nur für lokal unterstützte Modelle angefragt.
- Deep Research führt drei Suchvarianten aus, ruft begrenzte öffentliche HTTPS-Seiten ab, zeigt Quellen im Chat an und synthetisiert lokal über Ollama.
- Research-Seitenabrufe blockieren private/interne IP-Adressen und prüfen Weiterleitungen erneut.

## Coding Studio
- Projektbezogene Gedächtnisnotizen und globales Gedächtnis.
- Live-HTML/CSS/JS-Vorschau über lokalen, tokenisierten Preview-Server mit Workspace-Overlays und Sandbox-iframe.
- Git Status, Diff, Log und bestätigte Commits.
- Intelligenter Coding-Modell-Fallback: bevorzugt installiertes kleines Coding-Modell, danach Qwen3 oder ein anderes installiertes lokales Modell.
- Nach fehlgeschlagenen bestätigten Tests kann die Ausgabe an den Coding-Agenten gegeben werden, der Diagnose und Patch-Vorschläge erstellt.

## Agenten und PC
- Multi-Agent-Ablauf Planner → Implementer → Reviewer. Abschluss wird erst nach der Reviewer-Prüfung gesendet.
- Begrenzter Windows-PC-Agent zum Öffnen des ausgewählten Projektordners, von Projektdateien und freigegebenen Windows-Apps.
- Sprachaufnahme über verfügbare Web-Speech-Recognition und Sprachausgabe via Speech Synthesis. Offline-Sprachmodelle sind noch nicht enthalten.

## Modellmanager und Hardware
- Ollama-Modellverwaltung inkl. lokalem GGUF-Import.
- Hardwareprofil mit CPU, RAM, NVIDIA-GPU und VRAM, sofern `nvidia-smi` verfügbar ist.
- Automatische Modellwahl berücksichtigt nur tatsächlich installierte lokale Modelle.

## Qualität und Sicherheit
- Serielle atomare Speicherung von Chatverlauf und Gedächtnis, um parallele Schreibvorgänge nicht zu verlieren.
- Research-SSRF-Schutz für private und reservierte Netzwerkadressen sowie manuelle Weiterleitungsprüfung.
- Zusätzliche Tests für Speicherparallelität, Preview-Sandbox-Pfade, Research-URL-Schutz und Multi-Agent-Reihenfolge.
- 39 automatisierte Tests bestanden, 0 fehlgeschlagen; Node-/JSX-Syntaxchecks bestanden.

## Noch Alpha / nicht vollständig
- Multi-Agent-Rollen laufen sequenziell über dasselbe lokale Modell, nicht parallel über mehrere Modelle.
- PC-Agent kann keine beliebigen Fenster frei bedienen und hat keine uneingeschränkten Adminrechte.
- Speech Recognition kann systembedingt externe Windows-/Chromium-Sprachdienste verwenden; Whisper/Piper offline sind nicht integriert.
- Kein echter Windows-Electron-/GPU-/Vite-Build-Test in der Entwicklungsumgebung durchgeführt.

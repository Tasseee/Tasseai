# Tasse AI 0.2.6 – Electron-Start und schwarzes Fenster

## Was sich geaendert hat

- Der Electron-Binary-Download wird vor dem App-Fenster explizit ueber das offizielle `install-electron --no`-Hilfsprogramm gestartet.
- Das Setup prueft danach, ob `electron.exe`, `electron.dll` und die Ressourcen vorhanden sind und ob `electron.exe --version` exakt zur installierten npm-Version passt.
- Der Download hat zwei Versuche mit jeweils maximal 15 Minuten und ein separates Protokoll unter `%LOCALAPPDATA%\TasseAI\logs\electron-install.log`.
- Electron startet nicht mehr mit einer fehlenden oder unvollstaendigen Binärdatei.
- Unter Windows wird standardmaessig Software-Rendering verwendet, um haeufige Chromium-/Treiberprobleme mit schwarzen Fenstern zu umgehen. Ollama/CUDA-Inferenz ist ein separater Prozess und bleibt davon unberuehrt.
- Das Fenster wird erst nach dem Laden eingeblendet. Fehler beim Seitenladen, Renderer-Abstuerze, Konsolenfehler und eine leere React-Oberflaeche werden protokolliert und als sichtbare Diagnose angezeigt.
- `Start-TasseAI-GPU.cmd` erlaubt einen gesonderten Test mit Hardware-Rendering, falls Software-Rendering auf dem betreffenden PC langsamer ist.
- Das Setup prueft npm-Abhaengigkeiten und ueberspringt eine erneute Installation nur, wenn die Paketdatei unveraendert und alle Kernabhaengigkeiten vorhanden sind.

## Start auf Windows 11

1. Die ZIP-Datei in einen neuen Ordner entpacken.
2. `Start-TasseAI.cmd` doppelklicken.
3. Das Fenster offen lassen, bis Setup und Modellimport abgeschlossen sind.
4. Wenn Electron nicht geladen werden kann, den Inhalt von `%LOCALAPPDATA%\TasseAI\logs\electron-install.log` senden.
5. Wenn das Fenster sichtbar, aber schwarz bleibt, den Pfad zur `electron-main.log` aus der Fehlerdiagnose senden.

## Teststatus

- 31/31 automatisierte Node-Tests bestanden.
- `node --check` fuer Electron Main, Setup-Skripte und Dev-Start bestanden.
- Kein vollstaendiger Windows-Electron-Build in dieser Linux-Umgebung; Download, Renderer und GUI muessen auf dem Ziel-PC bestaetigt werden.

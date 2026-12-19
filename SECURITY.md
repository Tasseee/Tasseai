# Sicherheitsmodell

- Electron Renderer hat kein Node-Integration und erhält nur explizite Methoden via `contextBridge`.
- IPC-Aufrufe werden auf den einzigen Hauptframe des App-Fensters begrenzt.
- Ollama-Zugriff ist Loopback-only.
- Workspace-Pfade werden normalisiert, Symlinks/Junctions abgewiesen, und Root-Identität wird vor Operationen erneut geprüft.
- Secret-Dateinamen und gängige generierte Verzeichnisse werden nicht indexiert; diese Pfade sind auch für direkte Lese-/Schreibaufrufe gesperrt.
- Agent-Antworten werden als JSON validiert; sie werden nie direkt als Code ausgeführt.
- Dateischreibvorgänge benötigen eine explizite Proposal-Freigabe, Revision-Prüfung und Backup.
- Terminalbefehle müssen aus einer festen Allowlist stammen und vom Nutzer separat bestätigt werden. Keine Modellantwort wird direkt an eine Shell übergeben.
- Die HTML-Vorschau läuft in einem sandboxed iframe ohne Scripts, Netzwerkzugriff oder Node-Integration.

Grenzen: Node.js-Dateisystemoperationen können unter Windows keinen vollständigen atomaren Schutz gegen einen lokalen Angreifer garantieren, der gleichzeitig Reparse Points austauscht. Für eine Produktionsfreigabe sind Windows-ACL-/Handle-basierte Tests und Code-Signierung erforderlich. Führe in geöffneten fremden Projekten keine Build-/Testbefehle aus, wenn du den Projektinhalt nicht vertraust.

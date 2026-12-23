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


## Externe Threat-Intelligence-Integrationen

Tasse AI stellt optionale Abfragen bei folgenden Diensten bereit:

- VirusTotal: Datei-Hash-Abfrage; vollständiger Datei-Upload nur nach separater Zustimmung.
- MalwareBazaar und ThreatFox: SHA-256-Reputationsabfrage über einen persönlichen abuse.ch-API-Key; es wird kein Dateinhalt übertragen.
- URLhaus und Google Safe Browsing: URL-Reputationsprüfung nur nach ausdrücklicher Bestätigung der eingegebenen URL.
- urlscan.io: separate, vom Benutzer gestartete Webseitenanalyse; Sichtbarkeit ist auswählbar und standardmäßig privat.
- OSV.dev: Paketname, Version und Ecosystem werden zur Abfrage bekannter Abhängigkeitsschwachstellen übertragen.
- OpenSSF Scorecard: Abfrage veröffentlichter Sicherheitsbewertungen für öffentliche GitHub-Repositories.

API-Schlüssel werden mit Electron safeStorage verschlüsselt. Ist die sichere Verschlüsselung nicht verfügbar, verweigert Tasse AI das Speichern. Es gibt keine automatische Dateiübermittlung an die externen Dienste. „Kein Treffer“ bedeutet nicht, dass eine Datei, URL oder Abhängigkeit garantiert sicher ist.

Die Nutzung unterliegt jeweils den Nutzungsbedingungen und Tarifgrenzen des Anbieters. Google Safe Browsing ist laut Google für nicht-kommerzielle Nutzung vorgesehen; für kommerzielle Anwendungen ist ein passender Dienst/Tarif zu wählen. urlscan.io bietet unterschiedliche Sichtbarkeitsstufen. Vertrauliche URL-Parameter sollten nicht an externe Scanner weitergegeben werden.

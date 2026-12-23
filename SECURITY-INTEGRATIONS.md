# Externe Security-Integrationen

Diese optionalen Integrationen sind verfügbar, wenn der Nutzer eigene API-Schlüssel einträgt:

| Dienst | Zweck | Übertragene Daten |
|---|---|---|
| VirusTotal | Datei-Hash-Abfrage / optionaler Upload | Erst SHA-256; Datei-Bytes nur nach separater Bestätigung |
| MalwareBazaar | bekannte Malware-Dateien finden | SHA-256 |
| ThreatFox | Malware-/C2-Indikatoren zu Datei-Hashes finden | SHA-256 |
| URLhaus | bekannte Malware-URLs finden | URL nach Bestätigung |
| Google Safe Browsing | Phishing-/Malware-URLs finden | URL nach Bestätigung |
| urlscan.io | Webseite in externer Umgebung analysieren | URL; Sichtbarkeit auswählbar, standardmäßig privat |
| OSV.dev | bekannte Paket-Schwachstellen prüfen | Ecosystem, Paketname, Version |
| OpenSSF Scorecard | veröffentlichte Sicherheitsbewertung | GitHub-Repository-Adresse |

## API-Schlüssel einrichten

- abuse.ch: Ein persönlicher Auth-Key deckt MalwareBazaar, ThreatFox und URLhaus ab: https://auth.abuse.ch/
- Google Safe Browsing: API-Key über das Google Cloud-Projekt einrichten. Die Safe Browsing API ist laut Google für nicht-kommerzielle Nutzung bestimmt: https://developers.google.com/safe-browsing/v4/get-started
- urlscan.io: API-Key in den Profileinstellungen erzeugen: https://urlscan.io/user/profile/
- VirusTotal: API-Key in den Account-Einstellungen: https://www.virustotal.com/gui/my-apikey
- OSV.dev und OpenSSF Scorecard benötigen für diese Abfragen keinen persönlichen Schlüssel.

## Datenschutz und Grenzen

- Schlüssel werden ausschließlich verschlüsselt per Electron safeStorage in den App-Daten gespeichert.
- Wenn sichere Verschlüsselung auf dem Gerät nicht verfügbar ist, wird der Schlüssel nicht persistiert.
- Hash-Abfragen senden niemals die Datei selbst.
- Dateiuploads an VirusTotal benötigen eine separate, zweite Zustimmung.
- urlscan.io wird erst nach gesonderter Nutzeraktion aufgerufen. Private ist die Voreinstellung; Unlisted und Public müssen aktiv ausgewählt werden.
- URL-Abfragen können vollständige URLs einschließlich Pfad und Query-Parametern offenlegen. Vor dem Bestätigen keine vertraulichen Zugangstoken oder privaten Links verwenden.
- OSV.dev erhält nur den angegebenen Paketnamen, die Version und das Ecosystem; kein Quellcode wird hochgeladen.
- Scorecard liefert nur Ergebnisse für Projekte, deren Bewertungen bereits veröffentlicht wurden. Nicht gefundene Projekte wurden dadurch nicht als unsicher bewertet.
- Ein negatives Ergebnis oder ein fehlender Treffer ist keine Sicherheitsgarantie. Die Integrationen ersetzen nicht Windows Defender oder eine lokale Endpoint-Security-Lösung.
- Die Anbieter haben eigene Limits, Nutzungsbedingungen und Datenschutzregeln. Vor einer kommerziellen Nutzung müssen die jeweils passenden Tarife und Bedingungen geprüft werden.

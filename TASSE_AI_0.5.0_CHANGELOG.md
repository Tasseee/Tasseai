# Tasse AI 0.5.0 Alpha 1

## Neues: Coding-Agent mit Review-Schleife
- Jeder vom Agenten erzeugte Dateiänderungsvorschlag wird vor dem Anzeigen in einem zweiten lokalen Modellaufruf unabhängig gegen die Aufgabe geprüft.
- Konkrete blocker-/major-Befunde verwerfen den Vorschlag. Der Agent liest die Datei erneut und erstellt einen korrigierten Entwurf.
- Nach zwei Korrekturschleifen werden verbleibende Befunde sichtbar als manuell zu prüfender Vorschlag markiert.
- Der Agent schlägt nach Codeänderungen passende Test-/Build-Befehle vor. Terminal-Befehle laufen nur nach einzelnem Nutzer-Okay.
- Coding Studio zeigt Review-Status und konkrete Befunde am Ereignisprotokoll.

## Neues: Video direkt im normalen Chat
- Videoimport direkt neben dem Chat-Eingabefeld.
- Mit einer Nachricht wie „Mach TikTok-Clips daraus“ startet die lokale Clip-Pipeline.
- Automatische Auswahl von Gaming/Minecraft-Profilen anhand des Prompts.
- Bis zu fünf vertikale Highlights werden vorbereitet; lokale Vision wird verwendet, wenn `qwen2.5vl:3b` installiert ist, ansonsten Transkript-/Zeitstempelanalyse.
- Export von MP4-Clips, Coverbildern, optional SRT und Beschreibungstexten.
- Zusätzliches `TIKTOK-POSTPAKET.txt` mit Clip-Dateinamen, Titeln, Hashtags und Upload-Checkliste.
- Chat bietet Buttons zum Öffnen des Exportordners und der offiziellen TikTok-Uploadseite.

## Grenzen / Hinweise
- Keine automatische TikTok-Veröffentlichung und keine Speicherung von Zugangsdaten. Die Veröffentlichung erfolgt manuell durch den Nutzer.
- TikTok-Regeln können eine interne Nur-Eigenkonto-Upload-App ausschließen; eine offizielle Direct-Post-Integration wäre nur nach einer geeigneten App-Zulassung und Nutzerautorisierung zu prüfen.
- Der Self-Review ist eine zusätzliche Modellprüfung und keine Garantie für Fehlerfreiheit.
- Test-/Build-Skripte können beliebigen Projektcode ausführen und werden deshalb nur nach expliziter Bestätigung gestartet.
- Windows-11-Desktopstart, echte Medien-End-to-End-Verarbeitung und GPU-Verhalten müssen weiterhin auf dem Ziel-PC geprüft werden.


## Animation für laufende Arbeit
- Gemeinsame Generierungsanzeige mit rotierendem Orb, Ring, Schimmertext, drei Punkten und animiertem Fortschrittsstreifen.
- Chat zeigt tatsächliche Research-/Video-Statusmeldungen; bei normaler Chatgenerierung bleibt die Anzeige ehrlich bei „Antwort wird erstellt“.
- Coding Studio zeigt den letzten echten Agentenschritt (Suche, Datei lesen, Review, Testfreigabe, Multi-Agent-Rolle).
- Clip Studio zeigt tatsächliche Analyse- und Renderfortschritte.
- Berücksichtigt `prefers-reduced-motion`; es werden keine künstlichen Gedanken oder erfundenen Arbeitsschritte angezeigt.


## Einfacher Einstieg für Anfänger
- Navigation umbenannt in „Code-Hilfe“ und „Video-Clips“.
- Code-Hilfe startet mit vier verständlichen Beispielaufgaben, Projektordner-Auswahl und einer großen Aufgabe-Textbox.
- Dateibaum, Editor, Git, PC-Agent und Modellwahl sind in der Expertenansicht verfügbar.
- Video-Clips startet mit Video-Auswahl und einem einfachen Highlight-Button. Fünf vertikale Clips sind voreingestellt.
- Technische Medienprogramme und Detailoptionen sind standardmäßig ausgeblendet und bei Bedarf aufklappbar.
- Chat-Startseite erklärt, wie Videoimport und Coding funktionieren.


## CI für die Einsteigeroberfläche
- **63/63 Tests bestanden**.
- Vite-Renderer-Produktionsbuild und Node-Syntaxchecks erfolgreich.
- Lauf: https://github.com/Tasseee/Tasseai/actions/runs/50481116583

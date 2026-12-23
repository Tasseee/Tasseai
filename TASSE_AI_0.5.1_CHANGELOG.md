## Gemessene Modellnutzung
- Chat-Antworten übernehmen die echten Ollama-Abschlussmetriken für Prompt-Tokens, generierte Tokens, Ladezeit, Prompt-Auswertung und Generierungszeit.
- Bei Werkzeugnutzung werden die Werte über abgeschlossene Modellrunden addiert. Die Anzeige trennt tatsächliche Ollama-Messwerte weiterhin von den approximativen Token-Plan-Schätzungen.

## Artefaktbereich und Office-Export
- Chat-Antworten können in einen eigenen lokalen Artefaktbereich übernommen, umbenannt, bearbeitet, als Markdown-Vorschau geprüft und gelöscht werden.
- Der Artefaktbereich speichert Entwürfe im lokalen App-Profil, begrenzt Größe und Anzahl und benötigt keinen Cloud-Dienst.
- DOCX-, PDF-, PPTX- und XLSX-Exporte werden lokal mit dem nativen Speicherdialog erzeugt. DOCX behält einfache Überschriften, Absätze und Listen; PDF erstellt druckbare Seiten; PPTX erzeugt Folien aus Überschriften und Textabschnitten; XLSX übernimmt Markdown-Tabellen oder JSON-Datensätze in Zellen.
- Die Exportformate werden mit eingebauten Node-Funktionen erstellt, ohne externe Office- oder Dokumenten-API.
- Der Export bildet Text- und Tabelleninhalte ab. Eingebettete Bilder, komplexe Markdown-Formatierung oder Diagramme werden nicht in jedem Format vollständig übernommen.

## Offline-Sprachgespräch
- Die Chat-Sprachaufnahme verwendet jetzt MediaRecorder und ein lokales Whisper.cpp-Modell statt der Chromium-SpeechRecognition-API, die je nach System externe Spracherkennungsdienste verwenden kann.
- Eine Aufnahme endet nach erkannter Sprechpause oder spätestens nach 25 Sekunden. Whisper transkribiert lokal über das bereits eingerichtete FFmpeg-/Whisper-Setup; temporäre Audiodateien werden nach der Transkription gelöscht.
- Sprachmodus sendet das Transkript automatisch an das lokale Chatmodell, liest die Antwort mit einer lokalen Systemstimme vor und startet anschließend die nächste Aufnahme.
- Für lokale Spracheingabe werden FFmpeg, whisper-cli und das GGML-Whisper-Modell benötigt. Die Mikrofonfreigabe bleibt eine Betriebssystemberechtigung.
- Mikrofonaufnahmen werden im Chat automatisch nach rund einer Sekunde erkannter Sprechpause oder spätestens nach 25 Sekunden beendet; manuelle Aufnahme kann jederzeit gestoppt werden.


## Semantische Suche und Agenten-Orchestrierung
- Die lokale Projektsuche kann zusätzlich zu exakten Begriffen semantische Embeddings aus Ollama verwenden. Sie kombiniert Cosine-Ähnlichkeit, Trefferabdeckung, Dateipfad und exakte Phrasen.
- Die Embedding-Indizierung ist lokal, speicherresident und pro Projekt-/Modellkombination zwischengespeichert. Geänderte Dateien werden anhand ihrer Revision inkrementell neu eingebettet; unveränderte Dateien behalten ihre Vektoren. Projektdateien bleiben untrusted Daten.
- Als optionales kleines Embedding-Modell ist EmbeddingGemma 2 270M im Modellkatalog verfügbar. Ohne installiertes Embedding-Modell fällt die Suche transparent auf die bisherige lexikalische Suche zurück.
- Mehrere ausschließlich lesende Websuche-/Webseitenaufrufe einer Tool-Runde können parallel laufen. PC-, Desktop- und sonstige Aktionen bleiben strikt sequenziell.
- Strukturierte Agenten-Aufgaben dürfen den vollen Qwen3.8-Kontext von 262.144 Tokens verwenden, wenn das gewählte Hardwareprofil dies zulässt.
- Die Antwortanweisung enthält eine stille Prüfung auf Vollständigkeit, Rechenfehler, Quellenbezug und unbelegte Aktionsbehauptungen.
- Der Coding-Agent nutzt semantische Projekttreffer zusätzlich zu Manifesten und Dateiliste als untrusted Planungshinweise. Die Treffer werden nicht als vollständig gelesene Dateien markiert; vor Änderungen muss der Agent weiterhin die vollständige Datei lesen.
- Der Coding-Agent kann bei ausdrücklich entsprechend groß gewähltem Hardwarekontext bis zu 262.144 Kontext-Tokens an Ollama übergeben; Dateiauswahl und Zeichenbudgets bleiben weiterhin begrenzt.


## Inferenzgeschwindigkeit
- Ein wählbares Schnellprofil bevorzugt für normale Textchats Qwen3.8 27B Q4, wenn Q4 installiert und das Q8-Modell ausgewählt ist. Bildanfragen bleiben beim gewählten Vision-Modell.
- Im Schnellprofil wird der Chat-Kontext auf maximal 8.192 Tokens begrenzt; das Profil ändert nicht dauerhaft die gespeicherte Kontextgröße und reduziert nicht das Antwort-Tokenbudget.
- Chat-, Tool- und strukturierte Anfragen halten das Modell 30 Minuten geladen, um erneute Modell-Ladevorgänge bei Folgeanfragen zu verringern.
- Einstellungen zeigen über Ollamas Laufzeitstatus den GPU-/CPU-Anteil des geladenen Modells und bieten einen lokalen Warmup-Benchmark mit gemessener Ausgabe-Tokens/s und Prompt-Tokens/s.
- Der Benchmark ist eine Messung des eigenen Rechners, kein versprochener Leistungswert.


## Visuelle Antworten
- Flowcharts, Mermaid-Sequenzdiagramme und Mermaid-Gantt-Zeitpläne werden lokal als SVG gerendert und können exportiert werden. Gantt unterstützt Aufgaben mit Startdaten, Dauern in Tagen/Wochen und einfache Abhängigkeiten über \`after\`.
- \`chart\`-Codeblöcke unterstützen Balken-, Linien-, Kreis- und Streudiagramme. Das Dashboard-Format kombiniert Kennzahlen, Diagramme und erklärende Karten; Infografiken kombinieren Statistiken, Schritte und Hervorhebungen.
- CSV-/TSV-Codeblöcke werden als durchsuchbare Tabelle dargestellt. CSV- und TSV-Dateien können direkt im Artefaktbereich importiert werden. XLSX-Export übernimmt rohe CSV-Daten, Markdown-Tabellen und JSON-Datensätze.
- Die Visualisierungen laufen lokal, verwenden begrenzte Eingabegrößen und führen keine Inhalte aus. Die Mermaid-Unterstützung ist auf die dokumentierten Teilmengen beschränkt.

## Intelligente Tokenplanung
- Das Antwortbudget wird anhand des Modus und der Aufgabenmerkmale (kurze Antwort, ausführlich, Coding, Recherche, Schritte, Visualisierung und Mehrfachanforderungen) geschätzt und bleibt unter der vom Nutzer gesetzten Obergrenze.
- Vor dem Request wird der geschätzte Eingabeumfang des fertigen Prompts ermittelt. Eingabe, Antwortmaximum, Bildreserve und Sicherheitsabstand werden gegen das gewählte Kontextfenster gerechnet.
- Wenn der Platz knapp wird, behalten Systemregeln und aktuelle Nutzerfrage Vorrang; ältere Chat-Nachrichten sowie Zusatzkontext werden gekürzt oder ausgelassen.
- Unter jeder Antwort zeigt Tasse AI den geschätzten Eingabeumfang, das geplante Antwortmaximum, die bisherige geschätzte Ausgabe, Kontextauslastung und den Auswahlgrund.
- Die Anzeige kennzeichnet die Tokenwerte ausdrücklich als Schätzungen, da kein exakter Tokenizer für jedes installierte Ollama-Modell eingebaut ist. Das Modell kann deutlich früher stoppen.

# Tasse AI 0.2.8 – schnelle Standardantworten

## Behoben
- Qwen3 und DeepSeek-R1 wurden im normalen Chat zuvor automatisch mit aktiviertem Thinking-Modus aufgerufen. Das konnte einfache Nachrichten wie „hi“ minutenlang verzögern.
- Normaler Chat verwendet jetzt standardmäßig `think: false`. Tiefes Nachdenken ist optional und muss bewusst in der Chat-Leiste eingeschaltet werden.
- Strukturierte Coding-Agent-Aufrufe verwenden `think: false`, damit Plan-/Tool-JSON schneller und zuverlässiger geliefert wird.
- Chat-Ausgabelimit ist im Schnellmodus auf 2.048 Tokens begrenzt; im optionalen Tiefmodus auf 4.096.
- Standard-Kontextfenster von 8.192 auf 4.096 Tokens gesetzt – passend zum bisherigen GTX-1660-SUPER-Profil mit 6 GB VRAM.
- Modelfile, Chat, Coding-Ansicht und Agent verwenden denselben konservativen 4K-Startwert.

## Bedienung
- „Tiefes Denken: AUS“ ist der Standard für kurze Gespräche und schnelle Antworten.
- Für komplexe Fragen kann „Tiefes Denken: AN“ manuell eingeschaltet werden.
- Der Agent führt weiterhin seine Plan-/Tool-Schritte aus, aber ohne pro Tool-Aufruf unnötig lange Reasoning-Ausgaben anzufordern.

## Hinweis
Die tatsächliche Antwortgeschwindigkeit hängt von Modell, Kontext, GPU-Auslastung und CPU/GPU-Offload ab. Diese Änderung beseitigt die erzwungene Thinking-Anforderung; sie garantiert keine feste Antwortzeit.

# Ollama-Registry-Diagnose – Tasse AI 0.2.7

## Beobachtungen vom Windows-PC

- `GET /api/version` und `GET /api/tags` antworteten lokal über `127.0.0.1:11434`.
- Ollama erkannte die NVIDIA GeForce GTX 1660 SUPER mit 6 GB VRAM.
- Ein Manifest-Request mit `User-Agent: ollama/v0.40.24 (windows amd64)` lieferte HTTP 401.
- Derselbe Manifestpfad mit `User-Agent: TasseAI-Diagnostic/1.0` lieferte HTTP 200.
- Der manuelle Aufruf des Token-Endpunkts ohne Ollamas signierten Authorization-Header lieferte 401. Das ist kein gültiger Test des vollständigen Ollama-Authentifizierungsablaufs; Ollama signiert solche Token-Anfragen mit einem lokalen Ed25519-Schlüssel.

Die User-Agent-Differenz ist ein starker Hinweis auf ein Registry-/Client-spezifisches Verhalten, beweist aber allein nicht die vollständige Ursache von Ollamas Pull-Fehler. `/api/me` ist eine separate Konto-/Statusroute und wird nicht als Indikator für den Download verwendet.

## Änderung in 0.2.4 (beibehalten in 0.2.7)

Das Setup umgeht den problematischen Registry-Pull-Pfad vollständig:

1. Es lädt die offizielle Qwen3-4B-GGUF-Datei aus einem unveränderlichen Hugging-Face-Commit.
2. Es prüft die komplette Datei anhand der veröffentlichten SHA-256-Prüfsumme.
3. Es erstellt ein lokales Ollama-Modelfile mit 8.192 Kontext-Tokens.
4. Es führt `ollama create qwen3:4b -f Modelfile.qwen3` aus.
5. Es prüft `GET /api/tags`, bevor die Quelldatei gelöscht wird.

Der Chat und Coding-Agent verwenden danach das lokale Modell über `http://127.0.0.1:11434`. Es werden keine Cloud-KI-APIs aufgerufen.

## Offizielle Dokumentation

- Ollama GGUF-Import: https://github.com/ollama/ollama/blob/main/docs/import.mdx
- Qwen3-4B-GGUF: https://huggingface.co/Qwen/Qwen3-4B-GGUF/tree/bc640142c66e1fdd12af0bd68f40445458f3869b
- Ollama Auth-Signatur (Hintergrund): https://github.com/ollama/ollama/blob/main/server/auth.go

# Modell- und Lizenzhinweise

Tasse AI 0.2.7 lädt das Modell nicht über Ollamas Registry, sondern aus dem offiziellen Qwen-Hugging-Face-Repository und importiert es als lokale GGUF-Datei in Ollama.

- Modell: `Qwen/Qwen3-4B-GGUF`, Datei `Qwen3-4B-Q4_K_M.gguf`.
- Quantisierung: Q4_K_M, etwa 2,5 GB.
- Lizenz: Apache-2.0 laut Modellrepository.
- Gepinnter Repository-Commit: `bc640142c66e1fdd12af0bd68f40445458f3869b`.
- Erwartete SHA-256: `7485fe6f11af29433bc51cab58009521f205840f5b4ae3a32fa7f92e8534fdf5`.
- Quelle: https://huggingface.co/Qwen/Qwen3-4B-GGUF/tree/bc640142c66e1fdd12af0bd68f40445458f3869b

## Optionales Modell aus dem Ollama-Katalog

- Modell: `dolphin3:8b` (Dolphin 3.0 auf Basis von Llama 3.1 8B).
- Quantisierung/Größe: Q4_K_M, etwa 4,9 GB laut Ollama-Modellseite.
- Lizenz: Llama 3.1 Community License Agreement, wie auf der Ollama-Modellseite ausgewiesen.
- Quelle: https://ollama.com/library/dolphin3:8b

Die Lizenz der Tasse-AI-Anwendung ist von der Lizenz der geladenen Modellgewichte getrennt. Prüfe Modellbedingungen vor jeder Weitergabe oder kommerziellen Nutzung.

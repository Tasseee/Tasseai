undefined

## Offline-Sprachgespräch
- Die Chat-Sprachaufnahme verwendet jetzt MediaRecorder und ein lokales Whisper.cpp-Modell statt der Chromium-SpeechRecognition-API, die je nach System externe Spracherkennungsdienste verwenden kann.
- Eine Aufnahme endet nach erkannter Sprechpause oder spätestens nach 25 Sekunden. Whisper transkribiert lokal über das bereits eingerichtete FFmpeg-/Whisper-Setup; temporäre Audiodateien werden nach der Transkription gelöscht.
- Sprachmodus sendet das Transkript automatisch an das lokale Chatmodell, liest die Antwort mit einer lokalen Systemstimme vor und startet anschließend die nächste Aufnahme.
- Für lokale Spracheingabe werden FFmpeg, whisper-cli und das GGML-Whisper-Modell benötigt. Die Mikrofonfreigabe bleibt eine Betriebssystemberechtigung.
- Mikrofonaufnahmen werden im Chat automatisch nach rund einer Sekunde erkannter Sprechpause oder spätestens nach 25 Sekunden beendet; manuelle Aufnahme kann jederzeit gestoppt werden.

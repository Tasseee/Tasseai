# API-Integrationen in Tasse AI

Tasse AI bündelt optionale Creator-, Workflow-, Modell- und Medien-APIs. API-Schlüssel werden über Electron `safeStorage` verschlüsselt gespeichert. Ohne verfügbaren sicheren Speicher verweigert die Anwendung die dauerhafte Speicherung.

## Creator und Produktivität

| Integration | Funktion | Einrichtung |
|---|---|---|
| Pexels | Fotos und Videos/B-Roll suchen | Persönlichen API-Key unter https://www.pexels.com/api/ |
| DeepL | Texte und Untertitel übersetzen | API-Key unter https://www.deepl.com/pro-api |
| Notion | Markdown-Notizen und Clip-Pläne als private Notion-Seite erstellen | Personal Access Token unter https://www.notion.so/profile/integrations |
| Discord | Nachricht an einen ausgewählten Server senden | Webhook im Server erstellen; Webhook-URL vertraulich halten |
| Hugging Face | Öffentliche Modelle finden; Token optional für erweiterte/private Metadaten | Optionaler Token unter https://huggingface.co/settings/tokens |
| Twitch | Öffentliche Kanal-VODs und Clips suchen | Developer-App mit Client-ID und Client-Secret unter https://dev.twitch.tv/console/apps |
| TikTok | Video in die TikTok-Inbox als Entwurf hochladen | Freigegebene Developer-App + User-Token mit `video.upload` |
| GitHub Actions | Build- und CI-Läufe eines Repositories anzeigen | Öffentliche Runs ohne Key; optionaler Token mit Actions-Read-Zugriff für private Repositories |

### Wichtige Hinweise zu externen Diensten

- Pexels-Ergebnisse öffnen die Originalseite. Pexels verlangt die Einhaltung der Lizenz- und API-Richtlinien; Tasse AI zeigt Creator-Attribution und einen Pexels-Link an.
- DeepL sendet den eingegebenen Text zur Übersetzung an DeepL.
- Notion erstellt die Seite im privaten Bereich des verbundenen Workspace. Das Token benötigt passende Content-Berechtigungen.
- Discord sendet nur nach dem Klick auf „Jetzt an Discord senden“. Eine Webhook-URL funktioniert wie ein Geheimnis und darf nicht geteilt werden.
- Twitch verwendet OAuth Client Credentials für öffentliche VOD- und Clip-Metadaten. Das ersetzt keine Berechtigung zum Herunterladen oder Wiederverwenden eines Videos.
- TikTok lädt ausschließlich als Entwurf in die TikTok-Inbox. Tasse AI veröffentlicht niemals automatisch. Die App muss von TikTok für die passende Berechtigung zugelassen und der Token vom Kontoinhaber autorisiert worden sein.
- GitHub Actions zeigt nur die vom GitHub-Token erreichbaren Runs. Für private Repositories ist ein Token mit minimalen Leserechten erforderlich.

## Bild- und Videogenerierung

### fal – bereits eingebaut

Ein fal-Key ermöglicht die Cloud-Generierung über mehrere Modelle. Die aktuelle allowlist in Tasse AI umfasst:

| Typ | Modell |
|---|---|
| Bild | `fal-ai/flux/schnell` |
| Bild | `fal-ai/flux-2` |
| Bild | `blackforestlabs/flux-3/text-to-image` |
| Video | `fal-ai/veo3.1/fast` |
| Video | `fal-ai/veo3.1` |
| Video | `fal-ai/ovi` |

- API-Key: https://fal.ai/dashboard/keys
- Modellübersicht: https://fal.ai/models
- Preise: https://fal.ai/pricing
- fal berechnet je nach Modell pro Bild, Megapixel, Videosekunde oder anderer Ausgabeeinheit. Preise können sich ändern.
- Tasse AI fragt vor jedem Cloud-Auftrag nach der Bestätigung der externen Verarbeitung und möglichen Kosten.
- Generierte Medien werden zusätzlich lokal unter `Bilder/Tasse AI/Cloud` gespeichert.

### Weitere Provider, die als nächste Erweiterung passen

| Anbieter | Stärken | Offizielle Entwicklerseite |
|---|---|---|
| Replicate | Viele offizielle Bild- und Videomodelle, einheitliche Prediction-API | https://replicate.com/docs |
| Runway Dev | Spezialisierte Bild-/Video-Generierung und Workflows | https://dev.runway.com/ |
| Stability AI | Bildgenerierung und Stable Video Diffusion | https://platform.stability.ai/docs |

Diese drei Anbieter sind in dieser Version recherchierte Erweiterungsoptionen, aber noch nicht als aktive Tasse-AI-Provider verdrahtet. fal ist der aktuell eingebaute Cloud-Provider; die lokale Forge/Stable-Diffusion-Anbindung bleibt ebenfalls erhalten.

## Datenschutz und Kosten

Cloud-Generierung übermittelt Prompt und Auftragsdaten an den gewählten Provider. Stock-Suchen übermitteln den Suchbegriff an Pexels. Übersetzungen übermitteln den eingegebenen Text an DeepL. Vor Nutzung müssen die Bedingungen des jeweiligen Anbieters geprüft werden.

Ein API-Key allein bedeutet nicht, dass die Nutzung kostenlos ist. Vor kostenpflichtigen Anfragen müssen die Preise und Limits kontrolliert und die Person, die das API-Konto bezahlt, einbezogen werden. Tasse AI versucht nicht, Anbieterlimits oder deren Freigabeprozesse zu umgehen.


## API-Auswahl und automatische Einrichtung

Unter **Einstellungen → Creator-, Workflow- und KI-APIs → Verbindungen auswählen und automatisch prüfen** können Nutzer die gewünschten Anbieter auswählen. Die Auswahl wird lokal gespeichert. Tasse AI prüft gespeicherte Verbindungen beim Start bzw. beim Öffnen der Einstellungen, wenn die automatische Statusprüfung aktiviert ist.

Ohne API-Key direkt nutzbar sind:
- OSV.dev für öffentliche Schwachstellenabfragen.
- OpenSSF Scorecard für veröffentlichte Projektbewertungen.
- Öffentliche Hugging-Face-Modellmetadaten.
- Öffentliche GitHub-Actions-Läufe.

Bei Hugging Face und GitHub sind Schlüssel optional und erweitern den Zugriff.

Für Anbieter-API-Keys kann Tasse AI keine Schlüssel selbst erfinden oder in einem fremden Konto erzeugen. Das erfordert eine Anmeldung beim Anbieter und die dortige Zustimmung. Der Nutzer öffnet die offizielle Einrichtungsseite, erstellt oder autorisiert den Zugang selbst und speichert den erhaltenen Key anschließend in Tasse AI. Bei Twitch muss eine Developer-App angelegt werden; TikTok muss die Anwendung und den passenden API-Scope freigeben; fal kann Kosten verursachen. Tasse AI speichert eingegebene Zugangsdaten verschlüsselt über Electron safeStorage und prüft anschließend, ob sie vorhanden sind.

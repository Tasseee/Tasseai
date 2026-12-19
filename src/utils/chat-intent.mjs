const EXPLANATION_START = /^(?:was\\s+ist|was\\s+sind|wer\\s+ist|wer\\s+sind|was\\s+bedeutet|was\\s+heißt|was\\s+heisst|wie\\s+funktioniert|wie\\s+arbeitet|wie\\s+läuft|wie\\s+laeuft|erklär(?:e)?(?:\\s+mir)?|erklaer(?:e)?(?:\\s+mir)?|beschreib(?:e)?(?:\\s+mir)?|erzähl(?:e)?\\s+mir\\s+(?:etwas\\s+)?(?:über|von)|erzaehl(?:e)?\\s+mir\\s+(?:etwas\\s+)?(?:ueber|von)|definition(?:\\s+von)?|infos?\\s+(?:zu|über|ueber))\\b/i;

const CREATION_ACTION = /\\b(?:erstell\\w*|bau\\w*|installier\\w*|einricht\\w*|konfigurier\\w*|host\\w*|start\\w*|setz\\w*\\s+(?:auf|ein)|mach\\w*|programmier\\w*|entwickel\\w*|schreib\\w*|generier\\w*|deploy\\w*)\\b/i;

const NON_TOPIC_START = /^(?:hi|hallo|hey|moin|servus|danke|thx|ok|okay|ja|nein|hilfe|bitte|gib|geb|nenn|nenne|such|suche|find|finde|zeig|zeige|mach|mache|schreib|schreibe|liste|vergleiche|bewerte|empfiehl|empfehle|hilf|hilf[e]?|kannst|könntest|koenntest|ich|wir|du|mein|meine|dein|deine|was|wer|wie|wo|wann|warum|weshalb|welche|welcher|welches|wieviel|wieviel|wie\\s+viel|wie\\s+viele)\\b/i;

/**
 * Classifies the shape of the current request, not the truth of its contents.
 * This intentionally stays deterministic and local; the language model still
 * supplies the actual explanation or instructions.
 */
export function inferChatIntent(message) {
  const text = String(message ?? '').trim().replace(/^["'`]+|["'`]+$/g, '');
  if (!text) return 'direct';

  if (CREATION_ACTION.test(text)) return 'how_to';
  if (EXPLANATION_START.test(text)) return 'explain';
  if (NON_TOPIC_START.test(text)) return 'direct';

  const words = text.split(/\\s+/).filter(Boolean);
  if (words.length > 0 && words.length <= 8 && text.length <= 100) return 'explain';
  return 'direct';
}

/**
 * Adds an explicit, per-message instruction to the system prompt. It does not
 * rewrite the user's wording, so names and possible spelling mistakes remain
 * available to the model exactly as the user entered them.
 */
export function buildChatIntentGuidance(message) {
  const intent = inferChatIntent(message);

  const shared = [
    'BEANTWORTE DIE TATSÄCHLICHE NUTZERABSICHT. Ersetze eine konkrete Frage nicht durch ein anderes Thema.',
    'Unterscheide strikt zwischen ERKLÄREN und ERSTELLEN: Eine Erklärung ist keine Anleitung.',
    'Ein kurzer Themenname ohne Tätigkeitsverb (zum Beispiel „Minecraft Server“) bedeutet: Gib einen verständlichen Überblick darüber, was es ist und wie es grundsätzlich funktioniert. Behaupte nicht ungefragt, der Nutzer wolle einen Server erstellen.',
    'Gehe sorgfältig mit Tippfehlern und Eigennamen um: Nutze den Gesprächskontext. Korrigiere nur, wenn genau eine naheliegende Bedeutung erkennbar ist. Ersetze einen unbekannten Namen niemals selbstbewusst durch einen anderen Begriff. Wenn mehrere Bedeutungen möglich sind oder du den Begriff nicht sicher kennst, sage das offen und stelle eine kurze, gezielte Rückfrage.',
    'Wenn die letzte Nachricht eine kurze Antwort auf deine Rückfrage ist, verbinde sie mit der vorherigen Frage und erledige den ursprünglichen Auftrag.',
    'Antworte zuerst auf die Frage. Biete keine Anleitung, Einrichtung oder Erstellung an, solange der Nutzer das nicht ausdrücklich verlangt.'
  ].join('\\n');

  if (intent === 'explain') {
    return `\\n\\nAKTUELLE ANFRAGE – ERKLÄREN/BESCHREIBEN:\\n${shared}\\nErkläre den genannten Begriff direkt: Definition, Zweck und grundlegende Funktionsweise. Keine Schritt-für-Schritt-Erstellungs- oder Installationsanleitung. Falls du nicht weißt, was der Eigenname bezeichnet, rate nicht.`;
  }
  if (intent === 'how_to') {
    return `\\n\\nAKTUELLE ANFRAGE – ANLEITUNG/ERSTELLEN:\\n${shared}\\nDer Nutzer nennt ausdrücklich eine Handlung. Gib dazu eine passende, verständliche Anleitung und bleibe bei genau diesem Ziel.`;
  }
  return `\\n\\nAKTUELLE ANFRAGE – DIREKT BEARBEITEN:\\n${shared}\\nFolge der konkreten Formulierung und dem Gesprächskontext. Erfinde keine zusätzliche Aufgabe.`;
}

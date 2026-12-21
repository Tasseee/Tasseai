const EXPLANATION_START = /^(?:was\s+ist|was\s+sind|wer\s+ist|wer\s+sind|was\s+bedeutet|was\s+heißt|was\s+heisst|wie\s+funktioniert|wie\s+arbeitet|wie\s+läuft|wie\s+laeuft|warum|wieso|weshalb|erklär(?:e)?(?:\s+mir)?|erklaer(?:e)?(?:\s+mir)?|beschreib(?:e)?(?:\s+mir)?|erzähl(?:e)?\s+mir\s+(?:etwas\s+)?(?:über|von)|erzaehl(?:e)?\s+mir\s+(?:etwas\s+)?(?:ueber|von)|definition(?:\s+von)?|infos?\s+(?:zu|über|ueber))\b/i;

const CREATION_ACTION = /\b(?:erstell\w*|bau\w*|installier\w*|einricht\w*|konfigurier\w*|host\w*|start\w*|setz\w*\s+(?:auf|ein)|mach\w*|programmier\w*|entwickl\w*|schreib\w*|generier\w*|deploy\w*)\b/i;

const NON_TOPIC_START = /^(?:hi|hallo|hey|moin|servus|danke|thx|ok|okay|ja|nein|hilfe|bitte|gib|geb|nenn|nenne|such|suche|find|finde|zeig|zeige|mach|mache|schreib|schreibe|liste|vergleiche|bewerte|empfiehl|empfehle|hilf|hilf[e]?|kannst|könntest|koenntest|ich|wir|du|mein|meine|dein|deine|was|wer|wie|wo|wann|welche|welcher|welches|wieviel|wieviel|wie\s+viel|wie\s+viele)\b/i;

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

  const words = text.split(/\s+/).filter(Boolean);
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
  ].join('\n');

  if (intent === 'explain') {
    return `\n\nAKTUELLE ANFRAGE – ERKLÄREN/BESCHREIBEN:\n${shared}\nErkläre den genannten Begriff direkt: Definition, Zweck und grundlegende Funktionsweise. Keine Schritt-für-Schritt-Erstellungs- oder Installationsanleitung. Falls du nicht weißt, was der Eigenname bezeichnet, rate nicht.`;
  }
  if (intent === 'how_to') {
    return `\n\nAKTUELLE ANFRAGE – ANLEITUNG/ERSTELLEN:\n${shared}\nDer Nutzer nennt ausdrücklich eine Handlung. Gib dazu eine passende, verständliche Anleitung und bleibe bei genau diesem Ziel.`;
  }
  return `\n\nAKTUELLE ANFRAGE – DIREKT BEARBEITEN:\n${shared}\nFolge der konkreten Formulierung und dem Gesprächskontext. Erfinde keine zusätzliche Aufgabe.`;
}

const SMALL_TALK = /^(?:hi|hallo|hey|moin|servus|danke|vielen dank|thx|ok|okay|ja|nein|gut|super|passt|alles klar|tschüss|ciao)[.!?\s]*$/i;
const INSTANT_GREETING = /^(?:hi|hallo|hey|moin|servus|guten morgen|guten tag|guten abend)(?:\s+tasse(?:\s+ai)?)?[.!?…]*$/i;

/**
 * Returns a tiny local reply for a standalone greeting. No model, prompt,
 * project search or history retrieval is needed for these messages.
 */
export function getInstantChatReply(message) {
  const text = String(message ?? '').trim().normalize('NFKC').replace(/\s+/g, ' ');
  if (!text || !INSTANT_GREETING.test(text)) return null;
  if (/^guten morgen/i.test(text)) return 'Guten Morgen! Was möchtest du machen?';
  if (/^guten tag/i.test(text)) return 'Guten Tag! Was möchtest du machen?';
  if (/^guten abend/i.test(text)) return 'Guten Abend! Was möchtest du machen?';
  if (/^servus/i.test(text)) return 'Servus! Was möchtest du machen?';
  return 'Hey! Was möchtest du machen?';
}

const DEEP_REASONING_CUES = [
  /\b(?:analysier\w*|vergleiche|gegenüberstell\w*|gegenueberstell\w*|bewert\w*|beurteil\w*|untersuch\w*|begründe\w*|begruende\w*|herleit\w*|berechne\w*|beweise\w*|debugg\w*|fehlersuche|code.?review|refactor\w*|architektur|entwirf|entwerf\w*|konzipier\w*|plan(?:e|en|ung)?|priorisier\w*|optimier\w*|entscheidung|entscheide|trade.?offs?|vor.? und nachteile|risikoanalyse|strategie|evaluate|compare|design|architecture|debug|trade.?off)\b/i,
  /\b(?:schritt für schritt|schrittweise|mehrstufig|mehrere bedingungen|zuerst.{0,80}danach|erst.{0,80}anschließend|erst.{0,80}anschliessend|wenn.{0,80}dann.{0,80}(?:aber|außer|ausser))\b/i,
  /\b(?:funktioniert|klappt|startet|lädt|laedt).{0,80}\b(?:nicht|fehler|bug|absturz|crash|langsam)\b|\b(?:fehler|bug|absturz|crash|performanceproblem)\b/i,
  /\b(?:ausführlich|detailliert|gründlich|gruendlich|vollständig erklären|vollstaendig erklaeren|mit belegen|mit quellen vergleichen|gründlich prüfen|gruendlich pruefen)\b/i,
];

/**
 * Enables native model reasoning for demanding requests even when the user
 * keeps the default fast mode. Simple messages stay on the low-latency path.
 */
export function shouldUseDeepThinking(message, mode = 'fast') {
  if (mode !== 'fast') return false;
  const text = String(message ?? '').trim();
  if (!text) return false;
  const words = text.split(/\s+/).filter(Boolean).length;
  if (text.length >= 420 || words >= 65) return true;
  const signals = DEEP_REASONING_CUES.filter(pattern => pattern.test(text)).length;
  const hasCodeOrTrace = /\x60{3}|\b(?:stack trace|traceback|exception|err_[a-z0-9_]+| at [\w./\\-]+:\d+)\b/i.test(text);
  const hasMultipleQuestions = (text.match(/\?/g) || []).length >= 2;
  return signals > 0 || hasCodeOrTrace || hasMultipleQuestions;
}
const CREATIVE_TASK = /^(?:schreib|schreibe|verfass|verfasse|übersetz|uebersetz|formuliere|dichte|erfinde|generier|generiere|erstelle|baue|mach|mache|programmier\w*|entwickl\w*|zeichne|gestalte)\b/i;
const FACTUAL_LOOKUP = /\b(?:aktuell|neueste|neuesten|heute|gestern|morgen|preis|preise|kosten|version|veröffentlicht|release|update|nachrichten|news|ereignis|ereignisse|wer ist|was ist|was sind|was bedeutet|was heißt|was heisst|wie funktioniert|wie läuft|wie laeuft|wo finde|wann kommt|wann erscheint|warum|weshalb|wieso|quelle|quellen|definition|bedeutung|erkläre|erklaere|erklär|erklaer|beschreibe)\b/i;
const HOW_TO_LOOKUP = /\b(?:erstell\w*|bau\w*|installier\w*|einricht\w*|konfigurier\w*|host\w*|deploy\w*|start\w*)\b/i;

/**
 * Automatic lookups are deliberately limited to factual questions and short
 * topic fragments. Greetings and creative production requests stay offline.
 */
export function shouldAutoResearch(message) {
  const text = String(message ?? '').trim();
  if (!text || text.length < 2 || SMALL_TALK.test(text)) return false;
  const creativeRequest = CREATIVE_TASK.test(text) || CREATIVE_TASK.test(text.replace(/^bitte\s+/i, ''));
  if (creativeRequest && !FACTUAL_LOOKUP.test(text)) return false;
  if (FACTUAL_LOOKUP.test(text) || EXPLANATION_START.test(text) || HOW_TO_LOOKUP.test(text)) return true;

  const words = text.split(/\s+/).filter(Boolean);
  if (words.length <= 7 && text.length <= 100 && !NON_TOPIC_START.test(text)) return true;
  return /\?/.test(text) && /\b(?:was|wer|wie|wo|wann|warum|wieso|weshalb|welche[rns]?|welcher|welches)\b/i.test(text);
}

const LOCAL_PC_ACTION = /(?<![\p{L}\p{N}_])(?:öffne|oeffne|öffnen|oeffnen|open|starte|starten|installiere|installieren|führe|fuehre|ausführen|ausfuehren|launch|run|execute|deinstalliere|deinstallieren|schließe|schliesse|schließen|schliessen|klicke|klicken|anklicken|tippe|tippen|eingeben|bediene|bedienen|ausfüllen|ausfuellen|click|type|interact|offene?\s+fenster|fenster\s+(?:anzeigen|untersuchen))(?![\p{L}\p{N}_])/iu;
const PC_HOW_TO_QUESTION = /^(?:wie\s+(?:kann|soll|muss)\s+ich|wie\s+(?:starte|oeffne|öffne|installiere|klicke|tippe|bediene)\s+ich|how\s+(?:do|can|should)\s+i|was\s+ist|what\s+is|warum|wieso|weshalb)\b/i;

/** Route explicit computer actions to the local PC tool loop instead of web-only research. */
export function shouldPreferPcTools(message) {
  const text = String(message ?? '').trim();
  return Boolean(text) && LOCAL_PC_ACTION.test(text) && !PC_HOW_TO_QUESTION.test(text);
}

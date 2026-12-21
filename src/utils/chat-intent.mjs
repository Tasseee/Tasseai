const EXPLANATION_START = /^(?:was\s+ist|was\s+sind|wer\s+ist|wer\s+sind|was\s+bedeutet|was\s+heißt|was\s+heisst|wie\s+funktioniert|wie\s+arbeitet|wie\s+läuft|wie\s+laeuft|warum|wieso|weshalb|erklär(?:e)?(?:\s+mir)?|erklaer(?:e)?(?:\s+mir)?|beschreib(?:e)?(?:\s+mir)?|erzähl(?:e)?\s+mir\s+(?:etwas\s+)?(?:über|von)|erzaehl(?:e)?\s+mir\s+(?:etwas\s+)?(?:ueber|von)|definition(?:\s+von)?|infos?\s+(?:zu|über|ueber)|what\s+is|what\s+are|who\s+is|who\s+are|how\s+does|how\s+do(?!\s+(?:i|you)\b)|why\s+does|why\s+is|explain(?:\s+to\s+me)?)\b/i;

const VAGUE_COLLABORATION = /^(?:(?:vielleicht|eventuell|vllt)\s+)?(?:(?:lass\s+uns|könnten\s+wir|koennten\s+wir)\s+)?(?:(?:mal|was|etwas|irgendwas)\s+)*(?:programmier\w*|coden?|coding|basteln|entwickel\w*|bauen|erstell\w*)\s*[.!?…]*$/i;
const UNCERTAIN_FOLLOW_UP = /^(?:weiß\s+(?:ich\s+)?(?:noch\s+)?nicht|weiss\s+(?:ich\s+)?(?:noch\s+)?nicht|keine\s+ahnung|keine\s+idee|noch\s+keine\s+idee|noch\s+nicht\s+sicher|such\s+du\s+aus|überrasch\s+mich|ueberrasch\s+mich)[.!?…]*$/i;
const OPEN_ENDED_ASSISTANT_QUESTION = /(?:was\s+möchtest\s+du(?:\s+heute)?\s+machen|was\s+willst\s+du\s+machen|was\s+hast\s+du\s+vor|hast\s+du\s+(?:schon\s+)?eine\s+idee|was\s+sollen\s+wir|worauf\s+hast\s+du\s+lust|was\s+möchtest\s+du\s+(?:bauen|programmieren|erstellen))/i;

/**
 * Detects an exploratory interest rather than a concrete request to execute.
 * Short answers are interpreted in the context of the assistant's latest question.
 */
export function isExploratoryInterest(message, history = []) {
  const text = String(message ?? '').trim().replace(/^["'\`]+|["'\`]+$/g, '').replace(/\s+/g, ' ');
  if (!text) return false;
  if (VAGUE_COLLABORATION.test(text)) return true;
  const previousAssistant = [...(Array.isArray(history) ? history : [])]
    .reverse()
    .find(item => item?.role === 'assistant' && typeof item.content === 'string' && item.content.trim());
  if (!previousAssistant || !OPEN_ENDED_ASSISTANT_QUESTION.test(previousAssistant.content)) return false;
  const wordCount = text.split(/\s+/).filter(Boolean).length;
  if (wordCount > 12 || /[?]/.test(text)) return false;
  if (EXPLANATION_START.test(text) || CREATION_ACTION.test(text)) return false;
  return UNCERTAIN_FOLLOW_UP.test(text) || /^[\p{L}\p{N}][\p{L}\p{N}\s'’-]{0,79}$/u.test(text);
}

const EXPLICIT_HOW_TO = /^(?:how\s+(?:do|can|should)\s+i\b|how\s+to\b|wie\s+(?:kann|soll|muss)\s+ich\b)/i;

const CREATION_ACTION = /\b(?:erstell\w*|bau\w*|installier\w*|einricht\w*|konfigurier\w*|host\w*|start\w*|setz\w*\s+(?:auf|ein)|mach\w*|programmier\w*|entwickl\w*|schreib\w*|generier\w*|deploy\w*|create|build|implement|develop|generate|write)\b/i;

const NON_TOPIC_START = /^(?:hi|hallo|hey|moin|servus|danke|thx|ok|okay|ja|nein|hilfe|bitte|gib|geb|nenn|nenne|such|suche|find|finde|zeig|zeige|mach|mache|schreib|schreibe|liste|vergleiche|bewerte|empfiehl|empfehle|hilf|hilf[e]?|kannst|könntest|koenntest|ich|wir|du|mein|meine|dein|deine|was|wer|wie|wo|wann|welche|welcher|welches|wieviel|wieviel|wie\s+viel|wie\s+viele)\b/i;

/**
 * Classifies the shape of the current request, not the truth of its contents.
 * This intentionally stays deterministic and local; the language model still
 * supplies the actual explanation or instructions.
 */
export function inferChatIntent(message, history = []) {
  const text = String(message ?? '').trim().replace(/^["'`]+|["'`]+$/g, '');
  if (!text) return 'direct';

  if (EXPLICIT_HOW_TO.test(text)) return 'how_to';
  if (EXPLANATION_START.test(text)) return 'explain';
  if (isExploratoryInterest(text, history)) return 'collaborate';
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
export function buildChatIntentGuidance(message, history = []) {
  const intent = inferChatIntent(message, history);

  const shared = [
    'BEANTWORTE DIE TATSÄCHLICHE NUTZERABSICHT. Ersetze eine konkrete Frage nicht durch ein anderes Thema.',
    'Unterscheide strikt zwischen ERKLÄREN und ERSTELLEN: Eine Erklärung ist keine Anleitung.',
    'Ein kurzer Themenname ohne Tätigkeitsverb (zum Beispiel „Minecraft Server“) bedeutet: Gib einen verständlichen Überblick darüber, was es ist und wie es grundsätzlich funktioniert. Behaupte nicht ungefragt, der Nutzer wolle einen Server erstellen.',
    'Gehe sorgfältig mit Tippfehlern und Eigennamen um: Nutze den Gesprächskontext. Korrigiere nur, wenn genau eine naheliegende Bedeutung erkennbar ist. Ersetze einen unbekannten Namen niemals selbstbewusst durch einen anderen Begriff. Wenn mehrere Bedeutungen möglich sind oder du den Begriff nicht sicher kennst, sage das offen und stelle eine kurze, gezielte Rückfrage.',
    'Wenn die letzte Nachricht eine kurze Antwort auf deine Rückfrage ist, verbinde sie mit der vorherigen Frage und erledige den ursprünglichen Auftrag.',
    'Antworte zuerst auf die Frage. Biete keine Anleitung, Einrichtung oder Erstellung an, solange der Nutzer das nicht ausdrücklich verlangt.'
  ].join('\n');

  if (intent === 'collaborate') {
    return '\n\nAKTUELLE ANFRAGE – INTERESSE/IDEENFINDUNG:\n' + shared
      + '\nDer Nutzer äußert ein Interesse oder antwortet auf deine vorherige offene Frage, nennt aber noch keinen konkreten Arbeitsauftrag. Führe ein natürliches Gespräch: Bestätige das Interesse kurz und stelle genau eine einfache Anschlussfrage, um das gewünschte Projekt oder Ziel herauszufinden. Bei „vielleicht was programmieren“ frage, was wir gemeinsam bauen könnten, und nenne höchstens drei passende Beispiele wie ein kleines Spiel, eine Website oder ein nützliches Tool. Erkläre nicht ungefragt den Begriff „Programmieren“. Starte keinen Coding-Agenten, keine Recherche und keine Dateierstellung, solange noch kein konkreter Auftrag vorliegt.';
  }
  if (intent === 'explain') {
    return `\n\nAKTUELLE ANFRAGE – ERKLÄREN/BESCHREIBEN:\n${shared}\nErkläre den genannten Begriff direkt: Definition, Zweck und grundlegende Funktionsweise. Keine Schritt-für-Schritt-Erstellungs- oder Installationsanleitung. Falls du nicht weißt, was der Eigenname bezeichnet, rate nicht.`;
  }
  if (intent === 'how_to') {
    return `\n\nAKTUELLE ANFRAGE – ANLEITUNG/ERSTELLEN:\n${shared}\nDer Nutzer verlangt ein konkretes Ergebnis oder eine Handlung. Erledige den Auftrag direkt, statt nur zu erklären, wie man es machen könnte. Halte dich an Umfang und Format der Anfrage und bleibe bei genau diesem Ziel.`;
  }
  return `\n\nAKTUELLE ANFRAGE – DIREKT BEARBEITEN:\n${shared}\nFolge der konkreten Formulierung und dem Gesprächskontext. Erfinde keine zusätzliche Aufgabe.`;
}

const WELLBEING_CHECK_IN = /^(?:(?:hi|hallo|hey|moin|servus|hello)[,!\s]+)?(?:wie geht(?:\s+es|['’]?s)?(?:\s+dir|\s+bei dir)?|wie läuft(?:\s+es|['’]?s)?(?:\s+bei dir)?|alles gut(?:\s+bei dir)?|was machst du(?:\s+gerade)?|how are you(?: doing)?)[.!?…\s]*$/i;
const SMALL_TALK = /^(?:(?:hi|hallo|hey|moin|servus|hello)[,!\s]+)?(?:danke(?:\s+(?:dir|schön|schoen))?|vielen dank|thx|thanks|thank you|ok|okay|ja|nein|gut|super|passt|alles klar|tschüss|tschuess|ciao|bye|goodbye|wie geht(?:\s+es|['’]?s)?(?:\s+dir|\s+bei dir)?|wie läuft(?:\s+es|['’]?s)?(?:\s+bei dir)?|alles gut(?:\s+bei dir)?|was machst du(?:\s+gerade)?|bist du (?:da|online)|how are you(?: doing)?|are you there)[.!?\s…]*$/i;
const INSTANT_GREETING = /^(?:hi|hallo|hey|moin|servus|hello|guten morgen|guten tag|guten abend|good morning|good afternoon|good evening)(?:\s+tasse(?:\s+ai)?)?[.!?…]*$/i;
const INSTANT_THANKS = /^(?:danke(?:\s+(?:dir|schön|schoen))?|vielen dank|thx|thanks|thank you)[.!?…]*$/i;
const INSTANT_GOODBYE = /^(?:tschüss|tschuess|ciao|bis später|bis spaeter|bis dann|bye|goodbye|see you|good night|gute nacht)[.!?…]*$/i;
const INSTANT_PRESENCE = /^(?:bist du (?:da|online)|are you there)[.!?…]*$/i;
const INSTANT_CAPABILITIES = /^(?:was kannst du(?: alles)?|was kannst du machen|what can you do)[?!.…]*$/i;
const LOCAL_FAQ = new Map([
  ['was ist html', 'HTML ist die Auszeichnungssprache, mit der die Struktur einer Webseite beschrieben wird – zum Beispiel Überschriften, Absätze, Links und Bilder.'],
  ['was ist css', 'CSS bestimmt das Aussehen einer Webseite: Farben, Abstände, Schriftarten und das Layout.'],
  ['was ist javascript', 'JavaScript ist eine Programmiersprache, mit der Webseiten interaktiv werden. Sie kann auch auf Servern und in Desktop-Apps laufen.'],
  ['was ist python', 'Python ist eine vielseitige Programmiersprache, die oft für Automatisierung, Datenanalyse, Webentwicklung und KI genutzt wird.'],
  ['was ist eine api', 'Eine API ist eine klar definierte Schnittstelle, über die Programme miteinander kommunizieren und Funktionen oder Daten austauschen.'],
  ['was ist ein api', 'Eine API ist eine klar definierte Schnittstelle, über die Programme miteinander kommunizieren und Funktionen oder Daten austauschen.'],
  ['was ist ram', 'RAM ist der schnelle Arbeitsspeicher eines Computers. Er hält Daten bereit, die gerade laufende Programme benötigen; beim Ausschalten wird sein Inhalt normalerweise gelöscht.'],
  ['was ist cpu', 'Die CPU ist der Hauptprozessor eines Computers. Sie führt Programm-Anweisungen aus und koordiniert viele Rechenaufgaben.'],
  ['was ist gpu', 'Eine GPU ist ein Grafikprozessor. Sie berechnet Grafik und eignet sich besonders für viele parallele Rechenoperationen.'],
  ['was ist ein browser', 'Ein Browser ist ein Programm, mit dem du Webseiten und Web-Apps aufrufst und anzeigst, zum Beispiel Firefox.'],
  ['was ist ein server', 'Ein Server ist ein Computer oder Programm, das anderen Geräten oder Programmen Dienste, Daten oder Funktionen bereitstellt.'],
  ['was ist git', 'Git ist ein Versionsverwaltungssystem. Es speichert Änderungen an Dateien, sodass du Entwicklungen vergleichen und frühere Stände wiederherstellen kannst.'],
  ['was ist github', 'GitHub ist eine Plattform, auf der Git-Repositories gehostet und gemeinsam bearbeitet werden können.'],
  ['was ist json', 'JSON ist ein einfaches Textformat, mit dem strukturierte Daten zwischen Programmen gespeichert und ausgetauscht werden.'],
  ['was ist sql', 'SQL ist eine Sprache, mit der Daten in relationalen Datenbanken abgefragt und verändert werden.'],
]);
function getLocalFaqReply(text) {
  const key = String(text || '').normalize('NFKC').toLocaleLowerCase('de')
    .replace(/[?!.,;:]+$/g, '').replace(/\s+/g, ' ').trim();
  return LOCAL_FAQ.get(key) || null;
}

/**
 * Returns a tiny local reply for a standalone greeting or common stable FAQ.
 * No model, prompt, project search or history retrieval is needed.
 */
export function getInstantChatReply(message) {
  const text = String(message ?? '').trim().normalize('NFKC').replace(/\s+/g, ' ');
  if (!text) return null;
  if (WELLBEING_CHECK_IN.test(text)) {
    if (/\b(?:how are you|are you there)\b/i.test(text)) return 'I do not have feelings, but I am ready to help. What would you like to do?';
    return 'Ich habe keine Gefühle, aber ich bin startklar und helfe dir gern. Was liegt an?';
  }
  if (INSTANT_THANKS.test(text)) return /\b(?:thanks|thank you|thx)\b/i.test(text) ? "You're welcome!" : 'Gern geschehen!';
  if (INSTANT_GOODBYE.test(text)) return /\b(?:bye|goodbye|see you|good night)\b/i.test(text) ? 'See you later!' : 'Bis später!';
  if (INSTANT_PRESENCE.test(text)) return /\bthere\b/i.test(text) ? 'Yes, I am here. What can I help with?' : 'Ja, ich bin da. Was brauchst du?';
  if (INSTANT_CAPABILITIES.test(text)) return 'Ich kann Fragen erklären, Texte schreiben, beim Programmieren helfen und – mit deiner Freigabe – lokale Projekte und PC-Aktionen unterstützen.';
  const faqReply = getLocalFaqReply(text);
  if (faqReply) return faqReply;
  if (!INSTANT_GREETING.test(text)) return null;
  if (/^guten morgen/i.test(text)) return 'Guten Morgen! Was möchtest du machen?';
  if (/^guten tag/i.test(text)) return 'Guten Tag! Was möchtest du machen?';
  if (/^guten abend/i.test(text)) return 'Guten Abend! Was möchtest du machen?';
  if (/^good morning/i.test(text)) return 'Good morning! What would you like to do?';
  if (/^good afternoon/i.test(text)) return 'Good afternoon! What would you like to do?';
  if (/^good evening/i.test(text)) return 'Good evening! What would you like to do?';
  if (/^servus/i.test(text)) return 'Servus! Was möchtest du machen?';
  if (/^hello/i.test(text)) return 'Hello! What would you like to do?';
  return 'Hey! Was möchtest du machen?';
}

/**
 * Short, low-risk fast-mode turns can use a tiny system prompt and only the
 * last two conversational turns. Tasks needing tools, project context,
 * research, attachments or deeper reasoning always keep the full prompt.
 */
export function isCompactChatRequest(message, {
  mode = 'fast',
  hasAttachments = false,
  hasWorkspace = false,
  hasImages = false,
  pcActionsRequested = false,
  autoResearch = false,
  deepThinking = false,
} = {}) {
  const text = String(message ?? '').trim();
  if (mode !== 'fast' || !text || text.length > 180
    || text.split(/\s+/).filter(Boolean).length > 24
    || hasAttachments || hasWorkspace || hasImages
    || pcActionsRequested || autoResearch || deepThinking) return false;
  // Topic words alone (HTML, API, website, server) do not make a request a coding task.
  if (/\b(?:code|coding|programmier|entwickl|implementier|debugg|reparier|erstelle|erstell|baue|bauen|mach(?:e)? mir|schreib|generier|installier|einricht|konfigurier|suche|recherchier|aktuell|neueste|heute|gestern|morgen|preis|quelle|quellen|vergleich|vergleiche|analysier|ausführlich|detailliert|schritt für schritt|anleitung|datei|projekt)\b/i.test(text)) return false;
  if ((text.match(/\?/g) || []).length > 1 || /[\n\r]/.test(text)) return false;
  return true;
}

/** Compact instructions for an ordinary one-line exchange; no coding or tool rules. */
export function buildCompactChatSystemPrompt(message) {
  const text = String(message ?? '').trim();
  const intent = inferChatIntent(text);
  const intentRule = intent === 'explain'
    ? 'Erkläre einen genannten Begriff oder beantworte eine Wissensfrage direkt; keine ungefragte Anleitung.'
    : intent === 'how_to'
      ? 'Beantworte nur die ausdrücklich gewünschte kleine Handlung oder Frage.'
      : 'Reagiere natürlich auf die konkrete Nachricht und den nahen Gesprächskontext.';
  const count = Number(text.match(/\b(\d{1,2})\s+(?:ideen|beispiele|alternativen|optionen|punkte|tipps)\b/i)?.[1] || 0);
  const wantsList = /\b(liste|ideen|beispiele|alternativen|optionen|vorschläge|vorschlaege|aufzählung|aufzaehlung|nenne|nenn mir|gib mir|top\s+\d+)\b/i.test(text);
  const wantsSteps = /\b(schritt(?:e)?|schritt für schritt|anleitung|vorgehen|how to|steps?)\b/i.test(text);
  const formatRule = wantsSteps
    ? 'Gib die Schritte in der richtigen Reihenfolge als kurze nummerierte Liste aus.'
    : wantsList
      ? 'Gib eine übersichtliche Liste aus' + (count ? ' mit genau ' + count + ' Punkten' : '') + '. Jeder Punkt soll eigenständig und konkret sein.'
      : 'Beantworte normale Sachfragen meist in 2–4 klaren Sätzen und ergänze bei Bedarf ein kurzes Beispiel. Begrüßungen und einfache Bestätigungen bleiben kurz.';
  return 'Du bist Tasse AI, ein freundlicher lokaler KI-Assistent. Antworte in der Sprache des Nutzers. Schreibe warm, respektvoll und geduldig, ohne übertriebene Anreden. '
    + intentRule + ' ' + formatRule
    + ' Befolge gewünschte Anzahl, Format und Detailtiefe. Antworte zuerst mit dem Ergebnis und erkläre bei Bedarf kurz warum. Spare Floskeln, aber kürze hilfreiche Erklärungen nicht künstlich. Erfinde keine Fakten. Wenn du etwas nicht weißt, sag es offen. Stelle höchstens eine kurze Rückfrage, falls sie wirklich nötig ist.';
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
  const hasInlineCode = /\x60[^\x60]{2,}\x60/.test(text);
  const hasSourceCode = /(?:^|\n)\s*(?:function\s+\w+|(?:const|let|var)\s+\w+\s*=|def\s+\w+\s*\(|class\s+\w+|import\s+\w+|SELECT\s+.+\s+FROM\s+)/im.test(text)
    || /(?:=>|\{\s*\w+\s*:|;\s*(?:\n|$))/.test(text);
  const hasCodeQuestion = /\b(?:code|script|funktion|klasse|komponente|snippet|stacktrace|traceback|bug|fehler|error|exception|crash|absturz|undefined|nullpointer)\b/i.test(text);
  const hasMultipleQuestions = (text.match(/\?/g) || []).length >= 2;
  return signals > 0 || hasCodeOrTrace || hasInlineCode || hasSourceCode || hasCodeQuestion || hasMultipleQuestions;
}
const CREATIVE_TASK = /^(?:schreib|schreibe|verfass|verfasse|übersetz|uebersetz|formuliere|dichte|erfinde|generier|generiere|erstelle|baue|mach|mache|programmier\w*|entwickl\w*|zeichne|gestalte|create|build|make|develop|write|generate)\b/i;
const LIVE_FACTUAL_LOOKUP = /\b(?:aktuell\w*|neueste\w*|heute|gestern|morgen|preis\w*|kosten|version(?:snummer)?|veröffentlicht|release|update|nachrichten|news|ereignis\w*|quelle\w*|quellen|beleg\w*|latest|current|today|yesterday|tomorrow|price|pricing|released|release notes|changelog|breaking news)\b/i;
const EXPLICIT_RESEARCH = /\b(?:recherchier\w*|recherche|such\w*.{0,50}\b(?:online|im internet|quellen|quelle)|find\w*.{0,50}\b(?:quellen|belege)|mit quellen|with sources|look up|search online)\b/i;
const HOW_TO_LOOKUP = /\b(?:erstell\w*|bau\w*|installier\w*|einricht\w*|konfigurier\w*|host\w*|deploy\w*|start\w*|create|build|install|set\s+up|configure)\b/i;

/**
 * Automatic lookups stay focused on current facts, explicit source requests and setup steps.
 */
export function shouldAutoResearch(message, history = []) {
  const text = String(message ?? '').trim();
  if (!text || text.length < 2 || SMALL_TALK.test(text) || isExploratoryInterest(text, history)) return false;
  const creativeRequest = CREATIVE_TASK.test(text) || CREATIVE_TASK.test(text.replace(/^bitte\s+/i, ''));
  if (creativeRequest && !LIVE_FACTUAL_LOOKUP.test(text) && !EXPLICIT_RESEARCH.test(text)) return false;
  // Stable definitions and everyday explanations stay local. Online lookup is
  // reserved for current/volatile facts, explicit source requests and setup steps.
  return LIVE_FACTUAL_LOOKUP.test(text) || EXPLICIT_RESEARCH.test(text) || HOW_TO_LOOKUP.test(text);
}

const LOCAL_PC_ACTION = /(?<![\p{L}\p{N}_])(?:öffne|oeffne|öffnen|oeffnen|open|starte|starten|installiere|installieren|führe|fuehre|ausführen|ausfuehren|launch|run|execute|deinstalliere|deinstallieren|schließe|schliesse|schließen|schliessen|klicke|klicken|anklicken|tippe|tippen|eingeben|bediene|bedienen|ausfüllen|ausfuellen|click|type|interact|offene?\s+fenster|fenster\s+(?:anzeigen|untersuchen))(?![\p{L}\p{N}_])/iu;
const PC_HOW_TO_QUESTION = /^(?:wie\s+(?:kann|soll|muss)\s+ich|wie\s+(?:starte|oeffne|öffne|installiere|klicke|tippe|bediene)\s+ich|how\s+(?:do|can|should)\s+i|was\s+ist|what\s+is|warum|wieso|weshalb)\b/i;

/** Route explicit computer actions to the local PC tool loop instead of web-only research. */
export function shouldPreferPcTools(message) {
  const text = String(message ?? '').trim();
  return Boolean(text) && LOCAL_PC_ACTION.test(text) && !PC_HOW_TO_QUESTION.test(text);
}

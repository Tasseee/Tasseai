const TOKEN_CEILING_MIN = 256;
const TOKEN_CEILING_MAX = 65536;
const CONTEXT_MIN = 4096;
const CONTEXT_MAX = 262144;
const MESSAGE_OVERHEAD_TOKENS = 8;
const CONTEXT_SAFETY_TOKENS = 256;

export function normalizeTokenCeiling(value, fallback = 16384) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(TOKEN_CEILING_MIN, Math.min(TOKEN_CEILING_MAX, Math.round(number)));
}

export function estimateTextTokens(value) {
  const text = String(value || '');
  if (!text) return 0;
  // Conservative estimate for mixed German prose, punctuation and code, not a tokenizer.
  const characters = Array.from(text).length;
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const codeLike = /[{}();=>]|<\/?[A-Za-z][^>]*>|(^|\n)\s{2,}[\w$]/.test(text);
  const charactersPerToken = codeLike ? 3.2 : 3.7;
  return Math.max(1, Math.ceil(characters / charactersPerToken), Math.ceil(words * 1.12));
}

export function estimateMessagesTokens(messages) {
  if (!Array.isArray(messages)) return 0;
  return messages.reduce((total, message) => {
    if (!message || typeof message.content !== 'string') return total;
    return total + estimateTextTokens(message.content) + MESSAGE_OVERHEAD_TOKENS;
  }, 0);
}

/** Per-request output cap, not target length. Models may stop earlier. */
export function estimateAdaptiveTokenBudget({ prompt = '', mode = 'fast', maximum = 16384, workflow = 'chat' } = {}) {
  const ceiling = normalizeTokenCeiling(maximum);
  const text = String(prompt || '').trim();
  const normalized = text.toLocaleLowerCase('de');
  const words = text.split(/\s+/).filter(Boolean).length;
  let estimate = ({ fast: 1536, think: 3072, research: 4096, coding: 4608, security: 2560 })[mode] || 1536;
  if (workflow === 'agent') estimate = 7168;
  if (workflow === 'video') estimate = 2048;
  if (workflow === 'image') estimate = 1024;

  const shortAnswer = /\b(kurz|knapp|stichpunkte|ein satz|one sentence|briefly|tl;dr|nur die antwort)\b/.test(normalized);
  const detailed = /\b(ausführlich|detailliert|vollständig|komplett|schritt für schritt|gründlich|umfassend|mit beispielen|erkläre genau)\b/.test(normalized);
  const codingAction = /\b(erstelle|erstellen|baue|bauen|programmiere|implementiere|schreibe|schreib|mache|mach|fixe|fix|behebe|repariere|debugge|fehlersuche|refactor|refaktoriere|optimier\w*|teste|testen|create|build|develop|debug)\b/.test(normalized);
  const gameOrSite = /\b(spiel|game|website|webseite|html|ht+ml|webapp|anwendung|dashboard)\b/.test(normalized);
  const complex = /\b(komplex|vollständig|komplett|mehrere dateien|von grund auf|produktionsreif|mit menü|level|inventar|gegner|physik|speichern|highscore|animation|effekte|responsiv|architektur|refactor|migration|vergleich|gegenüberstellen)\b/.test(normalized);
  const multiFeature = /\b(mit|einschließlich|plus|sowie|und)\b/.test(normalized) && /[,;]|\b(und|sowie|plus)\b/.test(normalized);
  const asksForVisual = /\b(diagramm|schaubild|grafik|infografik|chart|flussdiagramm|visualisier)\b/.test(normalized);
  const asksForSteps = /\b(anleitung|schritt|schritte|how to|vorgehen|plan|checkliste)\b/.test(normalized);
  const asksForList = /\b(liste|ideen|beispiele|alternativen|optionen|vorschläge|vorschlaege|aufzählung|aufzaehlung|nenne|nenn mir|gib mir|top\s+\d+)\b/.test(normalized);
  const requestedItemCount = Number(text.match(/\b(\d{1,2})\s+(?:ideen|beispiele|alternativen|optionen|punkte|tipps|schritte)\b/i)?.[1] || 0);
  const containsCode = /\x60{3}|\x60[^\x60]{2,}\x60|(?:^|\n)\s*(?:function\s+\w+|(?:const|let|var)\s+\w+\s*=|def\s+\w+\s*\(|class\s+\w+|import\s+\w+)/im.test(text)
    || /(?:=>|\{\s*\w+\s*:|;\s*(?:\n|$))/.test(text);
  const asksForDebugging = /\b(?:debugg\w*|fehlersuche|fehlerbeheb\w*|bug\b|exception|traceback|stack trace|funktioniert nicht|crasht|absturz)\b/i.test(normalized);

  if (codingAction) estimate += 1280;
  if (workflow === 'agent' && codingAction) estimate += 1280;
  if (gameOrSite && codingAction) estimate += 1280;
  if (complex) estimate += 2048;
  if (multiFeature) estimate += Math.min(3072, 512 + Math.floor(words / 16) * 240);
  if (words > 70) estimate += Math.min(3072, Math.floor((words - 70) / 30) * 256);
  if (detailed) estimate += 1536;
  if (asksForVisual) estimate += 768;
  if (asksForSteps) estimate += 640;
  if (asksForList) estimate += Math.min(1792, 512 + (requestedItemCount ? requestedItemCount * 96 : 0));
  if (containsCode) estimate += 1024;
  if (asksForDebugging) estimate += 768;
  if (shortAnswer) estimate = Math.min(estimate, 768);
  // In fast mode, keep everyday questions efficient without clipping simple
  // explanations to only a couple of fragments. Explicitly short requests remain short.
  const simpleFastRequest = mode === 'fast'
    && words <= 18
    && text.length <= 140
    && !detailed
    && !codingAction
    && !complex
    && !multiFeature
    && !asksForVisual
    && !asksForSteps
    && !asksForList
    && !containsCode
    && !asksForDebugging;
  if (simpleFastRequest) estimate = Math.min(estimate, 768);

  estimate = Math.ceil(estimate / 256) * 256;
  return Math.max(TOKEN_CEILING_MIN, Math.min(ceiling, estimate));
}

function clipContentToTokenBudget(content, maximumTokens) {
  const text = String(content || '');
  const maxTokens = Math.max(32, Math.floor(maximumTokens));
  if (estimateTextTokens(text) <= maxTokens) return { content: text, trimmed: false };
  const maxCharacters = Math.max(128, Math.floor(maxTokens * 3.45));
  const head = Math.floor(maxCharacters * 0.68);
  const tail = Math.max(0, maxCharacters - head - 24);
  return {
    content: text.slice(0, head) + '\n… Inhalt für Kontextfenster gekürzt …\n' + (tail ? text.slice(-tail) : ''),
    trimmed: true,
  };
}

function isPriorityContext(message) {
  const content = String(message?.content || '');
  return /^(?:NUTZERGEDÄCHTNIS|LOKALE PROJEKTREFERENZEN|EXTRAKTIVE ZUSAMMENFASSUNG)/.test(content);
}

export function planChatTokenBudget({
  prompt = '',
  mode = 'fast',
  maximum = 8192,
  contextLength = 8192,
  messages = [],
  imageCount = 0,
  safetyTokens = CONTEXT_SAFETY_TOKENS,
} = {}) {
  const context = Math.max(CONTEXT_MIN, Math.min(CONTEXT_MAX, Math.floor(Number(contextLength) || CONTEXT_MIN)));
  const ceiling = normalizeTokenCeiling(maximum);
  const requestedOutputTokens = estimateAdaptiveTokenBudget({ prompt, mode, maximum: ceiling });
  // Prevent a large requested answer from starving the input side of a small context window.
  const candidateOutputTokens = Math.min(requestedOutputTokens, Math.max(768, Math.floor(context * 0.4)));
  const imageReserveTokens = Math.max(0, Math.min(4, Math.floor(Number(imageCount) || 0))) * 768;
  const safeMargin = Math.max(128, Math.min(2048, Math.floor(Number(safetyTokens) || CONTEXT_SAFETY_TOKENS)));
  const maximumInputTokens = Math.max(512, context - candidateOutputTokens - safeMargin - imageReserveTokens);
  const source = Array.isArray(messages)
    ? messages.filter(message => message && ['system', 'user', 'assistant'].includes(message.role) && typeof message.content === 'string')
    : [];

  const system = source.filter(message => message.role === 'system');
  const lastUserIndex = source.map(message => message.role).lastIndexOf('user');
  const latestUser = lastUserIndex >= 0 ? [source[lastUserIndex]] : [];
  const usedIndexes = new Set([...system, ...latestUser].map(message => source.indexOf(message)));
  const priority = source.filter((message, index) => !usedIndexes.has(index) && isPriorityContext(message));
  const recent = source.map((message, index) => ({ message, index }))
    .filter(item => !usedIndexes.has(item.index) && !isPriorityContext(item.message))
    .reverse();

  let remaining = maximumInputTokens;
  let trimmed = false;
  let droppedMessages = 0;
  const kept = new Map();

  const addMessage = (message, key, required = false) => {
    const fullCost = estimateTextTokens(message.content) + MESSAGE_OVERHEAD_TOKENS;
    if (fullCost <= remaining) {
      kept.set(key, message);
      remaining -= fullCost;
      return;
    }
    if (!required && remaining < 64) {
      droppedMessages += 1;
      trimmed = true;
      return;
    }
    const availableContentTokens = Math.max(32, remaining - MESSAGE_OVERHEAD_TOKENS);
    const clipped = clipContentToTokenBudget(message.content, availableContentTokens);
    const clippedCost = estimateTextTokens(clipped.content) + MESSAGE_OVERHEAD_TOKENS;
    kept.set(key, { ...message, content: clipped.content });
    remaining = Math.max(0, remaining - Math.min(remaining, clippedCost));
    trimmed = true;
  };

  system.forEach((message, index) => addMessage(message, 'system-' + index, true));
  // The actual question is more important than optional notes and older turns.
  latestUser.forEach((message, index) => addMessage(message, 'latest-' + index, true));
  priority.forEach((message, index) => addMessage(message, 'priority-' + index));
  recent.forEach(item => addMessage(item.message, 'recent-' + item.index));

  const fittedMessages = source.map((message, index) => {
    const key = message.role === 'system'
      ? 'system-' + system.indexOf(message)
      : isPriorityContext(message)
        ? 'priority-' + priority.indexOf(message)
        : index === lastUserIndex
          ? 'latest-0'
          : 'recent-' + index;
    return kept.get(key);
  }).filter(Boolean);

  const actualEstimate = estimateMessagesTokens(fittedMessages) + imageReserveTokens;
  const availableForOutput = Math.max(TOKEN_CEILING_MIN, context - actualEstimate - safeMargin);
  const outputTokens = Math.max(TOKEN_CEILING_MIN, Math.min(candidateOutputTokens, availableForOutput));
  const outputLimitedByContext = outputTokens < candidateOutputTokens || requestedOutputTokens > candidateOutputTokens;
  const reasons = [];
  if (/\b(kurz|knapp|stichpunkte|ein satz|briefly|tl;dr)\b/i.test(prompt)) reasons.push('kurze Antwort gewünscht');
  else if (/\b(erstelle|baue|programmiere|implementiere|schreibe|repariere|debugge)\b/i.test(prompt)) reasons.push('Erstellungs-/Coding-Aufgabe');
  else if (mode === 'research') reasons.push('Recherche benötigt mehr Antwortplatz');
  else if (mode === 'think') reasons.push('gründlicher Modus');
  else reasons.push('normale Anfrage');
  if (trimmed) reasons.push('Kontext wurde angepasst');
  if (outputLimitedByContext) reasons.push('durch Kontextfenster begrenzt');

  return {
    messages: fittedMessages,
    contextLength: context,
    estimatedInputTokens: actualEstimate,
    imageReserveTokens,
    requestedOutputTokens,
    candidateOutputTokens,
    outputTokens,
    safetyTokens: safeMargin,
    trimmed,
    droppedMessages,
    outputLimitedByContext,
    estimated: true,
    reason: reasons.join(' · '),
    utilizationPercent: Math.min(100, Math.round(((actualEstimate + outputTokens + safeMargin) / context) * 100)),
  };
}

export function estimateAgentStepBudget(prompt = '') {
  const text = String(prompt || '').toLocaleLowerCase('de');
  const features = [
    /\b(menu|menü|startbildschirm|hauptmenü)\b/,
    /\b(level|welten|missionen|stufen)\b/,
    /\b(gegner|feinde|boss|ki-gegner)\b/,
    /\b(inventar|items|waffen|gegenstände)\b/,
    /\b(speichern|savegame|highscore|fortschritt)\b/,
    /\b(physik|kollision|bewegung|steuerung)\b/,
    /\b(animation|effekte|partikel|sounds?|musik)\b/,
    /\b(responsiv|mobile|touch|bildschirmgrößen)\b/,
    /\b(multiplayer|online|server|lobby)\b/,
    /\b(login|konto|datenbank|backend|api)\b/,
    /\b(mehrere dateien|mehrere seiten|dashboard|einstellungen)\b/,
    /\b(angeln|fischen|fische?|fischarten|fishing|minigame|minispiel|spielmechanik)\b/,
  ].filter(pattern => pattern.test(text)).length;
  const complex = /\b(komplex|vollständig|komplett|von grund auf|umfangreich|produktionsreif)\b/.test(text);
  const game = /\b(spiel|game|arcade|simulator)\b/.test(text);
  const site = /\b(website|webseite|html|ht+ml|webapp)\b/.test(text);
  return Math.max(24, Math.min(120, 24 + features * 5 + (complex ? 12 : 0) + (game ? 8 : 0) + (site ? 4 : 0)));
}

export function estimateAgentDurationMs(prompt = '') {
  const steps = estimateAgentStepBudget(prompt);
  return Math.max(10 * 60 * 1000, Math.min(60 * 60 * 1000, steps * 30000));
}

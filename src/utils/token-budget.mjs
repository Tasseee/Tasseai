const TOKEN_CEILING_MIN = 256;
const TOKEN_CEILING_MAX = 32768;

export function normalizeTokenCeiling(value, fallback = 8192) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(TOKEN_CEILING_MIN, Math.min(TOKEN_CEILING_MAX, Math.round(number)));
}

/** Per-request output cap, not target length. Models may stop earlier. */
export function estimateAdaptiveTokenBudget({ prompt = '', mode = 'fast', maximum = 8192, workflow = 'chat' } = {}) {
  const ceiling = normalizeTokenCeiling(maximum);
  const text = String(prompt || '').trim();
  const normalized = text.toLocaleLowerCase('de');
  const words = text.split(/\s+/).filter(Boolean).length;
  let estimate = ({ fast: 900, think: 2100, research: 2800, coding: 2600, security: 1700 })[mode] || 900;
  if (workflow === 'agent') estimate = 3800;
  if (workflow === 'video') estimate = 1800;
  if (workflow === 'image') estimate = 700;
  const shortAnswer = /\b(kurz|knapp|stichpunkte|ein satz|one sentence|briefly|tl;dr)\b/.test(normalized);
  const detailed = /\b(ausführlich|detailliert|vollständig|komplett|schritt für schritt|gründlich|umfassend)\b/.test(normalized);
  const codingAction = /\b(erstelle|erstellen|baue|bauen|programmiere|implementiere|schreibe|schreib|mache|mach|fixe|repariere|debugge|create|build|develop)\b/.test(normalized);
  const gameOrSite = /\b(spiel|game|website|webseite|html|ht+ml|webapp|anwendung)\b/.test(normalized);
  const complex = /\b(komplex|vollständig|komplett|mehrere dateien|von grund auf|produktionsreif|mit menü|level|inventar|gegner|physik|speichern|highscore|animation|effekte|responsiv)\b/.test(normalized);
  const multiFeature = /\b(mit|einschließlich|plus|sowie|und)\b/.test(normalized) && /[,;]|\b(und|sowie|plus)\b/.test(normalized);
  if (codingAction) estimate += 900;
  if (workflow === 'agent' && codingAction) estimate += 600;
  if (gameOrSite && codingAction) estimate += 700;
  if (complex) estimate += 1500;
  if (multiFeature) estimate += Math.min(1800, 350 + Math.floor(words / 18) * 180);
  if (words > 70) estimate += Math.min(1800, Math.floor((words - 70) / 35) * 220);
  if (detailed) estimate += 1100;
  if (shortAnswer) estimate = Math.min(estimate, 650);
  estimate = Math.ceil(estimate / 256) * 256;
  return Math.max(TOKEN_CEILING_MIN, Math.min(ceiling, estimate));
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
  ].filter(pattern => pattern.test(text)).length;
  const complex = /\b(komplex|vollständig|komplett|von grund auf|umfangreich|produktionsreif)\b/.test(text);
  const game = /\b(spiel|game|arcade|simulator)\b/.test(text);
  const site = /\b(website|webseite|html|ht+ml|webapp)\b/.test(text);
  return Math.max(12, Math.min(56, 12 + features * 3 + (complex ? 8 : 0) + (game ? 5 : 0) + (site ? 2 : 0)));
}

export function estimateAgentDurationMs(prompt = '') {
  const steps = estimateAgentStepBudget(prompt);
  return Math.max(4 * 60 * 1000, Math.min(20 * 60 * 1000, steps * 18000));
}

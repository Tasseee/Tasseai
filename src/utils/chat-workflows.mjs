import { isExploratoryInterest } from './chat-intent.mjs';

export function stripTransientMessages(messages) {
  return (Array.isArray(messages) ? messages : []).map(message => {
    const safe = { ...message };
    delete safe.imageSrc;
    delete safe.images;
    delete safe.imageData;
    return safe;
  });
}

export function shouldStartCodingTask(text, mode, history = []) {
  const prompt = String(text || '').trim();
  if (!prompt || isExploratoryInterest(prompt, history)) return false;
  if (/^(was ist|was bedeutet|warum|erkläre|erklär|wie funktioniert|kannst du erklären|what is|why does|explain)\b/i.test(prompt)) return false;
  const howToQuestion = /^(?:how\s+(?:do|can|should)\s+i\b|how\s+to\b|wie\s+(?:kann|soll|muss)\s+ich\b|wie\s+(?:erstelle|baue|programmiere|installiere|richte|konfiguriere)\s+ich\b)/i;
  if (howToQuestion.test(prompt)) return false;
  const action = /\b(erstelle|erstellen|erstell|baue|bauen|programmiere|programmieren|implementiere|implementieren|bearbeite|bearbeiten|ändere|ändern|verbessere|verbessern|behebe|beheben|repariere|reparieren|fixe|fix|debugge|debuggen|refactor|refaktoriere|optimiere|optimieren|füge hinzu|schreibe|schreib|mach|mache|erzeuge|create|build|implement|modify)\b/i;
  if (!action.test(prompt)) return false;
  if (mode === 'coding') return true;
  return /\b(website|webseite|html|ht+ml|javascript|app|anwendung|spiel|game|code|programm|projekt|funktion|feature|bug|fehler|error|button|api|script|datei|komponente|server|bot|code)\b/i.test(prompt);
}

export function shouldAutoCreateWorkspace(text) {
  const prompt = String(text || '').trim();
  if (!prompt) return false;
  const action = /\b(erstelle|erstellen|erstell|baue|bauen|programmiere|programmieren|schreibe|schreib|mach|mache|erzeuge|create|build|make|develop)\b/i.test(prompt);
  if (!action) return false;
  const existingProject = /\b(mein bestehendes projekt|bestehenden projektordner|vorhandenes projekt|vorhandenen ordner|in meinem projekt|in diesem projekt|im geöffneten projekt|in der geöffneten datei|in dieser datei|diese datei ändern|meinen code ändern|meinem code|meiner app|meinem projekt|bug in meiner|fehler in meiner|bug in meinem|fehler in meinem)\b/i.test(prompt);
  if (existingProject) return false;
  return /\b(website|webseite|html|ht+ml|css|javascript|spiel|game|app|anwendung|projekt|datei|script|tool|prototyp|von grund auf|neu erstellen)\b/i.test(prompt);
}

export function suggestProjectName(text) {
  const prompt = String(text || '').toLowerCase();
  if (/\b(angel\w*|fisch\w*|fishing)\b/.test(prompt) && /\b(spiel|game|minigame|minispiel)\b/.test(prompt)) return 'TasseAI-Angelspiel';
  if (/\b(spiel|game|tiktok|arcade)\b/.test(prompt)) return 'TasseAI-Spielprojekt';
  if (/\b(website|webseite|html|ht+ml|landingpage)\b/.test(prompt)) return 'TasseAI-Website';
  if (/\b(app|anwendung|mobile)\b/.test(prompt)) return 'TasseAI-App';
  return 'TasseAI-Neues-Projekt';
}


const CODING_INCOMPLETE_RESULT = /(?:zeitbudget|arbeitslimit).{0,80}erreicht|nicht\s+(?:als\s+)?fertig(?:\s+bestätigt)?|nicht\s+abgeschlossen|noch\s+nicht\s+(?:vollständig|fertig)|weitere\s+arbeit.{0,60}aus|aufgabe.{0,60}offen/i;
const CODING_COMPLETE_RESULT = /(?:unabhängige\s+abnahme|abschlussprüfung).{0,100}\b(?:bestätigt|bestanden)\b|\bcoding-auftrag\s+(?:ist\s+)?abgeschlossen\b|\b(?:auftrag|aufgabe|projekt)\b.{0,50}\b(?:erfolgreich|vollständig|komplett)\s+(?:abgeschlossen|fertiggestellt)\b|\b(?:auftrag|aufgabe)\s+ist\s+(?:jetzt\s+)?fertig\b|\bich\s+bin\s+(?:jetzt\s+)?fertig\b/i;

/**
 * Finds the most recent coding request that stopped before completion.
 * Metadata is used for new conversations; text markers keep older histories usable.
 */
export function findPendingCodingTask(messages = []) {
  const history = Array.isArray(messages) ? messages : [];
  for (let index = history.length - 1; index >= 0; index -= 1) {
    const item = history[index];
    if (item?.role !== 'user' || typeof item.content !== 'string') continue;
    const isMarkedTask = item.codingTask === true;
    if (!isMarkedTask && !shouldStartCodingTask(item.content, 'fast', history.slice(0, index))) continue;

    const later = history.slice(index + 1);
    const assistants = later.filter(message => message?.role === 'assistant');
    if (!assistants.length) continue;
    const taskId = item.codingTaskId || item.id || '';
    const linked = taskId
      ? assistants.filter(message => message.codingTaskId === taskId)
      : assistants;
    const latestState = [...linked].reverse().map(message => message.codingTaskState).find(Boolean) || '';
    if (['complete', 'needs_approval', 'cancelled', 'running'].includes(latestState)) continue;
    if (['needs_attention', 'error'].includes(latestState)) {
      return {
        task: String(item.codingTaskOriginalPrompt || item.content).slice(0, 20000),
        taskId,
        workspaceId: item.codingWorkspaceId || linked.find(message => message.codingWorkspaceId)?.codingWorkspaceId || '',
      };
    }

    const completed = assistants.some(message => CODING_COMPLETE_RESULT.test(String(message.content || '')));
    if (completed) continue;
    const incomplete = [...assistants].reverse().find(message => CODING_INCOMPLETE_RESULT.test(String(message.content || '')));
    if (!incomplete) continue;
    return {
      task: String(item.codingTaskOriginalPrompt || item.content).slice(0, 20000),
      taskId,
      workspaceId: item.codingWorkspaceId || incomplete.codingWorkspaceId || '',
    };
  }
  return null;
}

/**
 * Interprets status and continuation messages against the unfinished coding task.
 * It never creates a new task from a short confirmation alone.
 */
export function getCodingTaskFollowUp(message, history = []) {
  const pending = findPendingCodingTask(history);
  if (!pending) return null;
  const text = String(message || '').trim().toLocaleLowerCase('de').replace(/[.!?…]+$/g, '').trim();
  if (!text) return null;

  if (/^(?:bist du|seid ihr)\s+(?:schon\s+)?fertig$/.test(text)
    || /^(?:ist das|ist dein)\s+(?:spiel|projekt|website|programm)\s+(?:schon\s+)?fertig$/.test(text)) {
    return { type: 'status', ...pending };
  }

  const explicitResume = /^(?:(?:ja|okay|ok|bitte)\s+)?(?:erstelle|erstell|baue|bau|programmiere|mach|mache|setz|setze|führe|fuehre|arbeite)\s+(?:es|das|dasselbe|genau\s+das)\b/.test(text)
    || /^(?:(?:ja|okay|ok|bitte)\s+)?(?:mach|mache)\s+weiter\b/.test(text)
    || /^(?:(?:ja|okay|ok|bitte)\s+)?(?:setz|setze)\s+(?:es\s+)?fort\b/.test(text)
    || /^(?:ja\s+)?(?:mach|mache)\s+(?:es|das|bitte)\s+(?:jetzt\s+)?(?:fertig|weiter|komplett)$/.test(text)
    || /^(?:warum|wieso|weshalb)\b.*\b(?:nicht\s+fertig|nicht\s+abgeschlossen|nicht\s+zu\s+ende|nicht\s+fertiggestellt)\b/.test(text)
    || /^(?:du\s+hast|du\s+machst)\b.*\b(?:nicht\s+fertig|nicht\s+abgeschlossen)\b/.test(text);
  return explicitResume ? { type: 'resume', ...pending } : null;
}

export function isVisionModel(model) {
  const name = String(model || '').toLowerCase();
  return /vision|llava|moondream|bakllava|gemma3|qwen3\.8(?::|$)|qwen\d+(?:\.\d+)?vl|(?:^|[-_.])vl(?:[-_.:]|$)/i.test(name);
}

export function shouldStartImageGeneration(text, imageMode = false) {
  if (imageMode) return true;
  return /\b(erstelle|generiere|zeichne|male|mach|mache|create|draw|generate)\b.{0,120}\b(bild|bilder|foto|fotos|illustration|grafik|wallpaper|hintergrundbild)\b/i.test(String(text || ''));
}

export function buildImagePrompt(text, style = 'standard') {
  const suffixes = {
    standard: '',
    realistic: ', photorealistic, natural cinematic lighting, highly detailed',
    cinematic: ', cinematic composition, dramatic yet natural lighting, rich atmosphere, professional color grading',
    illustration: ', polished digital illustration, clear shapes, intentional composition, refined details',
    anime: ', polished anime illustration, expressive colors, clean line art',
    watercolor: ', traditional watercolor painting, delicate paper texture, soft pigment transitions',
    threeD: ', high quality 3D render, detailed materials, soft studio lighting, realistic shadows',
    product: ', premium commercial product photography, clean studio background, softbox lighting, crisp focus',
    logo: ', clean vector logo design, simple bold silhouette, balanced negative space, plain background',
    pixel: ', pixel art, 16-bit game art, crisp pixel clusters',
    blocky: ', voxel blocks, cubic game world, playful block-based style',
  };
  return String(text || '').trim() + (suffixes[style] || '');
}

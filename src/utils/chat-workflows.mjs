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
  const action = /\b(erstelle|erstellen|erstell|baue|bauen|programmiere|programmieren|implementiere|implementieren|bearbeite|bearbeiten|ändere|ändern|repariere|reparieren|fixe|fix|debugge|debuggen|refactor|refaktoriere|füge hinzu|schreibe|schreib|mach|mache|erzeuge|create|build|implement|modify)\b/i;
  if (!action.test(prompt)) return false;
  if (mode === 'coding') return true;
  return /\b(website|webseite|html|ht+ml|javascript|app|anwendung|spiel|game|code|programm|projekt|funktion|feature|bug|fehler|button|api|script|datei|komponente|server|bot)\b/i.test(prompt);
}

export function shouldAutoCreateWorkspace(text) {
  const prompt = String(text || '').trim();
  if (!prompt) return false;
  const action = /\b(erstelle|erstellen|erstell|baue|bauen|programmiere|programmieren|schreibe|schreib|mach|mache|erzeuge|create|build|make|develop)\b/i.test(prompt);
  if (!action) return false;
  const existingProject = /\b(mein bestehendes projekt|bestehenden projektordner|vorhandenes projekt|vorhandenen ordner|in meinem projekt|in diesem projekt|im geöffneten projekt|in der geöffneten datei|in dieser datei|diese datei ändern|meinen code ändern|bug in meiner|fehler in meiner)\b/i.test(prompt);
  if (existingProject) return false;
  return /\b(website|webseite|html|ht+ml|css|javascript|spiel|game|app|anwendung|projekt|datei|script|tool|prototyp|von grund auf|neu erstellen)\b/i.test(prompt);
}

export function suggestProjectName(text) {
  const prompt = String(text || '').toLowerCase();
  if (/\b(spiel|game|tiktok|arcade)\b/.test(prompt)) return 'TasseAI-Spielprojekt';
  if (/\b(website|webseite|html|ht+ml|landingpage)\b/.test(prompt)) return 'TasseAI-Website';
  if (/\b(app|anwendung|mobile)\b/.test(prompt)) return 'TasseAI-App';
  return 'TasseAI-Neues-Projekt';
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
    anime: ', polished anime illustration, expressive colors, clean line art',
    pixel: ', pixel art, 16-bit game art, crisp pixel clusters',
    blocky: ', voxel blocks, cubic game world, playful block-based style',
  };
  return String(text || '').trim() + (suffixes[style] || '');
}

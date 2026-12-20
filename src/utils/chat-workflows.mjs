export function stripTransientMessages(messages) {
  return (Array.isArray(messages) ? messages : []).map(message => {
    const safe = { ...message };
    delete safe.imageSrc;
    return safe;
  });
}

export function shouldStartCodingTask(text, mode) {
  const prompt = String(text || '').trim();
  if (!prompt) return false;
  if (/^(was ist|was bedeutet|warum|erkläre|erklär|wie funktioniert|kannst du erklären|what is|why does|explain)\b/i.test(prompt)) return false;
  const action = /\b(erstelle|erstellen|baue|bauen|programmiere|programmieren|implementiere|implementieren|bearbeite|bearbeiten|ändere|ändern|repariere|reparieren|fixe|fix|debugge|debuggen|refactor|refaktoriere|füge hinzu|schreibe|schreib|create|build|implement|modify)\b/i;
  if (!action.test(prompt)) return false;
  if (mode === 'coding') return true;
  return /\b(website|webseite|app|anwendung|spiel|game|code|programm|projekt|funktion|feature|bug|fehler|button|api|script|datei|komponente|server|bot)\b/i.test(prompt);
}

export function shouldStartImageGeneration(text, imageMode = false) {
  if (imageMode) return true;
  return /\b(erstelle|generiere|zeichne|male|mach|mache|create|draw|generate)\b.{0,90}\b(bild|bilder|foto|fotos|illustration|grafik|wallpaper|hintergrundbild)\b/i.test(String(text || ''));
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

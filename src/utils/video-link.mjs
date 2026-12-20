export function extractSupportedClipLink(text) {
  const match = String(text ?? '').match(/https:\/\/(?:www\.)?(?:youtube\.com|youtu\.be|twitch\.tv|clips\.twitch\.tv)\/[^\s<>"']+/i);
  if (!match) return null;

  const candidate = match[0].replace(/[),.;!?]+$/, '');
  try {
    const url = new URL(candidate);
    if (url.protocol !== 'https:') return null;
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    if (!['youtube.com', 'm.youtube.com', 'youtu.be', 'twitch.tv', 'm.twitch.tv', 'clips.twitch.tv'].includes(host)) {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}

export function shouldStartClipWorkflow(text, url) {
  if (!url) return false;
  const message = String(text ?? '').trim().replace(/[),.;!?]+$/, '');
  if (message === url) return true;
  return /\b(?:clip|clips|tiktok|shorts|reels|highlight|highlights|schneid|schneiden|cut|cutten|video\s*(?:machen|erstellen))\b/i.test(String(text ?? ''));
}


const CLIP_COUNT_WORDS = new Map([
  ['eins', 1], ['ein', 1], ['eine', 1], ['einen', 1],
  ['zwei', 2], ['drei', 3], ['vier', 4], ['fünf', 5],
  ['sechs', 6], ['sieben', 7], ['acht', 8], ['neun', 9],
  ['zehn', 10], ['elf', 11], ['zwölf', 12], ['zwoelf', 12],
  ['dreizehn', 13], ['vierzehn', 14], ['fünfzehn', 15],
  ['sechzehn', 16], ['siebzehn', 17], ['achtzehn', 18],
  ['neunzehn', 19], ['zwanzig', 20],
]);

export function parseRequestedClipCount(text, fallback = 5) {
  const safeFallback = Math.max(1, Math.min(20, Math.floor(Number(fallback) || 5)));
  const source = String(text || '').toLocaleLowerCase('de');
  const match = source.match(/\b(\d{1,2}|eins?|eine|einen|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|elf|zwölf|zwoelf|dreizehn|vierzehn|fünfzehn|sechzehn|siebzehn|achtzehn|neunzehn|zwanzig)\s*(?:tiktoks?|clips?|shorts?|reels?|highlights?)\b/u);
  if (!match) return safeFallback;
  const word = match[1];
  const value = /^\d+$/.test(word) ? Number(word) : CLIP_COUNT_WORDS.get(word);
  return Number.isFinite(value) ? Math.max(1, Math.min(20, Math.floor(value))) : safeFallback;
}

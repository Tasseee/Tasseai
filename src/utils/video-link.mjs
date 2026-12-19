export function extractSupportedClipLink(text) {
  const match = String(text ?? '').match(/https:\/\/(?:www\\.)?(?:youtube\\.com|youtu\\.be|twitch\\.tv|clips\\.twitch\\.tv)\\/[^\\s<>"']+/i);
  if (!match) return null;

  const candidate = match[0].replace(/[),.;!?]+$/, '');
  try {
    const url = new URL(candidate);
    if (url.protocol !== 'https:') return null;
    const host = url.hostname.toLowerCase().replace(/^www\\./, '');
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
  return /\\b(?:clip|clips|tiktok|shorts|reels|highlight|highlights|schneid|schneiden|cut|cutten|video\\s*(?:machen|erstellen))\\b/i.test(String(text ?? ''));
}

'use strict';

const { validateSupportedVideoUrl } = require('./video-url.cjs');

const MAX_PAGE_CHARS = 15 * 1024 * 1024;
const MAX_CAPTION_CHARS = 8 * 1024 * 1024;

function extractBalancedJson(source, offset) {
  const start = source.indexOf('{', offset);
  if (start < 0) return null;
  let depth = 0;
  let quoted = false;
  let escaped = false;
  for (let index = start; index < source.length; index += 1) {
    const character = source[index];
    if (quoted) {
      if (escaped) escaped = false;
      else if (character === '\\') escaped = true;
      else if (character === '"') quoted = false;
      continue;
    }
    if (character === '"') quoted = true;
    else if (character === '{') depth += 1;
    else if (character === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, index + 1);
    }
  }
  return null;
}

function extractYouTubePlayerResponse(html) {
  const source = String(html || '');
  const markers = [/ytInitialPlayerResponse\s*=\s*/g, /"ytInitialPlayerResponse"\s*:\s*/g];
  for (const marker of markers) {
    const match = marker.exec(source);
    if (!match) continue;
    const json = extractBalancedJson(source, match.index + match[0].length);
    if (!json) continue;
    try {
      const parsed = JSON.parse(json);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch {}
  }
  return null;
}

function decodeEntities(value) {
  return String(value || '').replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (whole, entity) => {
    const lower = entity.toLowerCase();
    if (lower === 'amp') return '&';
    if (lower === 'lt') return '<';
    if (lower === 'gt') return '>';
    if (lower === 'quot') return '"';
    if (lower === 'apos') return "'";
    if (lower === 'nbsp') return ' ';
    const hex = lower.startsWith('#x');
    const code = Number.parseInt(lower.slice(hex ? 2 : 1), hex ? 16 : 10);
    if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return whole;
    try { return String.fromCodePoint(code); } catch { return whole; }
  });
}

function cleanCaptionText(value) {
  return decodeEntities(String(value || '').replace(/<[^>]*>/g, ''))
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseJson3Captions(payload, duration = Number.POSITIVE_INFINITY) {
  const source = typeof payload === 'string' ? JSON.parse(payload) : payload;
  if (!source || !Array.isArray(source.events)) return [];
  const rows = [];
  for (const event of source.events) {
    if (!event || !Array.isArray(event.segs)) continue;
    const text = cleanCaptionText(event.segs.map(segment => segment && segment.utf8 || '').join(''));
    if (!text) continue;
    const start = Number(event.tStartMs) / 1000;
    if (!Number.isFinite(start) || start < 0 || start >= duration) continue;
    const cueDuration = Number(event.dDurationMs) > 0 ? Number(event.dDurationMs) / 1000 : 2;
    const end = Math.min(duration, start + Math.max(0.25, cueDuration));
    if (end <= start) continue;
    const previous = rows[rows.length - 1];
    if (previous && previous.text === text && start <= previous.end + 0.15) {
      previous.end = Math.max(previous.end, end);
      continue;
    }
    rows.push({ start, end, text: text.slice(0, 1000) });
    if (rows.length >= 30000) break;
  }
  return rows.sort((a, b) => a.start - b.start);
}

function parseVttTimestamp(value) {
  const parts = String(value || '').split(':');
  if (parts.length < 2 || parts.length > 3) return NaN;
  const seconds = Number(parts.pop().replace(',', '.'));
  const minutes = Number(parts.pop());
  const hours = parts.length ? Number(parts.pop()) : 0;
  if (![hours, minutes, seconds].every(Number.isFinite)) return NaN;
  return hours * 3600 + minutes * 60 + seconds;
}

function parseWebVtt(text, duration = Number.POSITIVE_INFINITY) {
  const lines = String(text || '').replace(/^\uFEFF/, '').replace(/\r/g, '').split('\n');
  const rows = [];
  for (let index = 0; index < lines.length; index += 1) {
    const match = /^\s*(\S+)\s+-->\s+(\S+)/.exec(lines[index]);
    if (!match) continue;
    const start = parseVttTimestamp(match[1]);
    const rawEnd = parseVttTimestamp(match[2]);
    if (!Number.isFinite(start) || !Number.isFinite(rawEnd) || rawEnd <= start || start < 0 || start >= duration) continue;
    const cueLines = [];
    index += 1;
    while (index < lines.length && lines[index].trim()) {
      if (!/^\s*(?:NOTE|STYLE|REGION)\b/.test(lines[index])) cueLines.push(lines[index]);
      index += 1;
    }
    const value = cleanCaptionText(cueLines.join(' '));
    const end = Math.min(duration, rawEnd);
    if (value && end > start) rows.push({ start, end, text: value.slice(0, 1000) });
  }
  return rows.sort((a, b) => a.start - b.start);
}

function selectCaptionTrack(tracks, preferredLanguages = ['de', 'en']) {
  if (!Array.isArray(tracks) || !tracks.length) return null;
  const languageRank = language => {
    const code = String(language || '').toLowerCase().split('-')[0];
    const index = preferredLanguages.indexOf(code);
    return index >= 0 ? (preferredLanguages.length - index) * 100 : 10;
  };
  return tracks
    .filter(track => track && typeof track.baseUrl === 'string' && track.baseUrl)
    .slice()
    .sort((a, b) => {
      const rankA = languageRank(a.languageCode) + (a.kind === 'asr' ? 0 : 15) + (a.isDefault ? 8 : 0);
      const rankB = languageRank(b.languageCode) + (b.kind === 'asr' ? 0 : 15) + (b.isDefault ? 8 : 0);
      return rankB - rankA;
    })[0] || null;
}

async function fetchYouTubeCaptions(sourceUrl, options = {}) {
  const source = validateSupportedVideoUrl(sourceUrl, true);
  if (source.provider !== 'youtube') return null;
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  if (typeof fetchImpl !== 'function') throw new TypeError('Fetch ist nicht verfügbar.');
  const signal = options.signal;
  const duration = Number.isFinite(Number(options.duration)) && Number(options.duration) > 0
    ? Number(options.duration)
    : Number.POSITIVE_INFINITY;
  const pageUrl = 'https://www.youtube.com/watch?v=' + encodeURIComponent(source.videoId) + '&hl=de';
  const pageResponse = await fetchImpl(pageUrl, {
    method: 'GET',
    headers: {
      'Accept': 'text/html,application/xhtml+xml',
      'Accept-Language': 'de-DE,de;q=0.9,en;q=0.7',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
    },
    redirect: 'follow',
    signal,
  });
  if (!pageResponse || !pageResponse.ok) {
    throw new Error('YouTube konnte die Untertitelinformationen nicht bereitstellen.');
  }
  const html = await pageResponse.text();
  if (html.length > MAX_PAGE_CHARS) throw new Error('Die YouTube-Seite ist zu groß für die lokale Untertitelprüfung.');
  const player = extractYouTubePlayerResponse(html);
  const tracks = player?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
  const track = selectCaptionTrack(tracks);
  if (!track) return null;

  let captionUrl;
  try { captionUrl = new URL(track.baseUrl); }
  catch { throw new Error('YouTube hat eine ungültige Untertiteladresse geliefert.'); }
  const host = captionUrl.hostname.toLowerCase();
  if (captionUrl.protocol !== 'https:' || !(host === 'youtube.com' || host.endsWith('.youtube.com'))) {
    throw new Error('Die Untertiteladresse gehört nicht zu YouTube.');
  }

  captionUrl.searchParams.set('fmt', 'json3');
  const captionResponse = await fetchImpl(captionUrl.toString(), {
    method: 'GET',
    headers: { 'Accept': 'application/json,text/plain,*/*', 'Accept-Language': 'de-DE,de;q=0.9,en;q=0.7' },
    redirect: 'follow',
    signal,
  });
  if (!captionResponse || !captionResponse.ok) {
    throw new Error('Der YouTube-Untertiteltrack konnte nicht geladen werden.');
  }
  const captionText = await captionResponse.text();
  if (captionText.length > MAX_CAPTION_CHARS) throw new Error('Der YouTube-Untertiteltrack ist zu groß.');
  let segments = [];
  try { segments = parseJson3Captions(captionText, duration); } catch {}
  if (!segments.length) {
    const vttUrl = new URL(captionUrl);
    vttUrl.searchParams.set('fmt', 'vtt');
    const vttResponse = await fetchImpl(vttUrl.toString(), {
      method: 'GET',
      headers: { 'Accept': 'text/vtt,text/plain,*/*' },
      redirect: 'follow',
      signal,
    });
    if (vttResponse?.ok) {
      const vttText = await vttResponse.text();
      if (vttText.length <= MAX_CAPTION_CHARS) segments = parseWebVtt(vttText, duration);
    }
  }
  if (!segments.length) return null;
  return {
    segments,
    language: String(track.languageCode || 'unknown').slice(0, 20),
    isAutoGenerated: track.kind === 'asr',
    trackName: cleanCaptionText(track.name?.simpleText || track.name?.runs?.map(item => item.text || '').join(' ') || '').slice(0, 80),
  };
}

module.exports = {
  extractYouTubePlayerResponse,
  parseJson3Captions,
  parseWebVtt,
  selectCaptionTrack,
  fetchYouTubeCaptions,
};

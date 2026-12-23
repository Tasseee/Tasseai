'use strict';

const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { Readable, Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { pathToFileURL } = require('node:url');
const { validateSupportedVideoUrl } = require('./video-url.cjs');
const { fetchYouTubeCaptions } = require('./youtube-captions.cjs');

function shouldImportYouTubeCaptions(sourceUrl) {
  if (typeof sourceUrl !== 'string' || !sourceUrl.trim()) return false;
  try {
    return validateSupportedVideoUrl(sourceUrl, true).provider === 'youtube';
  } catch {
    return false;
  }
}

const VIDEO_EXT = new Set([".mp4",".mov",".mkv",".webm",".avi",".m4v",".mpg",".mpeg",".m2v",".ts",".m2ts",".mts",".wmv",".flv",".3gp",".ogv",".vob",".mxf",".asf",".f4v"]);
const VOICE_MIME_EXTENSIONS = new Map([
  ['audio/webm', '.webm'],
  ['audio/ogg', '.ogg'],
  ['audio/mp4', '.mp4'],
  ['audio/wav', '.wav'],
  ['audio/x-wav', '.wav'],
]);
function decodeVoiceAudioInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Sprachaufnahme ist ungültig.');
  const mimeType = String(input.mimeType || '').split(';')[0].trim().toLowerCase();
  const extension = VOICE_MIME_EXTENSIONS.get(mimeType);
  if (!extension) throw new Error('Dieses Audioformat wird für lokale Spracheingabe nicht unterstützt.');
  const base64 = input.base64;
  if (typeof base64 !== 'string' || base64.length < 1000 || base64.length > 11200000
    || base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    throw new Error('Audiodaten sind leer, zu groß oder ungültig kodiert.');
  }
  const buffer = Buffer.from(base64, 'base64');
  if (buffer.length < 768 || buffer.length > 8 * 1024 * 1024
    || buffer.toString('base64') !== base64) {
    throw new Error('Audiodaten sind leer, zu groß oder ungültig kodiert.');
  }
  return { buffer, mimeType, extension };
}
function normalizeVoiceTranscript(value) {
  return String(value || '').replace(/\u0000/g, '').replace(/[\u0001-\u0008\u000b\u000c\u000e-\u001f]/g, ' ')
    .replace(/\s+/g, ' ').trim().slice(0, 6000);
}

const MEDIA_LICENSE_ALLOWLIST = new Set(['cc0', 'pdm', 'by']);
function cleanMediaText(value, maxLength = 180) {
  return String(value || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#39;/gi, "'")
    .replace(/&#x([0-9a-f]{2,6});/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/[\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLength);
}
function buildOpenverseMusicSearchUrl(query, pageSize = 16) {
  const url = new URL('https://api.openverse.org/v1/audio/');
  url.searchParams.set('q', String(query || 'instrumental background music').slice(0, 120));
  url.searchParams.set('license', 'cc0,pdm,by');
  url.searchParams.set('license_type', 'commercial');
  url.searchParams.set('category', 'music');
  url.searchParams.set('page_size', String(Math.max(1, Math.min(20, Math.floor(Number(pageSize) || 16)))));
  url.searchParams.set('mature', 'false');
  return url.toString();
}
function mediaHostRoots(landingUrl, directUrl, source = '') {
  const roots = new Set();
  for (const candidate of [landingUrl, directUrl]) {
    try { roots.add(new URL(candidate).hostname.toLowerCase()); } catch {}
  }
  const combined = String(source || '').toLowerCase() + ' ' + String(landingUrl || '').toLowerCase();
  for (const root of ['wikimedia.org', 'archive.org', 'freesound.org', 'ccmixter.org', 'jamendo.com']) {
    if (combined.includes(root)) roots.add(root);
  }
  return [...roots];
}
function isAllowedMediaHost(hostname, roots) {
  const host = String(hostname || '').toLowerCase();
  return (Array.isArray(roots) ? roots : []).some(root => {
    const safeRoot = String(root || '').toLowerCase();
    return safeRoot && (host === safeRoot || host.endsWith('.' + safeRoot));
  });
}
function normaliseOpenverseAudio(row) {
  if (!row || typeof row !== 'object') return null;
  const license = String(row.license || '').toLowerCase();
  if (!MEDIA_LICENSE_ALLOWLIST.has(license)) return null;
  let mediaUrl, landingUrl;
  try {
    mediaUrl = new URL(row.url);
    landingUrl = new URL(row.foreign_landing_url);
  } catch { return null; }
  if (mediaUrl.protocol !== 'https:' || landingUrl.protocol !== 'https:') return null;
  if (!Number.isFinite(Number(row.duration)) || Number(row.duration) < 3 || Number(row.duration) > 900) return null;
  const filetype = String(row.filetype || '').toLowerCase();
  if (!['mp3', 'ogg', 'wav', 'flac', 'm4a'].includes(filetype)) return null;
  const size = Number(row.filesize);
  if (Number.isFinite(size) && size > 80 * 1024 * 1024) return null;
  const id = 'music-' + String(row.id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 90);
  if (id === 'music-') return null;
  return {
    id, kind: 'music', title: cleanMediaText(row.title, 120) || 'Lizenzierter Musiktitel',
    creator: cleanMediaText(row.creator, 100) || 'Unbekannt',
    creatorUrl: typeof row.creator_url === 'string' ? row.creator_url : '',
    source: cleanMediaText(row.provider || row.source, 80),
    sourceUrl: landingUrl.toString(), url: mediaUrl.toString(),
    license: license.toUpperCase(), licenseVersion: cleanMediaText(row.license_version, 20),
    licenseUrl: typeof row.license_url === 'string' ? row.license_url : '',
    attribution: cleanMediaText(row.attribution, 500),
    duration: Number(row.duration), filetype, fileSize: Number.isFinite(size) ? size : null,
    allowedHosts: mediaHostRoots(landingUrl.toString(), mediaUrl.toString(), row.source),
    usage: license === 'cc0' || license === 'pdm' ? 'Public Domain / CC0' : 'CC BY: Namensnennung im Export erforderlich',
  };
}
function buildCommonsVideoSearchUrl(query, limit = 18) {
  const url = new URL('https://commons.wikimedia.org/w/api.php');
  url.searchParams.set('action', 'query');
  url.searchParams.set('generator', 'search');
  url.searchParams.set('gsrsearch', 'filetype:video ' + String(query || 'nature').slice(0, 100));
  url.searchParams.set('gsrnamespace', '6');
  url.searchParams.set('gsrlimit', String(Math.max(1, Math.min(30, Math.floor(Number(limit) || 18)))));
  url.searchParams.set('prop', 'imageinfo');
  url.searchParams.set('iiprop', 'url|extmetadata|size|mime');
  url.searchParams.set('format', 'json');
  url.searchParams.set('formatversion', '2');
  return url.toString();
}
function allowedCommonsLicense(value) {
  const license = cleanMediaText(value, 80).toLowerCase();
  if (!license || /\b(nc|nd|gfdl|non.?commercial|no.?derivatives)\b/.test(license)) return false;
  return license.includes('cc0') || license.includes('public domain')
    || /^cc by (2\.0|2\.5|3\.0|4\.0)$/.test(license);
}
function normaliseCommonsVideo(page) {
  const info = page?.imageinfo?.[0];
  if (!info || !String(info.mime || '').toLowerCase().startsWith('video/')) return null;
  const meta = info.extmetadata || {};
  const licenseName = cleanMediaText(meta.LicenseShortName?.value, 80);
  if (!allowedCommonsLicense(licenseName)) return null;
  let mediaUrl, landingUrl;
  try {
    mediaUrl = new URL(info.url);
    landingUrl = new URL(info.descriptionurl || ('https://commons.wikimedia.org/wiki/' + encodeURIComponent(page.title || '')));
  } catch { return null; }
  if (mediaUrl.protocol !== 'https:' || landingUrl.protocol !== 'https:' || !isAllowedMediaHost(mediaUrl.hostname, ['wikimedia.org'])) return null;
  const mime = String(info.mime).toLowerCase();
  const filetype = mime === 'video/mp4' ? 'mp4' : mime === 'video/webm' ? 'webm' : mime === 'video/ogg' ? 'ogv' : '';
  if (!filetype || Number(info.size) > 180 * 1024 * 1024) return null;
  const title = cleanMediaText(String(page.title || '').replace(/^File:/i, ''), 120);
  const creator = cleanMediaText(meta.Artist?.value || meta.Credit?.value || meta.Attribution?.value, 140);
  const licenseCode = licenseName.toLowerCase().includes('cc0') ? 'CC0'
    : licenseName.toLowerCase().includes('public domain') ? 'Public Domain' : licenseName;
  return {
    id: 'broll-' + String(page.pageid || crypto.createHash('sha1').update(title + mediaUrl.toString()).digest('hex')).slice(0, 80),
    kind: 'broll', title: title || 'Wikimedia Commons Video', creator: creator || 'Unbekannt',
    source: 'Wikimedia Commons', sourceUrl: landingUrl.toString(), url: mediaUrl.toString(),
    previewUrl: typeof info.thumburl === 'string' ? info.thumburl : '',
    license: licenseCode, licenseUrl: cleanMediaText(meta.LicenseUrl?.value, 300),
    attribution: creator ? 'Video: ' + creator + ' · ' + title + ' · ' + licenseCode : title + ' · ' + licenseCode,
    filetype, fileSize: Number(info.size) || null, duration: null,
    allowedHosts: ['wikimedia.org'], usage: licenseCode === 'CC0' || licenseCode === 'Public Domain'
      ? 'Public Domain / CC0' : 'CC BY: Namensnennung im Export erforderlich',
  };
}
function buildWordTokenList(segments) {
  return (Array.isArray(segments) ? segments : []).flatMap(row =>
    String(row?.text || '').normalize('NFKC').toLocaleLowerCase('de')
      .match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)?/gu) || []);
}
function wordTokenMatchRatio(referenceSegments, alignedSegments) {
  const reference = buildWordTokenList(referenceSegments);
  const aligned = buildWordTokenList(alignedSegments);
  if (!reference.length || !aligned.length) return 0;
  let cursor = 0, matched = 0;
  for (const word of reference) {
    const limit = Math.min(aligned.length, cursor + 5);
    let found = -1;
    for (let index = cursor; index < limit; index += 1) {
      if (aligned[index] === word) { found = index; break; }
    }
    if (found >= 0) { matched += 1; cursor = found + 1; }
  }
  return matched / reference.length;
}
function groupWordSegments(wordSegments, options = {}) {
  const maxChars = Math.max(12, Math.min(42, Number(options.maxChars) || 30));
  const maxWords = Math.max(2, Math.min(12, Number(options.maxWords) || 7));
  const maxGap = Math.max(0.12, Math.min(0.9, Number(options.maxGap) || 0.42));
  const input = (Array.isArray(wordSegments) ? wordSegments : [])
    .filter(row => Number.isFinite(Number(row?.start)) && Number.isFinite(Number(row?.end))
      && Number(row.end) > Number(row.start) && String(row.text || '').trim())
    .slice().sort((a, b) => Number(a.start) - Number(b.start));
  const output = [];
  let group = [];
  const flush = () => {
    if (!group.length) return;
    output.push({
      start: group[0].start, end: group[group.length - 1].end,
      text: group.map(row => row.text).join(' ').replace(/\s+([,.;:!?])/g, '$1').replace(/([([{])\s+/g, '$1').trim(),
    });
    group = [];
  };
  for (const row of input) {
    const text = String(row.text).trim();
    const previous = group[group.length - 1];
    const currentText = group.map(item => item.text).join(' ');
    const punctuationOnly = /^[,.;:!?…)\]}]+$/u.test(text);
    const startsNew = previous && (
      Number(row.start) - Number(previous.end) > maxGap
      || group.length >= maxWords
      || (currentText.length + text.length + 1 > maxChars && !punctuationOnly)
      || /[.!?…]$/u.test(previous.text)
    );
    if (startsNew) flush();
    if (punctuationOnly && group.length) {
      group[group.length - 1] = { ...group[group.length - 1], text: group[group.length - 1].text + text, end: Math.max(group[group.length - 1].end, row.end) };
    } else {
      group.push({ start: Number(row.start), end: Number(row.end), text });
    }
  }
  flush();
  return output;
}
function snapToBeatGrid(time, beatGrid, tolerance = 0.14) {
  const value = Number(time);
  const beats = Array.isArray(beatGrid?.beats) ? beatGrid.beats : [];
  if (!Number.isFinite(value) || !beats.length) return value;
  let best = value, distance = Infinity;
  for (const beat of beats) {
    const delta = Math.abs(Number(beat) - value);
    if (delta < distance) { best = Number(beat); distance = delta; }
    if (Number(beat) > value + tolerance) break;
  }
  return distance <= tolerance ? best : value;
}
function buildMusicMixFilter(duration, volume = 0.16, normalize = true, musicInput = 1, voiceInput = '[abase]') {
  const seconds = Number(duration);
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  const fadeOut = Math.min(1.5, seconds * 0.2);
  const fadeStart = Math.max(0, seconds - fadeOut);
  const music = '[' + Math.max(1, Math.floor(Number(musicInput) || 1)) + ':a]atrim=duration=' + seconds.toFixed(3)
    + ',asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.18,afade=t=out:st=' + fadeStart.toFixed(3) + ':d=' + fadeOut.toFixed(3)
    + ',volume=' + clamp(volume, 0.04, 0.35, 0.16).toFixed(3) + '[bgmusic]';
  const voice = String(voiceInput || '[abase]');
  const mix = voice + '[bgmusic]amix=inputs=2:duration=first:dropout_transition=2,'
    + 'alimiter=limit=0.95' + (normalize ? ',loudnorm=I=-16:TP=-1.5:LRA=11' : '') + '[aout]';
  return music + ';' + mix;
}
function buildBrollOverlayFilter(inputIndex, width, height, start, duration, inputLabel = '[v]', outputLabel = '[vbroll]') {
  const index = Math.max(1, Math.floor(Number(inputIndex) || 1));
  const w = Math.round(clamp(width, 2, 3840, 1080) / 2) * 2;
  const h = Math.round(clamp(height, 2, 3840, 1920) / 2) * 2;
  const at = clamp(start, 0, 86400, 0);
  const length = clamp(duration, 0.5, 12, 2.8);
  const end = at + length;
  return '[' + index + ':v]trim=start=0:duration=' + length.toFixed(3)
    + ',setpts=PTS-STARTPTS,scale=' + w + ':' + h
    + ':force_original_aspect_ratio=increase:force_divisible_by=2,crop=' + w + ':' + h
    + ',setsar=1[broll];' + inputLabel + '[broll]overlay=0:0:shortest=0:enable='
    + "'between(t," + at.toFixed(3) + ',' + end.toFixed(3) + ")'" + outputLabel;
}
async function downloadApprovedMedia(asset, destination, options = {}) {
  if (!asset || !Array.isArray(asset.allowedHosts) || !asset.allowedHosts.length) throw new Error('Das Medienobjekt hat keine geprüfte Downloadquelle.');
  const maxBytes = Math.max(1024, Math.min(220 * 1024 * 1024, Number(options.maxBytes) || 100 * 1024 * 1024));
  const signal = options.signal || AbortSignal.timeout(90000);
  let current = new URL(asset.url);
  let response = null;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    if (current.protocol !== 'https:' || !isAllowedMediaHost(current.hostname, asset.allowedHosts)) {
      throw new Error('Die Medienquelle liegt außerhalb des freigegebenen Lizenz-Hosts.');
    }
    response = await fetch(current, { redirect: 'manual', signal, headers: { 'User-Agent': 'TasseAI/0.5.1 media-library' } });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location) throw new Error('Die Medienquelle lieferte eine ungültige Weiterleitung.');
      current = new URL(location, current);
      continue;
    }
    break;
  }
  if (!response || !response.ok || !response.body) throw new Error('Die lizenzierte Mediendatei konnte nicht geladen werden.');
  const contentLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > maxBytes) throw new Error('Die Mediendatei ist größer als das erlaubte Download-Limit.');
  const expectedType = asset.kind === 'music' ? 'audio/' : 'video/';
  const contentType = String(response.headers.get('content-type') || '').toLowerCase();
  if (contentType && !contentType.includes(expectedType) && !contentType.includes('application/octet-stream')) {
    throw new Error('Die Downloadquelle lieferte nicht den erwarteten Medien-Dateityp.');
  }
  const temporary = destination + '.' + crypto.randomUUID() + '.part';
  let bytes = 0;
  const limiter = new Transform({
    transform(chunk, encoding, callback) {
      bytes += chunk.length;
      if (bytes > maxBytes) callback(new Error('Die Mediendatei überschreitet das Download-Limit.'));
      else callback(null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(response.body), limiter, fsSync.createWriteStream(temporary, { flags: 'wx' }), { signal });
    if (bytes < 1024) throw new Error('Die heruntergeladene Mediendatei ist leer oder unvollständig.');
    await fs.rename(temporary, destination);
    return { path: destination, bytes };
  } catch (error) {
    await fs.rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
}

const PROFILES = {
  universal: 'Finde klare Höhepunkte: überraschende Wendungen, starke Aussagen, Geschichten, Humor, Emotion, nützliche Erkenntnisse oder eine Pointe.',
  gaming: 'Gaming-/Minecraft-Profil: lustige Reaktionen, unerwartete Ereignisse, knappe Situationen, Erfolge, Fehlschläge, Clutches, Team-Momente und spannende Storys. Erfinde keine Spielereignisse.',
  podcast: 'Podcast-/Stream-Profil: pointierte Aussagen, spannende Geschichten, klare Meinungen, überraschende Erkenntnisse, humorvolle Dialoge, starke Fragen und Punchlines.',
  reaction: 'Reaction-Profil: Überraschung, nachvollziehbare Reaktion, Erwartung und Auflösung, Humor und emotionale Wendungen. Behaupte keine sichtbare Mimik, wenn nur das Transkript vorliegt.',
  tutorial: 'Tutorial-/Wissensprofil: Aha-Momente, konkrete Lösungen, nützliche Tipps, klare Erklärungen oder häufige Fehler mit hilfreicher Korrektur.',
  creator: 'Creator-/Vlog-Profil: persönliche Erlebnisse, klare Aussagen, sichtbare Aktionen, überraschende Details und Momente mit einem verständlichen Anfang und Ende.',
  funny: 'Funny-/Comedy-Profil: echte Pointen, unerwartete Reaktionen, Timing, Situationskomik und kurze Geschichten mit klarer Auflösung. Erfinde keine Witze oder Reaktionen.',
  vlog: 'Vlog-Profil: interessante Erlebnisse, Orts- oder Szenenwechsel, persönliche Erkenntnisse und kleine Geschichten mit nachvollziehbaren Höhepunkten.'
};
const SCHEMA = {
  type: 'object',
  properties: { highlights: { type: 'array', maxItems: 12, items: {
    type: 'object',
    properties: {
      start_seconds: { type: 'number', minimum: 0 }, end_seconds: { type: 'number', minimum: 0 },
      title: { type: 'string', maxLength: 90 }, reason: { type: 'string', maxLength: 240 },
      score: { type: 'integer', minimum: 0, maximum: 100 }, caption: { type: 'string', maxLength: 180 },
      hashtags: { type: 'array', maxItems: 8, items: { type: 'string', maxLength: 32 } }
    },
    required: ['start_seconds', 'end_seconds', 'title', 'reason', 'score', 'caption', 'hashtags'],
    additionalProperties: false
  }}},
  required: ['highlights'], additionalProperties: false
};
const MIN_HIGHLIGHT_SCORE = 60;
const VIDEO_CONTEXT_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string', maxLength: 420 },
    category: { type: 'string', enum: ['gaming', 'podcast', 'reaction', 'tutorial', 'vlog', 'other'] },
    tone: { type: 'string', enum: ['energetic', 'calm', 'informative', 'humorous', 'mixed'] },
    topics: { type: 'array', maxItems: 6, items: { type: 'string', maxLength: 36 } }
  },
  required: ['summary', 'category', 'tone', 'topics'],
  additionalProperties: false
};
const RANKING_SCHEMA = {
  type: 'object',
  properties: {
    rankings: { type: 'array', maxItems: 8, items: {
      type: 'object',
      properties: {
        id: { type: 'string', maxLength: 64 },
        hook: { type: 'integer', minimum: 0, maximum: 100 },
        context: { type: 'integer', minimum: 0, maximum: 100 },
        payoff: { type: 'integer', minimum: 0, maximum: 100 },
        pacing: { type: 'integer', minimum: 0, maximum: 100 },
        standalone: { type: 'integer', minimum: 0, maximum: 100 },
        note: { type: 'string', maxLength: 180 }
      },
      required: ['id', 'hook', 'context', 'payoff', 'pacing', 'standalone', 'note'],
      additionalProperties: false
    }}
  },
  required: ['rankings'],
  additionalProperties: false
};
const VISUAL_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string', maxLength: 260 },
    events: { type: 'array', maxItems: 8, items: {
      type: 'object',
      properties: {
        frame_index: { type: 'integer', minimum: 1 },
        title: { type: 'string', maxLength: 90 },
        reason: { type: 'string', maxLength: 240 },
        event_type: { type: 'string', enum: ['action', 'surprise', 'win', 'fail', 'build', 'discovery', 'social', 'other'] },
        score: { type: 'integer', minimum: 0, maximum: 100 }
      },
      required: ['frame_index', 'title', 'reason', 'event_type', 'score'],
      additionalProperties: false
    }},
    camera_insets: { type: 'array', maxItems: 6, items: {
      type: 'object',
      properties: {
        frame_index: { type: 'integer', minimum: 1 },
        x: { type: 'number', minimum: 0, maximum: 1 },
        y: { type: 'number', minimum: 0, maximum: 1 },
        width: { type: 'number', minimum: 0, maximum: 1 },
        height: { type: 'number', minimum: 0, maximum: 1 },
        confidence: { type: 'number', minimum: 0, maximum: 1 },
        reason: { type: 'string', maxLength: 120 }
      },
      required: ['frame_index', 'x', 'y', 'width', 'height', 'confidence', 'reason'],
      additionalProperties: false
    }},
    subject_boxes: { type: 'array', maxItems: 8, items: {
      type: 'object',
      properties: {
        frame_index: { type: 'integer', minimum: 1 }, x: { type: 'number', minimum: 0, maximum: 1 },
        y: { type: 'number', minimum: 0, maximum: 1 }, width: { type: 'number', minimum: 0, maximum: 1 },
        height: { type: 'number', minimum: 0, maximum: 1 }, confidence: { type: 'number', minimum: 0, maximum: 1 },
        reason: { type: 'string', maxLength: 100 }
      },
      required: ['frame_index', 'x', 'y', 'width', 'height', 'confidence', 'reason'], additionalProperties: false
    }}
  },
  required: ['summary', 'events', 'camera_insets', 'subject_boxes'],
  additionalProperties: false
};

function clamp(value, min, max, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}
function boxIoU(a, b) {
  const x1 = Math.max(a.x, b.x), y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.width, b.x + b.width);
  const y2 = Math.min(a.y + a.height, b.y + b.height);
  const intersection = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const union = a.width * a.height + b.width * b.height - intersection;
  return union > 0 ? intersection / union : 0;
}
function normaliseCameraObservation(row, frameIndex) {
  if (!row || typeof row !== 'object') return null;
  const x = Number(row.x), y = Number(row.y), width = Number(row.width), height = Number(row.height);
  const confidence = Number(row.confidence);
  if (![x, y, width, height, confidence].every(Number.isFinite)) return null;
  if (x < 0 || y < 0 || width < 0.06 || height < 0.06 || confidence < 0.65) return null;
  if (x + width > 1 || y + height > 1 || width > 0.72 || height > 0.72 || width * height > 0.32) return null;
  return { x, y, width, height, confidence: Math.min(1, confidence), frameIndex };
}
function aggregateCameraInset(observations, sampleCount = 0) {
  const seenFrames = new Set();
  const valid = (Array.isArray(observations) ? observations : [])
    .map(row => normaliseCameraObservation(row, row?.frameIndex))
    .filter(Boolean)
    .filter(row => {
      if (seenFrames.has(row.frameIndex)) return false;
      seenFrames.add(row.frameIndex);
      return true;
    })
    .sort((a, b) => b.confidence - a.confidence);
  if (!valid.length) return null;
  const groups = [];
  for (const observation of valid) {
    const group = groups.find(items => boxIoU(items[0], observation) >= 0.28);
    if (group) group.push(observation);
    else groups.push([observation]);
  }
  groups.sort((a, b) => b.length - a.length
    || (b.reduce((sum, item) => sum + item.confidence, 0) / b.length)
      - (a.reduce((sum, item) => sum + item.confidence, 0) / a.length));
  const best = groups[0];
  const requiredHits = sampleCount > 1 ? Math.max(2, Math.ceil(sampleCount * 0.015)) : 1;
  if (best.length < requiredHits) return null;
  const mean = key => best.reduce((sum, item) => sum + item[key], 0) / best.length;
  const x = mean('x'), y = mean('y'), width = mean('width'), height = mean('height');
  const centerX = x + width / 2, centerY = y + height / 2;
  const horizontal = centerX < 0.34 ? 'links' : centerX > 0.66 ? 'rechts' : 'mittig';
  const vertical = centerY < 0.34 ? 'oben' : centerY > 0.66 ? 'unten' : 'in der Mitte';
  return {
    x, y, width, height,
    confidence: mean('confidence'),
    detectedInFrames: best.length,
    sampleCount,
    location: vertical + ' ' + horizontal,
  };
}
function normaliseSubjectObservation(row, frameIndex) {
  if (!row || typeof row !== 'object') return null;
  const x = Number(row.x), y = Number(row.y), width = Number(row.width), height = Number(row.height);
  const confidence = Number(row.confidence);
  if (![x, y, width, height, confidence].every(Number.isFinite)) return null;
  if (x < 0 || y < 0 || width < 0.035 || height < 0.06 || confidence < 0.55) return null;
  if (x + width > 1 || y + height > 1 || width > 0.95 || height > 0.95 || width * height > 0.72) return null;
  return { x, y, width, height, confidence: Math.min(1, confidence), frameIndex };
}
function aggregateSubjectCenter(observations, start, end) {
  const rows = (Array.isArray(observations) ? observations : [])
    .filter(row => Number.isFinite(Number(row?.time)) && row.time >= start && row.time <= end)
    .map(row => normaliseSubjectObservation(row, row.frameIndex)).filter(Boolean);
  if (!rows.length) return null;
  const total = rows.reduce((sum, row) => sum + row.confidence, 0);
  if (total <= 0) return null;
  const x = rows.reduce((sum, row) => sum + (row.x + row.width / 2) * row.confidence, 0) / total;
  const y = rows.reduce((sum, row) => sum + (row.y + row.height / 2) * row.confidence, 0) / total;
  return { x: clamp(x, 0.08, 0.92, 0.5), y: clamp(y, 0.08, 0.92, 0.5), observations: rows.length };
}
function cameraCropPixels(video, inset) {
  if (!video || !inset) return null;
  const sourceWidth = Number(video.width), sourceHeight = Number(video.height);
  if (!Number.isFinite(sourceWidth) || !Number.isFinite(sourceHeight) || sourceWidth < 2 || sourceHeight < 2) return null;
  const even = value => Math.max(2, Math.floor(value / 2) * 2);
  const x = Math.max(0, Math.min(sourceWidth - 2, even(inset.x * sourceWidth)));
  const y = Math.max(0, Math.min(sourceHeight - 2, even(inset.y * sourceHeight)));
  const width = even(Math.min(sourceWidth - x, even(inset.width * sourceWidth)));
  const height = even(Math.min(sourceHeight - y, even(inset.height * sourceHeight)));
  if (width < 2 || height < 2 || width * height > sourceWidth * sourceHeight * 0.32) return null;
  return { x, y, width, height };
}
function resolveEffectFilter(requested, category) {
  const key = requested === 'auto' || !requested ? category : requested;
  const presets = {
    none: '',
    gaming: 'eq=contrast=1.08:saturation=1.16:brightness=0.004,unsharp=5:5:0.42:5:5:0.0,vignette=PI/5',
    podcast: 'eq=contrast=1.04:saturation=1.04:brightness=0.002,unsharp=3:3:0.24:3:3:0.0',
    tutorial: 'eq=contrast=1.07:saturation=1.07:brightness=0.003,unsharp=5:5:0.36:5:5:0.0',
    reaction: 'eq=contrast=1.10:saturation=1.17:brightness=0.003,unsharp=5:5:0.42:5:5:0.0,vignette=PI/6',
    vlog: 'eq=contrast=1.06:saturation=1.10:brightness=0.004,unsharp=3:3:0.30:3:3:0.0',
    cinematic: 'eq=contrast=1.12:saturation=0.92:brightness=-0.006,vignette=PI/5',
    warm: 'colorbalance=rs=0.04:gs=0.01:bs=-0.04,eq=contrast=1.06:saturation=1.12',
    mono: 'hue=s=0,eq=contrast=1.12:brightness=0.002',
    vintage: 'colorbalance=rs=0.06:gs=0.02:bs=-0.05,eq=saturation=0.82:contrast=1.05,vignette=PI/4',
    other: 'eq=contrast=1.04:saturation=1.06:brightness=0.002,unsharp=3:3:0.25:3:3:0.0',
  };
  return presets[key] ?? presets.other;
}

function buildSubtitleFilter(fileName, style = 'tiktok') {
  const value = String(fileName || '');
  if (!value || path.basename(value) !== value || !/^[\p{L}\p{N}_. -]+\.(?:srt|ass)$/iu.test(value)) {
    throw new Error('Untertitel-Dateiname ist ungültig.');
  }
  const escaped = value.replace(/\\/g, '\\\\').replace(/:/g, '\\:').replace(/'/g, "\\'");
  if (/\.ass$/i.test(value)) return "ass=filename='" + escaped + "'";
  const styles = {
    tiktok: 'FontName=Arial,FontSize=52,Bold=1,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,BorderStyle=1,Outline=4,Shadow=1,Alignment=2,MarginL=90,MarginR=190,MarginV=390',
    clean: 'FontName=Arial,FontSize=46,Bold=1,PrimaryColour=&H00FFFFFF,OutlineColour=&H00101018,BorderStyle=1,Outline=2,Shadow=1,Alignment=2,MarginL=110,MarginR=110,MarginV=300',
    boxed: 'FontName=Arial,FontSize=48,Bold=1,PrimaryColour=&H00FFFFFF,OutlineColour=&H00101018,BackColour=&H900B0D14,BorderStyle=3,Outline=10,Shadow=0,Alignment=2,MarginL=120,MarginR=120,MarginV=340',
  };
  const safeStyle = Object.prototype.hasOwnProperty.call(styles, style) ? style : 'tiktok';
  return "subtitles=filename='" + escaped + "':force_style='" + styles[safeStyle] + "'";
}

const OUTPUT_PROFILES = Object.freeze({
  vertical: { id: 'vertical', label: '9:16 · TikTok / Reels / Shorts', width: 1080, height: 1920 },
  square: { id: 'square', label: '1:1 · Instagram Quadrat', width: 1080, height: 1080 },
  landscape: { id: 'landscape', label: '16:9 · YouTube', width: 1920, height: 1080 },
});
function resolveOutputProfile(format) {
  return OUTPUT_PROFILES[String(format || '')] || null;
}
function parseFrameRate(value) {
  const parts = String(value || '').split('/').map(Number);
  const rate = parts.length === 2 ? parts[0] / parts[1] : Number(parts[0]);
  return Number.isFinite(rate) && rate >= 12 && rate <= 120 ? Math.round(rate) : 30;
}
function buildMotionFilter(width, height, preset = 'none', frameRate = 30) {
  const key = ['none', 'slow-in', 'slow-out', 'punch-in'].includes(preset) ? preset : 'none';
  if (key === 'none') return '';
  const w = Math.round(clamp(width, 2, 7680, 1080) / 2) * 2;
  const h = Math.round(clamp(height, 2, 7680, 1920) / 2) * 2;
  const fps = Math.round(clamp(frameRate, 12, 120, 30));
  const durationFrames = Math.max(1, Math.round(fps * 0.22));
  const expressions = {
    'slow-in': "min(1+on*0.00004,1.10)",
    'slow-out': "max(1.0,1.10-on*0.00004)",
    'punch-in': `if(lt(on,${durationFrames}),1+0.12*on/${durationFrames},1.12)`,
  };
  return `zoompan=z='${expressions[key]}':d=1:s=${w}x${h}:fps=${fps}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'`;
}
function buildCanvasFilter(width, height, framing = 'blur', effects = '', subtitleFilter = '', motionPreset = 'none', frameRate = 30, inputLabel = '[0:v]', reframeCenter = null) {
  const w = Math.round(clamp(width, 2, 3840, 1080) / 2) * 2;
  const h = Math.round(clamp(height, 2, 3840, 1920) / 2) * 2;
  const layout = ['blur', 'crop', 'fit'].includes(framing) ? framing : 'blur';
  const source = /^\[[A-Za-z0-9_]+\]$/.test(inputLabel) ? inputLabel : '[0:v]';
  const motionFilter = buildMotionFilter(w, h, motionPreset, frameRate);
  const finish = [motionFilter, effects, subtitleFilter].filter(Boolean).join(',');
  const suffix = (finish ? ',' + finish : '') + '[v]';
  if (layout === 'crop' || (layout === 'blur' && reframeCenter)) {
    const cx = clamp(reframeCenter?.x, 0.08, 0.92, 0.5).toFixed(5);
    const cy = clamp(reframeCenter?.y, 0.08, 0.92, 0.5).toFixed(5);
    const cropX = "x='max(0,min(iw-" + w + "," + cx + "*iw-" + w / 2 + "))'";
    const cropY = "y='max(0,min(ih-" + h + "," + cy + "*ih-" + h / 2 + "))'";
    return source + 'scale=' + w + ':' + h + ':force_original_aspect_ratio=increase:force_divisible_by=2,crop=' + w + ':' + h + ':' + cropX + ':' + cropY + ',setsar=1' + suffix;
  }
  if (layout === 'fit') {
    return source + 'scale=' + w + ':' + h + ':force_original_aspect_ratio=decrease:force_divisible_by=2,pad=' + w + ':' + h + ':(ow-iw)/2:(oh-ih)/2:color=black,setsar=1' + suffix;
  }
  return source + 'split=2[canvas_bg][canvas_fg];' +
    '[canvas_bg]scale=' + w + ':' + h + ':force_original_aspect_ratio=increase:force_divisible_by=2,crop=' + w + ':' + h + ',boxblur=luma_radius=22:luma_power=12:chroma_radius=22:chroma_power=12[bg];' +
    '[canvas_fg]scale=' + w + ':' + h + ':force_original_aspect_ratio=decrease:force_divisible_by=2[fg];' +
    '[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1' + (finish ? ',' + finish : '') + '[v]';
}
function buildStreamerLayoutFilter(video, inset, effects = '', subtitleFilter = '', motionPreset = 'none', frameRate = 30, inputLabels = '[0:v]') {
  const rect = cameraCropPixels(video, inset);
  if (!rect) return null;
  const { x, y, width, height } = rect;
  const source = Array.isArray(inputLabels) ? inputLabels[0] : inputLabels;
  const motionFilter = buildMotionFilter(1080, 1920, motionPreset, frameRate);
  const filters = [
    source + 'split=3[clip_bg][clip_main][clip_cam]',
    '[clip_bg]scale=1080:1920:force_original_aspect_ratio=increase:force_divisible_by=2,crop=1080:1920,boxblur=luma_radius=20:luma_power=10:chroma_radius=20:chroma_power=10[bg]',
    '[clip_main]delogo=x=' + x + ':y=' + y + ':w=' + width + ':h=' + height + ':show=0,scale=1080:1200:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=1080:1200:(ow-iw)/2:(oh-ih)/2:color=black[main]',
    '[clip_cam]crop=w=' + width + ':h=' + height + ':x=' + x + ':y=' + y + ',scale=920:560:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=920:560:(ow-iw)/2:(oh-ih)/2:color=black[cam]',
    '[bg][main]overlay=0:100[base]',
    '[base][cam]overlay=80:1320,drawbox=x=78:y=1318:w=924:h=564:color=white@0.92:t=4' + (motionFilter ? ',' + motionFilter : '') + (effects ? ',' + effects : '') + (subtitleFilter ? ',' + subtitleFilter : '') + '[v]',
  ];
  return filters.join(';');
}
function buildVerticalFilter(effects = '', subtitleFilter = '', framing = 'blur') {
  return buildCanvasFilter(1080, 1920, framing, effects, subtitleFilter);
}
function timestamp(seconds) {
  const ms = Math.max(0, Math.round(Number(seconds || 0) * 1000));
  const pad = (n, size) => String(n).padStart(size, '0');
  return pad(Math.floor(ms / 3600000), 2) + ':' +
    pad(Math.floor((ms % 3600000) / 60000), 2) + ':' +
    pad(Math.floor((ms % 60000) / 1000), 2) + ',' + pad(ms % 1000, 3);
}
function parseWhisperProgress(line) {
  const value = String(line || '');
  const match = /progress\s*=\s*(\d{1,3})\s*%/i.exec(value)
    || /(?:^|\s)(\d{1,3})\s*%(?:\s|$)/.exec(value);
  return match ? Math.max(0, Math.min(100, Number(match[1]))) : null;
}
function subtitleCuesForRange(segments, start, end, maxCues = 600) {
  const lower = Number(start), upper = Number(end);
  if (!Array.isArray(segments) || !Number.isFinite(lower) || !Number.isFinite(upper) || upper <= lower) return [];
  const limit = Math.max(1, Math.min(1200, Math.floor(Number(maxCues) || 600)));
  return segments
    .filter(segment => Number.isFinite(Number(segment?.start)) && Number.isFinite(Number(segment?.end))
      && Number(segment.end) > lower && Number(segment.start) < upper)
    .slice(0, limit)
    .map(segment => ({
      start: Math.max(lower, Number(segment.start)),
      end: Math.min(upper, Number(segment.end)),
      text: String(segment.text || '').replace(/[\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 500),
    }))
    .filter(segment => segment.text && segment.end > segment.start);
}

function parseSrt(text) {
  if (typeof text !== 'string') throw new TypeError('SRT muss Text sein.');
  const blocks = text.replace(/^\uFEFF/, '').replace(/\r/g, '').split(/\n{2,}/);
  const items = [];
  for (const block of blocks) {
    const lines = block.split('\n').map(x => x.trim()).filter(Boolean);
    const i = lines.findIndex(x => /\d{2}:\d{2}:\d{2}[,.]\d{3}\s+-->\s+\d{2}:\d{2}:\d{2}[,.]\d{3}/.test(x));
    if (i < 0) continue;
    const m = lines[i].match(/(\d{2}):(\d{2}):(\d{2})[,.](\d{3})\s+-->\s+(\d{2}):(\d{2}):(\d{2})[,.](\d{3})/);
    if (!m) continue;
    const sec = (h, mm, s, ms) => Number(h) * 3600 + Number(mm) * 60 + Number(s) + Number(ms) / 1000;
    const start = sec(...m.slice(1, 5)), end = sec(...m.slice(5, 9));
    const value = lines.slice(i + 1).join(' ').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
    if (value && Number.isFinite(start) && end > start) items.push({ start, end, text: value.slice(0, 1000) });
  }
  return items.sort((a, b) => a.start - b.start);
}
function sampleTranscriptForContext(segments, maxItems = 70) {
  const source = Array.isArray(segments) ? segments : [];
  const limit = Math.floor(clamp(maxItems, 8, 120, 70));
  if (source.length <= limit) return source;
  const selected = new Set([0, source.length - 1]);
  const coverageCount = Math.max(4, Math.floor(limit * 0.65));
  for (let slot = 0; slot < coverageCount; slot += 1) {
    selected.add(Math.round(slot * (source.length - 1) / Math.max(1, coverageCount - 1)));
  }
  const scoreSegment = (segment, index) => {
    const text = String(segment?.text || '').trim();
    const words = text.split(/\s+/).filter(Boolean).length;
    const punctuation = /[.!?…]/.test(text) ? 18 : 0;
    const transition = /\b(?:aber|deshalb|plötzlich|trotzdem|endlich|weil|obwohl|allerdings|actually|however|suddenly|because|finally)\b/i.test(text) ? 12 : 0;
    const digits = /\d/.test(text) ? 3 : 0;
    const length = Math.min(24, text.length / 7);
    const noisePenalty = words <= 2 ? 8 : 0;
    return punctuation + transition + digits + length + Math.min(10, words) - noisePenalty + (index === 0 || index === source.length - 1 ? 20 : 0);
  };
  const ranked = source.map((segment, index) => ({ index, score: scoreSegment(segment, index) }))
    .filter(item => !selected.has(item.index))
    .sort((a, b) => b.score - a.score || a.index - b.index);
  for (const item of ranked) {
    if (selected.size >= limit) break;
    selected.add(item.index);
  }
  return [...selected].sort((a, b) => a - b).map(index => source[index]);
}

function chunksOf(segments) {
  const chunks = [];
  let list = [], chars = 0;
  const flush = () => {
    if (list.length) chunks.push({ start: list[0].start, end: list[list.length - 1].end, segments: list });
    list = []; chars = 0;
  };
  for (const segment of segments) {
    if (list.length && (list.length >= 70 || segment.end - list[0].start > 300 || chars + segment.text.length > 6500)) flush();
    list.push(segment); chars += segment.text.length;
  }
  flush();
  return chunks;
}
function normaliseRows(rows, chunk, duration, minSeconds, maxSeconds) {
  if (!Array.isArray(rows)) return [];
  const output = [];
  for (const row of rows) {
    let start = Number(row && row.start_seconds), end = Number(row && row.end_seconds);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start ||
        end < chunk.start - 5 || start > chunk.end + 5 || start < 0 || start >= duration) continue;
    start = Math.max(0, start); end = Math.min(duration, end);
    const wanted = clamp(end - start, minSeconds, maxSeconds, minSeconds);
    if (end - start < minSeconds) {
      const centre = (start + end) / 2;
      start = Math.max(0, centre - wanted / 2); end = Math.min(duration, start + wanted);
      start = Math.max(0, end - wanted);
    } else if (end - start > maxSeconds) {
      const centre = (start + end) / 2;
      start = Math.max(0, centre - maxSeconds / 2); end = Math.min(duration, start + maxSeconds);
      start = Math.max(0, end - maxSeconds);
    }
    if (end <= start || end - start < Math.min(minSeconds, duration)) continue;
    const tags = Array.isArray(row.hashtags) ? row.hashtags.map(x =>
      String(x).trim().replace(/^#+/, '').replace(/[^\p{L}\p{N}_]/gu, '').slice(0, 28)
    ).filter(Boolean).slice(0, 8) : [];
    output.push({
      id: crypto.randomUUID(), start: Math.round(start * 1000) / 1000, end: Math.round(end * 1000) / 1000,
      title: String(row.title || 'Highlight').replace(/[\u0000-\u001F]/g, ' ').slice(0, 90),
      reason: String(row.reason || '').replace(/[\u0000-\u001F]/g, ' ').slice(0, 240),
      score: Math.round(clamp(row.score, 0, 100, 50)),
      caption: String(row.caption || row.title || '').replace(/[\u0000-\u001F]/g, ' ').slice(0, 180),
      hashtags: [...new Set(tags)],
      source: 'transcript',
    });
  }
  return output;
}
function removeOverlaps(rows) {
  const kept = [];
  const sorted = (Array.isArray(rows) ? rows : [])
    .filter(row => row && Number.isFinite(Number(row.start)) && Number.isFinite(Number(row.end))
      && Number(row.end) > Number(row.start))
    .slice()
    .sort((a, b) => Number(b.score) - Number(a.score));
  for (const row of sorted) {
    const duplicate = kept.some(old => {
      const overlap = Math.max(0, Math.min(old.end, row.end) - Math.max(old.start, row.start));
      return overlap / Math.min(old.end - old.start, row.end - row.start) > 0.55;
    });
    if (!duplicate) kept.push(row);
  }
  return kept;
}
function recommendVisualFrameBudget(profile) {
  switch (String(profile || '').toLowerCase()) {
    case 'small': return 180;
    case 'balanced': return 240;
    case 'medium': return 360;
    case 'large': return 540;
    case 'ultra': return 720;
    default: return 360;
  }
}

function visualSampleInterval(duration, requestedInterval = 5, maxFrames = 360) {
  const safeDuration = clamp(duration, 0.1, 60 * 60 * 24, 1);
  const preferred = clamp(requestedInterval, 1, 20, 5);
  const cap = Math.floor(clamp(maxFrames, 24, 960, 720));
  return Math.max(preferred, safeDuration / cap);
}
function createVisualCandidates(events, frames, duration, minSeconds, maxSeconds, profile = 'universal') {
  if (!Array.isArray(events) || !Array.isArray(frames)) return [];
  const clipLength = clamp(Math.min(30, maxSeconds), minSeconds, maxSeconds, 30);
  const output = [];
  for (const event of events) {
    const frameIndex = Number(event && event.frame_index);
    const frame = frames.find(item => item.index === frameIndex);
    if (!frame || !Number.isFinite(frame.time) || frame.time < 0 || frame.time >= duration) continue;
    const score = Math.round(clamp(event.score, 0, 100, 50));
    const start = Math.max(0, Math.min(Math.max(0, duration - clipLength), frame.time - clipLength * 0.45));
    const end = Math.min(duration, start + clipLength);
    if (end <= start) continue;
    const title = String(event.title || 'Visuelles Highlight').replace(/[\\u0000-\\u001F]/g, ' ').trim().slice(0, 90);
    const reason = String(event.reason || 'Visuell auffälliger Moment.').replace(/[\\u0000-\\u001F]/g, ' ').trim().slice(0, 240);
    const tags = profile === 'gaming' ? ['Gaming', 'Minecraft'] : [];
    output.push({
      id: crypto.randomUUID(),
      start: Math.round(start * 1000) / 1000,
      end: Math.round(end * 1000) / 1000,
      coverTime: Math.round(frame.time * 1000) / 1000,
      title: title || 'Visuelles Highlight',
      reason: 'Visuell erkannt: ' + reason,
      score,
      caption: title || 'Visuelles Highlight',
      hashtags: tags,
      source: 'visual',
      eventType: ['action', 'surprise', 'win', 'fail', 'build', 'discovery', 'social', 'other'].includes(event.event_type) ? event.event_type : 'other',
    });
  }
  return output;
}
function snapClipToSpeech(candidate, segments, minSeconds, maxSeconds, duration) {
  if (!candidate || !Array.isArray(segments) || !segments.length) return candidate;
  const originalStart = Number(candidate.start), originalEnd = Number(candidate.end);
  if (!Number.isFinite(originalStart) || !Number.isFinite(originalEnd) || originalEnd <= originalStart) return candidate;

  const startOptions = segments
    .filter(segment => Number.isFinite(segment.start))
    .map(segment => ({ time: Number(segment.start), delta: Number(segment.start) - originalStart }))
    .filter(item => item.delta >= -2.6 && item.delta <= 0.55)
    .sort((a, b) => Math.abs(a.delta) - Math.abs(b.delta));
  const endOptions = segments
    .filter(segment => Number.isFinite(segment.end))
    .map(segment => ({
      time: Number(segment.end),
      delta: Number(segment.end) - originalEnd,
      sentenceEnd: /[.!?…][)"'»”’\\]]*$/.test(String(segment.text || '').trim()),
    }))
    .filter(item => item.delta >= -0.55 && item.delta <= 3.4);
  const sentenceEnds = endOptions.filter(item => item.sentenceEnd)
    .sort((a, b) => Math.abs(a.delta) - Math.abs(b.delta));
  const nearestEnds = endOptions.sort((a, b) => Math.abs(a.delta) - Math.abs(b.delta));
  const preferredEnd = sentenceEnds[0] || nearestEnds[0] || null;
  const preferredStart = startOptions[0] || null;
  const startChoices = [preferredStart?.time ?? originalStart, originalStart];
  const endChoices = [preferredEnd?.time ?? originalEnd, originalEnd];

  const combinations = [
    [startChoices[0], endChoices[0]],
    [startChoices[0], endChoices[1]],
    [startChoices[1], endChoices[0]],
  ];
  let chosen = null;
  for (const [start, end] of combinations) {
    const length = end - start;
    if (start < 0 || end > duration || length < minSeconds || length > maxSeconds) continue;
    const adjustment = Math.abs(start - originalStart) + Math.abs(end - originalEnd);
    if (!chosen || adjustment < chosen.adjustment) chosen = { start, end, adjustment };
    if (start === startChoices[0] && end === endChoices[0] && adjustment > 0) {
      chosen = { start, end, adjustment };
      break;
    }
  }
  if (!chosen || chosen.adjustment === 0 || chosen.adjustment > 4.5) return candidate;
  return {
    ...candidate,
    start: Math.round(chosen.start * 1000) / 1000,
    end: Math.round(chosen.end * 1000) / 1000,
    speechAligned: true,
  };
}

function median(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return -90;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
function scoreAudioDynamics(buckets) {
  const rows = Array.isArray(buckets) ? buckets.filter(row =>
    Number.isFinite(row?.second) && Number.isFinite(row?.rmsDb) && Number.isFinite(row?.peakDb)
  ).sort((a, b) => a.second - b.second) : [];
  return rows.map((row, index) => {
    const neighbours = rows.filter((other, otherIndex) => otherIndex !== index && Math.abs(other.second - row.second) <= 15).map(other => other.rmsDb);
    const baselineDb = median(neighbours.length ? neighbours : [row.rmsDb]);
    const energyRiseDb = Math.max(0, row.rmsDb - baselineDb);
    const peakRiseDb = Math.max(0, row.peakDb - baselineDb);
    const previous = rows.filter(other => other.second < row.second && other.second >= row.second - 3);
    const silenceBefore = previous.length > 0 && previous.every(other => other.rmsDb <= -48) && row.rmsDb >= -42;
    const energySignal = Math.max(0, Math.min(1, energyRiseDb / 18));
    const peakSignal = Math.max(0, Math.min(1, Math.max(0, peakRiseDb - 3) / 32));
    const score = Math.round(100 * (energySignal * 0.48 + peakSignal * 0.37 + (silenceBefore ? 0.15 : 0)));
    return { second: row.second, rmsDb: row.rmsDb, peakDb: row.peakDb, baselineDb: Math.round(baselineDb * 10) / 10,
      energyRiseDb: Math.round(energyRiseDb * 10) / 10, silenceBefore, score };
  });
}
function scoreAudioWindow(dynamics, start, end) {
  if (!Array.isArray(dynamics) || !Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
  const rows = dynamics.filter(row => row.second + 1 > start && row.second < end);
  if (!rows.length) return null;
  const average = rows.reduce((sum, row) => sum + row.score, 0) / rows.length;
  const peak = rows.reduce((best, row) => row.score > best.score ? row : best, rows[0]);
  const avgRmsDb = rows.reduce((sum, row) => sum + row.rmsDb, 0) / rows.length;
  return { score: Math.round(average * 0.55 + peak.score * 0.45), averageScore: Math.round(average),
    peakScore: peak.score, avgRmsDb: Math.round(avgRmsDb * 10) / 10,
    peakDb: Math.max(...rows.map(row => row.peakDb)), strongestSecond: peak.second,
    energyRiseDb: peak.energyRiseDb, silenceBefore: rows.some(row => row.silenceBefore), samples: rows.length };
}
function calculateFeedbackAdjustment(bucket) {
  const kept = Math.max(0, Math.floor(Number(bucket?.kept) || 0));
  const rejected = Math.max(0, Math.floor(Number(bucket?.rejected) || 0));
  const total = kept + rejected;
  if (total < 2) return 0;
  const smoothedKeepRate = (kept + 2) / (total + 4);
  const confidence = Math.min(1, total / 8);
  return Math.round((smoothedKeepRate - 0.5) * 16 * confidence * 10) / 10;
}
function applyAudioAndFeedback(candidate, dynamics, feedbackBucket) {
  const audio = scoreAudioWindow(dynamics, candidate.start, candidate.end);
  const baseScore = Math.round(Math.max(0, Math.min(100, Number(candidate.score) || 0)));
  const preferenceAdjustment = calculateFeedbackAdjustment(feedbackBucket);
  const audioScore = audio ? Math.round(baseScore * 0.82 + audio.score * 0.18) : baseScore;
  const score = Math.max(0, Math.min(100, Math.round(audioScore + preferenceAdjustment)));
  const output = { ...candidate, editorialScore: baseScore, score,
    scoreSignals: { editorial: baseScore, ...(audio ? { audio: audio.score } : {}), ...(preferenceAdjustment ? { feedbackAdjustment: preferenceAdjustment } : {}) } };
  if (audio) output.audioSignal = audio;
  if (preferenceAdjustment) output.feedbackAdjustment = preferenceAdjustment;
  return output;
}
function applyRankingFactors(candidate, factors) {
  const keys = ['hook', 'context', 'payoff', 'pacing', 'standalone'];
  const scoreFactors = Object.fromEntries(keys.map(key => [
    key, Math.round(clamp(factors && factors[key], 0, 100, 0)),
  ]));
  const dimensionScore =
    scoreFactors.hook * 0.25 +
    scoreFactors.context * 0.20 +
    scoreFactors.payoff * 0.25 +
    scoreFactors.pacing * 0.15 +
    scoreFactors.standalone * 0.15;
  const initialScore = Math.round(clamp(candidate && candidate.score, 0, 100, 50));
  const score = Math.round(initialScore * 0.2 + dimensionScore * 0.8);
  return {
    ...candidate,
    initialScore: candidate && Number.isFinite(candidate.initialScore) ? candidate.initialScore : initialScore,
    score,
    scoreFactors,
    scoreNote: String(factors && factors.note || '').replace(/[\u0000-\u001F]/g, ' ').trim().slice(0, 180),
  };
}
function selectDiverseCandidates(rows, limit, duration, options = {}) {
  const maxItems = Math.floor(clamp(limit, 1, 30, 5));
  const safeDuration = clamp(duration, 1, 60 * 60 * 24, 1);
  const minimumScore = clamp(options?.minimumScore, 0, 100, MIN_HIGHLIGHT_SCORE);
  const remaining = removeOverlaps(Array.isArray(rows) ? [...rows] : [])
    .filter(candidate => clamp(candidate.score, 0, 100, 0) >= minimumScore);
  const selected = [];
  const targetSpacing = safeDuration / Math.max(2, maxItems * 1.35);

  while (selected.length < maxItems && remaining.length) {
    let bestIndex = -1;
    let bestUtility = -Infinity;
    for (let index = 0; index < remaining.length; index += 1) {
      const candidate = remaining[index];
      const length = Math.max(0.1, candidate.end - candidate.start);
      const overlaps = selected.some(item => {
        const overlap = Math.max(0, Math.min(item.end, candidate.end) - Math.max(item.start, candidate.start));
        return overlap / Math.min(length, Math.max(0.1, item.end - item.start)) > 0.35;
      });
      if (overlaps) continue;
      const centre = (candidate.start + candidate.end) / 2;
      const nearest = selected.length
        ? Math.min(...selected.map(item => Math.abs(centre - (item.start + item.end) / 2)))
        : targetSpacing;
      const diversityBonus = selected.length ? Math.min(12, (nearest / targetSpacing) * 6) : 0;
      const proximityPenalty = selected.length ? Math.max(0, targetSpacing - nearest) * 0.22 : 0;
      const utility = clamp(candidate.score, 0, 100, 0) + diversityBonus - proximityPenalty;
      if (utility > bestUtility) { bestUtility = utility; bestIndex = index; }
    }
    if (bestIndex < 0) break;
    const candidate = remaining.splice(bestIndex, 1)[0];
    selected.push({ ...candidate, selectionUtility: Math.round(bestUtility * 10) / 10 });
  }

  return selected
    .sort((a, b) => clamp(b.score, 0, 100, 0) - clamp(a.score, 0, 100, 0)
      || b.selectionUtility - a.selectionUtility || a.start - b.start)
    .map((candidate, index) => ({ ...candidate, rank: index + 1 }));
}

function wrapSubtitleBlocks(value, maxLineChars = 34, maxLines = 2) {
  const words = String(value || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (!words.length) return [];
  const blocks = [];
  let lines = [], line = '';
  const pushLine = () => { if (line) lines.push(line); line = ''; };
  const pushBlock = () => {
    pushLine();
    if (lines.length) blocks.push(lines.join('\n'));
    lines = [];
  };
  for (const originalWord of words) {
    let word = originalWord;
    while (word.length > maxLineChars) {
      if (line) pushLine();
      if (lines.length >= maxLines) pushBlock();
      lines.push(word.slice(0, maxLineChars));
      word = word.slice(maxLineChars);
      if (lines.length >= maxLines) pushBlock();
    }
    const proposed = line ? line + ' ' + word : word;
    if (proposed.length > maxLineChars) {
      pushLine();
      if (lines.length >= maxLines) pushBlock();
      line = word;
    } else {
      line = proposed;
    }
  }
  pushBlock();
  return blocks;
}

function clipSrt(segments, start, end) {
  const out = [];
  let index = 1;
  for (const part of segments) {
    const a = Math.max(start, part.start), b = Math.min(end, part.end);
    if (b <= a) continue;
    const blocks = wrapSubtitleBlocks(part.text, 28, 2);
    if (!blocks.length) continue;
    const weights = blocks.map(block => Math.max(1, block.replace(/\s/g, '').length));
    const totalWeight = weights.reduce((sum, value) => sum + value, 0);
    const duration = b - a;
    const canSplit = blocks.length > 1 && duration >= blocks.length * 0.62;
    if (!canSplit) {
      out.push(String(index++), timestamp(a - start) + ' --> ' + timestamp(b - start), blocks.join('\n'), '');
      continue;
    }
    let cursor = a;
    const minCueDuration = Math.min(0.55, duration / blocks.length);
    const weightedDuration = Math.max(0, duration - minCueDuration * blocks.length);
    for (let i = 0; i < blocks.length; i += 1) {
      const cueEnd = i === blocks.length - 1 ? b : cursor + minCueDuration + weightedDuration * (weights[i] / totalWeight);
      out.push(String(index++), timestamp(cursor - start) + ' --> ' + timestamp(cueEnd - start), blocks[i], '');
      cursor = cueEnd;
    }
  }
  return out.join('\r\n');
}
function createPacingEditList(segments, start, end, options = {}) {
  const duration = Number(end) - Number(start);
  if (!Number.isFinite(duration) || duration < 3 || !Array.isArray(segments)) {
    return { ranges: [{ start: 0, end: Math.max(0, duration || 0) }], cutCount: 0, removedSeconds: 0 };
  }
  const minGap = clamp(options.minGap, 1.4, 8, 2.2);
  const keepPause = clamp(options.keepPause, 0.12, 0.8, 0.28);
  const ordered = segments.filter(row => Number.isFinite(Number(row?.start)) && Number.isFinite(Number(row?.end))
    && Number(row.end) > Number(row.start) && Number(row.end) >= start && Number(row.start) <= end)
    .slice().sort((a, b) => Number(a.start) - Number(b.start));
  const gaps = [];
  for (let i = 0; i < ordered.length - 1; i += 1) {
    const gapStart = Math.max(start, Number(ordered[i].end));
    const gapEnd = Math.min(end, Number(ordered[i + 1].start));
    if (gapEnd - gapStart < minGap) continue;
    const cutStart = gapStart + keepPause / 2;
    const cutEnd = gapEnd - keepPause / 2;
    if (cutEnd - cutStart >= 0.65) gaps.push({ start: cutStart - start, end: cutEnd - start });
  }
  if (gaps.length > 39) {
    return { ranges: [{ start: 0, end: duration }], cutCount: 0, removedSeconds: 0 };
  }
  const ranges = [];
  let cursor = 0;
  for (const gap of gaps) {
    const cutStart = Math.max(cursor, gap.start);
    const cutEnd = Math.max(cutStart, gap.end);
    if (cutStart - cursor >= 0.08) ranges.push({ start: cursor, end: cutStart });
    cursor = Math.max(cursor, cutEnd);
  }
  if (duration - cursor >= 0.08) ranges.push({ start: cursor, end: duration });
  const keptSeconds = ranges.reduce((sum, row) => sum + row.end - row.start, 0);
  if (ranges.length < 2 || keptSeconds < Math.max(3, duration * 0.55)) {
    return { ranges: [{ start: 0, end: duration }], cutCount: 0, removedSeconds: 0 };
  }
  return { ranges, cutCount: ranges.length - 1, removedSeconds: Math.round((duration - keptSeconds) * 100) / 100 };
}
function buildPacingFilterComplex(ranges) {
  const list = Array.isArray(ranges) ? ranges.filter(row => Number.isFinite(row?.start) && Number.isFinite(row?.end) && row.end > row.start) : [];
  if (list.length < 2 || list.length > 40) return '';
  const filters = [];
  list.forEach((range, index) => {
    const start = range.start.toFixed(3), end = range.end.toFixed(3);
    filters.push('[0:v]trim=start=' + start + ':end=' + end + ',setpts=PTS-STARTPTS[v' + index + ']');
    filters.push('[0:a]atrim=start=' + start + ':end=' + end + ',asetpts=PTS-STARTPTS[a' + index + ']');
  });
  const inputs = list.map((_, index) => '[v' + index + '][a' + index + ']').join('');
  filters.push(inputs + 'concat=n=' + list.length + ':v=1:a=1[vbase][abase]');
  return filters.join(';');
}
function buildPacingAudioNormalizeFilter(normalizeAudio, musicIncluded) {
  return normalizeAudio && !musicIncluded
    ? '[abase]loudnorm=I=-16:TP=-1.5:LRA=11[aout]'
    : '';
}
function mapOriginalTimeToEditedTime(time, clipStart, ranges) {
  const value = Number(time), origin = Number(clipStart);
  if (!Number.isFinite(value) || !Number.isFinite(origin) || !Array.isArray(ranges)) return null;
  let offset = 0;
  for (const range of ranges) {
    const absoluteStart = origin + range.start, absoluteEnd = origin + range.end;
    if (value >= absoluteStart && value <= absoluteEnd) return Math.max(0, offset + value - absoluteStart);
    offset += range.end - range.start;
  }
  return null;
}
function clipSrtWithCuts(segments, start, end, ranges) {
  const list = Array.isArray(ranges) && ranges.length ? ranges : [{ start: 0, end: end - start }];
  const out = [];
  let index = 1, offset = 0;
  for (const range of list) {
    const absStart = start + range.start, absEnd = start + range.end;
    for (const part of segments) {
      const a = Math.max(absStart, Number(part.start)), b = Math.min(absEnd, Number(part.end));
      if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) continue;
      const blocks = wrapSubtitleBlocks(part.text, 28, 2);
      if (!blocks.length) continue;
      const weights = blocks.map(block => Math.max(1, block.replace(/\s/g, '').length));
      const totalWeight = weights.reduce((sum, value) => sum + value, 0);
      const duration = b - a;
      const canSplit = blocks.length > 1 && duration >= blocks.length * 0.62;
      if (!canSplit) {
        out.push(String(index++), timestamp(offset + a - absStart) + ' --> ' + timestamp(offset + b - absStart), blocks.join('\n'), '');
        continue;
      }
      let cursor = a;
      const minCueDuration = Math.min(0.55, duration / blocks.length);
      const weightedDuration = Math.max(0, duration - minCueDuration * blocks.length);
      for (let i = 0; i < blocks.length; i += 1) {
        const cueEnd = i === blocks.length - 1 ? b : cursor + minCueDuration + weightedDuration * (weights[i] / totalWeight);
        out.push(String(index++), timestamp(offset + cursor - absStart) + ' --> ' + timestamp(offset + cueEnd - absStart), blocks[i], '');
        cursor = cueEnd;
      }
    }
    offset += range.end - range.start;
  }
  return out.join('\r\n');
}
function assTime(seconds) {
  const value = Math.max(0, Number(seconds) || 0);
  const hours = Math.floor(value / 3600);
  const minutes = Math.floor((value % 3600) / 60);
  const whole = Math.floor(value % 60);
  const centiseconds = Math.floor((value - Math.floor(value)) * 100);
  return hours + ':' + String(minutes).padStart(2, '0') + ':' + String(whole).padStart(2, '0') + '.' + String(centiseconds).padStart(2, '0');
}
function buildKaraokeAss(segments, start, end, ranges, style = 'tiktok') {
  const list = Array.isArray(ranges) && ranges.length ? ranges : [{ start: 0, end: end - start }];
  const lines = [
    '[Script Info]', 'ScriptType: v4.00+', 'WrapStyle: 2', 'ScaledBorderAndShadow: yes', 'PlayResX: 1080', 'PlayResY: 1920', '',
    '[V4+ Styles]', 'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    ({
      tiktok: 'Style: Default,Arial,64,&H00FFFFFF,&H0000FFFF,&H00101018,&H80000000,-1,0,0,0,100,100,0,0,1,5,1,2,110,110,390,1',
      clean: 'Style: Default,Arial,56,&H00FFFFFF,&H0000E8FF,&H00101018,&H80000000,-1,0,0,0,100,100,0,0,1,3,1,2,100,100,320,1',
      boxed: 'Style: Default,Arial,60,&H00FFFFFF,&H0000AAFF,&H00101018,&H900B0D14,-1,0,0,0,100,100,0,0,3,8,0,2,120,120,340,1',
    })[Object.prototype.hasOwnProperty.call({ tiktok: 1, clean: 1, boxed: 1 }, style) ? style : 'tiktok'], '',
    '[Events]', 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];
  let offset = 0;
  const escape = value => String(value).replace(/\\/g, '\\\\').replace(/[{}]/g, '');
  for (const range of list) {
    const absStart = start + range.start, absEnd = start + range.end;
    for (const part of segments) {
      const a = Math.max(absStart, Number(part.start)), b = Math.min(absEnd, Number(part.end));
      if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) continue;
      const blocks = wrapSubtitleBlocks(part.text, 28, 2);
      if (!blocks.length) continue;
      const weights = blocks.map(block => Math.max(1, block.replace(/\s/g, '').length));
      const totalWeight = weights.reduce((sum, value) => sum + value, 0);
      const duration = b - a;
      const canSplit = blocks.length > 1 && duration >= blocks.length * 0.62;
      let cursor = a;
      const minCueDuration = canSplit ? Math.min(0.55, duration / blocks.length) : 0;
      const weightedDuration = Math.max(0, duration - minCueDuration * blocks.length);
      for (let i = 0; i < blocks.length; i += 1) {
        const cueEnd = canSplit && i < blocks.length - 1
          ? cursor + minCueDuration + weightedDuration * (weights[i] / totalWeight) : b;
        const wordsByLine = blocks[i].split('\n').map(line => line.split(/\s+/).filter(Boolean));
        const words = wordsByLine.flat();
        const wordWeights = words.map(word => Math.max(1, word.length));
        const totalChars = wordWeights.reduce((sum, value) => sum + value, 0);
        const totalCs = Math.max(words.length, Math.round((cueEnd - cursor) * 100));
        let assigned = 0;
        let wordIndex = 0;
        const renderedLines = wordsByLine.map(row => row.map(word => {
          const cs = wordIndex === words.length - 1 ? Math.max(1, totalCs - assigned) : Math.max(1, Math.floor(totalCs * wordWeights[wordIndex] / totalChars));
          assigned += cs;
          wordIndex += 1;
          return '{\\k' + cs + '}' + escape(word);
        }).join(' ')).join('\\N');
        lines.push('Dialogue: 0,' + assTime(offset + cursor - absStart) + ',' + assTime(offset + cueEnd - absStart) + ',Default,,0,0,0,,' + renderedLines);
        cursor = cueEnd;
      }
    }
    offset += range.end - range.start;
  }
  return lines.join('\n') + '\n';
}
function buildKaraokeAssFromWords(wordSegments, start, end, ranges, style = 'tiktok') {
  const list = Array.isArray(ranges) && ranges.length ? ranges : [{ start: 0, end: end - start }];
  const styles = {
    tiktok: 'Style: Default,Arial,64,&H00FFFFFF,&H0000FFFF,&H00101018,&H80000000,-1,0,0,0,100,100,0,0,1,5,1,2,110,110,390,1',
    clean: 'Style: Default,Arial,56,&H00FFFFFF,&H0000E8FF,&H00101018,&H80000000,-1,0,0,0,100,100,0,0,1,3,1,2,100,100,320,1',
    boxed: 'Style: Default,Arial,60,&H00FFFFFF,&H0000AAFF,&H00101018,&H900B0D14,-1,0,0,0,100,100,0,0,3,8,0,2,120,120,340,1',
  };
  const safeStyle = Object.prototype.hasOwnProperty.call(styles, style) ? style : 'tiktok';
  const lines = [
    '[Script Info]', 'ScriptType: v4.00+', 'WrapStyle: 2', 'ScaledBorderAndShadow: yes', 'PlayResX: 1080', 'PlayResY: 1920', '',
    '[V4+ Styles]', 'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    styles[safeStyle], '', '[Events]', 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];
  const escape = value => String(value).replace(/\\/g, '\\\\').replace(/[{}]/g, '').replace(/\r?\n/g, ' ');
  let offset = 0;
  for (const range of list) {
    const absoluteStart = start + range.start, absoluteEnd = start + range.end;
    const tokens = (Array.isArray(wordSegments) ? wordSegments : [])
      .filter(row => Number.isFinite(Number(row?.start)) && Number.isFinite(Number(row?.end))
        && Number(row.end) > absoluteStart && Number(row.start) < absoluteEnd && String(row.text || '').trim())
      .map(row => ({
        start: Math.max(absoluteStart, Number(row.start)),
        end: Math.min(absoluteEnd, Number(row.end)),
        text: String(row.text || '').trim(),
      }))
      .sort((a, b) => a.start - b.start);
    const phrases = [];
    let phrase = [], phraseChars = 0;
    const flush = () => { if (phrase.length) phrases.push(phrase); phrase = []; phraseChars = 0; };
    for (const token of tokens) {
      const punctuationOnly = /^[,.;:!?…)\]}]+$/u.test(token.text);
      const previous = phrase[phrase.length - 1];
      if (punctuationOnly && previous) {
        previous.text += token.text;
        previous.end = Math.max(previous.end, token.end);
        continue;
      }
      const gap = previous ? token.start - previous.end : 0;
      const endsSentence = previous && /[.!?…]$/u.test(previous.text);
      if (previous && (gap > 0.55 || endsSentence || phrase.length >= 7 || phraseChars + token.text.length + 1 > 32)) flush();
      phrase.push({ ...token });
      phraseChars += token.text.length + (phrase.length > 1 ? 1 : 0);
    }
    flush();
    for (const words of phrases) {
      if (!words.length) continue;
      const phraseStart = words[0].start, phraseEnd = words[words.length - 1].end;
      if (phraseEnd <= phraseStart) continue;
      let used = 0, rendered = '';
      for (let index = 0; index < words.length; index += 1) {
        const word = words[index];
        const next = words[index + 1];
        const wordEnd = next ? Math.max(word.end, Math.min(next.start, word.start + 1.2)) : word.end;
        const centiseconds = Math.max(1, Math.round((wordEnd - word.start) * 100));
        const spacer = index ? ' ' : '';
        const tokenLine = spacer + '{\\k' + centiseconds + '}' + escape(word.text);
        if (used + tokenLine.length > 33 && used > 0) {
          rendered += '\\N';
          used = 0;
        }
        rendered += tokenLine;
        used += tokenLine.length;
      }
      lines.push('Dialogue: 0,' + assTime(offset + phraseStart - absoluteStart) + ','
        + assTime(offset + phraseEnd - absoluteStart) + ',Default,,0,0,0,,' + rendered);
    }
    offset += range.end - range.start;
  }
  return lines.join('\n') + '\n';
}
async function analyseBeatGridFromWave(file, signal) {
  const handle = await fs.open(file, 'r');
  let sampleRate = 0, channels = 0, bits = 0, format = 0, dataOffset = -1, dataSize = 0;
  try {
    const header = Buffer.alloc(65536);
    const { bytesRead } = await handle.read(header, 0, header.length, 0);
    if (bytesRead < 44 || header.toString('ascii', 0, 4) !== 'RIFF' || header.toString('ascii', 8, 12) !== 'WAVE') {
      throw new Error('Beat-Analyse benötigt eine gültige PCM-WAV-Datei.');
    }
    let offset = 12;
    while (offset + 8 <= bytesRead) {
      const id = header.toString('ascii', offset, offset + 4);
      const size = header.readUInt32LE(offset + 4), payload = offset + 8;
      if (id === 'fmt ' && size >= 16 && payload + 16 <= bytesRead) {
        format = header.readUInt16LE(payload);
        channels = header.readUInt16LE(payload + 2);
        sampleRate = header.readUInt32LE(payload + 4);
        bits = header.readUInt16LE(payload + 14);
      }
      if (id === 'data') { dataOffset = payload; dataSize = size; break; }
      offset = payload + size + (size % 2);
    }
    if (format !== 1 || channels !== 1 || sampleRate !== 16000 || bits !== 16 || dataOffset < 0) {
      throw new Error('Beat-Analyse benötigt 16-kHz-Mono-PCM-Audio.');
    }
  } finally { await handle.close(); }
  if (dataSize <= 0) return { bpm: null, confidence: 0, beats: [] };
  const frameSamples = 800;
  const frameRms = [], frameTransient = [];
  let sampleCount = 0, sumSquares = 0, sumDiff = 0, previousSample = 0;
  let previousRms = 0, previousTransient = 0, carry = Buffer.alloc(0);
  const pushFrame = () => {
    if (!sampleCount) return;
    const rms = Math.sqrt(sumSquares / sampleCount);
    const transient = Math.sqrt(sumDiff / sampleCount);
    frameRms.push(rms);
    frameTransient.push(transient);
    previousRms = rms;
    previousTransient = transient;
    sampleCount = 0; sumSquares = 0; sumDiff = 0;
  };
  const stream = fsSync.createReadStream(file, { start: dataOffset, end: dataOffset + dataSize - 1, highWaterMark: 128 * 1024 });
  await new Promise((resolve, reject) => {
    let finished = false;
    const finish = error => {
      if (finished) return;
      finished = true;
      if (signal) signal.removeEventListener('abort', abort);
      if (error) reject(error); else resolve();
    };
    const abort = () => { stream.destroy(new Error('Abgebrochen.')); finish(new Error('Abgebrochen.')); };
    if (signal) signal.addEventListener('abort', abort, { once: true });
    stream.on('data', chunk => {
      const data = carry.length ? Buffer.concat([carry, chunk]) : chunk;
      let index = 0;
      while (index + 1 < data.length) {
        const sample = data.readInt16LE(index) / 32768;
        const diff = sample - previousSample;
        previousSample = sample;
        sumSquares += sample * sample;
        sumDiff += diff * diff;
        sampleCount += 1;
        index += 2;
        if (sampleCount >= frameSamples) pushFrame();
      }
      carry = index < data.length ? Buffer.from(data.subarray(index)) : Buffer.alloc(0);
    });
    stream.once('error', error => finish(error));
    stream.once('end', () => { if (sampleCount) pushFrame(); finish(); });
  });
  const duration = frameRms.length * frameSamples / sampleRate;
  if (frameRms.length < 80) return { bpm: null, confidence: 0, beats: [] };
  const novelty = new Array(frameRms.length).fill(0);
  let noveltyPeak = 0;
  for (let index = 1; index < frameRms.length; index += 1) {
    const rise = Math.max(0, frameRms[index] - frameRms[index - 1] * 0.88);
    const transientRise = Math.max(0, frameTransient[index] - frameTransient[index - 1] * 0.82);
    novelty[index] = rise + transientRise * 0.22;
    noveltyPeak = Math.max(noveltyPeak, novelty[index]);
  }
  if (noveltyPeak < 0.002) return { bpm: null, confidence: 0, beats: [] };
  const frameSeconds = frameSamples / sampleRate;
  const minLag = Math.max(2, Math.round(60 / 180 / frameSeconds));
  const maxLag = Math.round(60 / 65 / frameSeconds);
  let bestLag = 0, bestScore = 0;
  for (let lag = minLag; lag <= maxLag; lag += 1) {
    let dot = 0, left = 0, right = 0;
    for (let index = lag; index < novelty.length; index += 1) {
      const a = novelty[index], b = novelty[index - lag];
      dot += a * b; left += a * a; right += b * b;
    }
    const score = dot / Math.sqrt(Math.max(1e-12, left * right));
    if (score > bestScore) { bestScore = score; bestLag = lag; }
  }
  const confidence = clamp(bestScore, 0, 1, 0);
  if (!bestLag || confidence < 0.14) return { bpm: null, confidence: Math.round(confidence * 100) / 100, beats: [] };
  const interval = bestLag * frameSeconds;
  const bpm = Math.round(60 / interval);
  let bestPhase = 0, phaseScore = -1;
  for (let phase = 0; phase < bestLag; phase += 1) {
    let score = 0;
    for (let index = phase; index < novelty.length; index += bestLag) score += novelty[index];
    if (score > phaseScore) { phaseScore = score; bestPhase = phase; }
  }
  const firstBeat = bestPhase * frameSeconds;
  const beats = [];
  for (let time = firstBeat; time < duration && beats.length < 8000; time += interval) {
    beats.push(Math.round(time * 1000) / 1000);
  }
  return { bpm, interval: Math.round(interval * 1000) / 1000,
    confidence: Math.round(confidence * 100) / 100, beats };
}
function parseSceneChanges(log, duration) {
  const matches = [...String(log || '').matchAll(/pts_time:([0-9]+(?:\.[0-9]+)?)/g)];
  const times = matches.map(match => Number(match[1])).filter(time => Number.isFinite(time) && time > 0.15 && time < duration).sort((a, b) => a - b);
  const unique = [];
  for (const time of times) if (!unique.length || time - unique[unique.length - 1] >= 0.35) unique.push(Math.round(time * 1000) / 1000);
  return unique.slice(0, 500);
}
function cleanName(value) {
  return String(value || 'clip').normalize('NFKC').replace(/[<>:"/\\|?*\x00-\x1F]/g, ' ')
    .replace(/[. ]+$/g, '').trim().replace(/\s+/g, '-').slice(0, 55) || 'clip';
}
function buildTikTokPostGuide(clips, context = null, mediaCredits = []) {
  if (!Array.isArray(clips)) throw new Error('Clip-Liste ist ungültig.');
  const safe = value => String(value || '').replace(/[\u0000-\u001F]/g, ' ').trim().slice(0, 500);
  const lines = [
    'TASSE AI – TIKTOK-POSTPAKET',
    '',
    'Die folgenden Clips wurden lokal vorbereitet. Tasse AI hat nichts veröffentlicht.',
    context?.summary ? 'Video-Thema: ' + safe(context.summary) : '',
    context?.category ? 'Erkanntes Profil: ' + safe(context.category) : '',
    'Bitte kontrolliere vor jedem Upload Videorechte, Ton-/Musikrechte, Datenschutz und Kampagnenregeln.',
    'Öffne TikTok und wähle die jeweilige MP4-Datei manuell aus.',
    '',
  ];
  clips.forEach((clip, index) => {
    const title = safe(clip.title) || 'Clip ' + (index + 1);
    const caption = safe(clip.caption) || title;
    const hashtags = Array.isArray(clip.hashtags)
      ? [...new Set(clip.hashtags.map(tag => safe(tag).replace(/^#+/, '').replace(/[^\p{L}\p{N}_]/gu, '')).filter(Boolean))].slice(0, 8)
      : [];
    lines.push(
      'CLIP ' + String(index + 1).padStart(2, '0'),
      'Video: ' + safe(clip.fileName),
      'Titel: ' + title,
      'Beschreibung: ' + caption,
      'Hashtags: ' + hashtags.map(tag => '#' + tag).join(' '),
      'Cover-Datei: ' + safe(clip.coverFileName),
      'Cover-Frame im fertigen Clip: ' + (Number.isFinite(Number(clip.coverAtSeconds)) ? Number(clip.coverAtSeconds).toFixed(1) + ' Sekunden' : 'mittlerer Frame'),
      'Untertitel: ' + (clip.burnedInSubtitles ? 'im Video eingebrannt' : safe(clip.srtFileName) || 'keine SRT vorhanden'),
      'Streamer-Kamera: ' + (clip.cameraOverlayApplied ? 'als separates Kamerafeld eingeblendet' : 'keine separate Kamera-Einblendung'),
      'Bild-Effekte: ' + safe(clip.effectPreset || 'auto'),
      'Automatische Pausen-Kürzung: ' + (clip.jumpCutsApplied ? String(Number(clip.jumpCutCount) || 0) + ' Schnitt(e), ' + (Number(clip.removedSilenceSeconds) || 0).toFixed(1) + ' Sekunden entfernt' : 'nicht angewendet'),
      'Personenfokus: ' + (clip.smartReframeApplied ? 'Hauptperson automatisch im Hochformat zentriert' : 'kein sicherer Hauptperson-Ausschnitt verfügbar'),
      '',
    );
  });
  if (Array.isArray(mediaCredits) && mediaCredits.length) {
    lines.push('VERWENDETE OFFENE MEDIENLIZENZEN');
    mediaCredits.forEach((asset, index) => {
      lines.push(
        String(index + 1) + '. ' + safe(asset.title || 'Mediendatei'),
        '   Datei: ' + safe(asset.fileName || ''),
        '   Verwendung: ' + safe(asset.kind || 'Medium'),
        '   Urheber: ' + safe(asset.creator || 'Unbekannt'),
        '   Lizenz: ' + safe(asset.license || 'Unbekannt') + (asset.licenseVersion ? ' ' + safe(asset.licenseVersion) : ''),
        '   Quelle: ' + safe(asset.sourceUrl || ''),
        '   Lizenztext: ' + safe(asset.licenseUrl || 'Bitte Quelldatei öffnen und Lizenz prüfen.'),
        '   Namensnennung: ' + safe(asset.attribution || 'Urheber und Lizenz vor Nutzung prüfen.'),
        ''
      );
    });
    lines.push('Prüfe die Quelldatei und Lizenzbedingungen vor der Veröffentlichung. CC BY verlangt die korrekte Namensnennung.');
    lines.push('');
  }
  lines.push(
    'MANUELLER UPLOAD-CHECK',
    '1. Video und Cover prüfen (Ausschnitt, Lesbarkeit, Ton, Untertitel).',
    '2. Sicherstellen, dass du alle nötigen Rechte und Freigaben hast.',
    '3. Auf der offiziellen TikTok-Uploadseite die MP4 auswählen.',
    '4. Beschreibung/Hashtags übernehmen und Zielgruppe/Privatsphäre prüfen.',
    '5. Erst nach deiner eigenen Kontrolle auf Veröffentlichen klicken.',
    '',
    'Tasse AI lädt nicht automatisch hoch und benötigt keine TikTok-Zugangsdaten.',
  );
  return lines.join('\n') + '\n';
}
async function analysePcmWave(file, signal) {
  const handle = await fs.open(file, 'r');
  let sampleRate = 0, channels = 0, bits = 0, format = 0, dataOffset = -1, dataSize = 0;
  try {
    const header = Buffer.alloc(65536);
    const { bytesRead } = await handle.read(header, 0, header.length, 0);
    if (bytesRead < 44 || header.toString('ascii', 0, 4) !== 'RIFF' || header.toString('ascii', 8, 12) !== 'WAVE') {
      throw new Error('Audio-Dynamik konnte nicht gelesen werden: ungültiger WAV-Header.');
    }
    let offset = 12;
    while (offset + 8 <= bytesRead) {
      const id = header.toString('ascii', offset, offset + 4);
      const size = header.readUInt32LE(offset + 4);
      const payload = offset + 8;
      if (id === 'fmt ' && size >= 16 && payload + 16 <= bytesRead) {
        format = header.readUInt16LE(payload);
        channels = header.readUInt16LE(payload + 2);
        sampleRate = header.readUInt32LE(payload + 4);
        bits = header.readUInt16LE(payload + 14);
      }
      if (id === 'data') { dataOffset = payload; dataSize = size; break; }
      offset = payload + size + (size % 2);
    }
    if (format !== 1 || channels !== 1 || sampleRate !== 16000 || bits !== 16 || dataOffset < 0) {
      throw new Error('Audio-Dynamik benötigt das lokale 16-kHz-Mono-PCM-Audioformat.');
    }
  } finally { await handle.close(); }
  if (signal?.aborted) throw new Error('Abgebrochen.');
  if (dataSize <= 0) return [];
  const buckets = [];
  let sampleCount = 0, sumSquares = 0, peak = 0, carry = Buffer.alloc(0), second = 0;
  const pushBucket = () => {
    if (!sampleCount) return;
    const rms = Math.sqrt(sumSquares / sampleCount);
    const rmsDb = Math.max(-90, 20 * Math.log10(Math.max(rms, 1e-5)));
    const peakDb = Math.max(-90, 20 * Math.log10(Math.max(peak, 1e-5)));
    buckets.push({ second, rmsDb, peakDb });
    second += sampleCount / sampleRate;
    sampleCount = 0; sumSquares = 0; peak = 0;
  };
  const stream = fsSync.createReadStream(file, { start: dataOffset, end: dataOffset + dataSize - 1, highWaterMark: 128 * 1024 });
  await new Promise((resolve, reject) => {
    let finished = false;
    const finish = error => {
      if (finished) return;
      finished = true;
      if (signal) signal.removeEventListener('abort', abort);
      if (error) reject(error); else resolve();
    };
    const abort = () => { stream.destroy(new Error('Abgebrochen.')); finish(new Error('Abgebrochen.')); };
    if (signal) signal.addEventListener('abort', abort, { once: true });
    stream.on('data', chunk => {
      const data = carry.length ? Buffer.concat([carry, chunk]) : chunk;
      let offset = 0;
      while (offset + 1 < data.length) {
        const sample = data.readInt16LE(offset) / 32768;
        sumSquares += sample * sample;
        peak = Math.max(peak, Math.abs(sample));
        sampleCount += 1;
        offset += 2;
        if (sampleCount === sampleRate) pushBucket();
      }
      carry = offset < data.length ? Buffer.from(data.subarray(offset)) : Buffer.alloc(0);
    });
    stream.once('error', error => finish(error));
    stream.once('end', () => { if (sampleCount) pushBucket(); finish(); });
  });
  return scoreAudioDynamics(buckets);
}
function run(exe, args, options = {}) {
  return new Promise((resolve, reject) => {
    if (options.signal && options.signal.aborted) return reject(new Error('Abgebrochen.'));
    const child = spawn(exe, args, { cwd: options.cwd, windowsHide: true, shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '', done = false;
    const maxOutputChars = Math.max(100000, Math.min(6000000, Number(options.maxOutputChars) || 100000));
    const finish = (error, value) => {
      if (done) return;
      done = true; clearTimeout(timer);
      if (options.signal) options.signal.removeEventListener('abort', abort);
      if (error) reject(error); else resolve(value);
    };
    const abort = () => { child.kill(); finish(new Error('Abgebrochen.')); };
    const timer = setTimeout(() => { child.kill(); finish(new Error('Zeitlimit des Medienwerkzeugs erreicht.')); }, options.timeout || 1800000);
    if (options.signal) options.signal.addEventListener('abort', abort, { once: true });
    const capture = (stream, key) => {
      let pending = '';
      stream.on('data', chunk => {
        const value = chunk.toString();
        if (key === 'stdout') stdout = (stdout + value).slice(-maxOutputChars);
        else stderr = (stderr + value).slice(-maxOutputChars);
        if (typeof options.onLine === 'function') {
          pending += value;
          const lines = pending.split(/[\r\n]+/);
          pending = lines.pop() || '';
          for (const line of lines) {
            try { options.onLine(line, key); } catch { }
          }
        }
      });
      stream.on('end', () => {
        if (pending && typeof options.onLine === 'function') {
          try { options.onLine(pending, key); } catch { }
        }
      });
    };
    capture(child.stdout, 'stdout');
    capture(child.stderr, 'stderr');
    child.once('error', e => finish(new Error('Programmstart fehlgeschlagen: ' + e.message)));
    child.once('close', code => code === 0 ? finish(null, { stdout, stderr }) :
      finish(new Error('Medienwerkzeug Exit-Code ' + code + ': ' + stderr.slice(-1800))));
  });
}
function findOnPath(names) {
  for (const dir of String(process.env.PATH || '').split(path.delimiter).filter(Boolean)) {
    for (const name of names) {
      const file = path.join(dir.replace(/^"|"$/g, ''), process.platform === 'win32' && !name.endsWith('.exe') ? name + '.exe' : name);
      try { if (require('node:fs').statSync(file).isFile()) return file; } catch {}
    }
  }
  return null;
}
async function regularFile(file, label, extensions) {
  if (typeof file !== 'string' || !path.isAbsolute(file)) throw new Error(label + ': ungültiger Pfad.');
  const st = await fs.lstat(file);
  if (!st.isFile() || st.isSymbolicLink()) throw new Error(label + ': normale Datei erwartet.');
  if (extensions && !extensions.has(path.extname(file).toLowerCase())) throw new Error(label + ': Dateiendung nicht unterstützt.');
  return st;
}

function applyCandidateEdit(candidate, edit, videoDuration) {
  if (!edit || typeof edit !== 'object' || Array.isArray(edit)) return candidate;
  const start = edit.start === undefined || edit.start === '' ? candidate.start : Number(edit.start);
  const end = edit.end === undefined || edit.end === '' ? candidate.end : Number(edit.end);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || end > videoDuration || end - start < 3 || end - start > 180) {
    throw new Error('Clip-Zeit muss innerhalb des Videos liegen und zwischen 3 und 180 Sekunden lang sein.');
  }
  const cleanLine = (value, fallback, max) => String(value === undefined ? fallback : value)
    .replace(/[\r\n\t]+/g, ' ').replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, max);
  const title = cleanLine(edit.title, candidate.title, 100);
  const caption = cleanLine(edit.caption, candidate.caption, 500);
  if (!title) throw new Error('Der Clip braucht einen Titel.');
  const rawTags = edit.hashtags === undefined ? candidate.hashtags : edit.hashtags;
  const tags = (Array.isArray(rawTags) ? rawTags : String(rawTags || '').split(/[\s,]+/))
    .map(tag => String(tag).replace(/^#+/, '').replace(/[^\p{L}\p{N}_]/gu, '').slice(0, 32))
    .filter(Boolean).slice(0, 15);
  let coverTime = Number.isFinite(Number(candidate.coverTime)) ? Number(candidate.coverTime) : undefined;
  if (edit.coverTime !== undefined && edit.coverTime !== '') {
    coverTime = Number(edit.coverTime);
    if (!Number.isFinite(coverTime) || coverTime < start || coverTime > end) {
      throw new Error('Der Cover-Zeitpunkt muss innerhalb des gewählten Schnittbereichs liegen.');
    }
  } else if (coverTime !== undefined && (coverTime < start || coverTime > end)) {
    coverTime = undefined;
  }
  return { ...candidate, start, end, title, caption, hashtags: tags, ...(coverTime !== undefined ? { coverTime } : {}) };
}

class ClipStudioService {
  constructor(userData, ollama, hardwareService = null) {
    this.root = path.join(userData, 'clip-studio');
    this.hardwareService = hardwareService;
    this.settingsFile = path.join(this.root, 'tools.json');
    this.feedbackFile = path.join(this.root, 'feedback.json');
    this.ollama = ollama;
    this.jobs = new Map();
    this.active = new Map();
    this.catalogAssets = new Map();
    this.starting = false;
  }
  rememberCatalogAsset(asset) {
    if (!asset?.id) return;
    this.catalogAssets.set(asset.id, asset);
    while (this.catalogAssets.size > 160) this.catalogAssets.delete(this.catalogAssets.keys().next().value);
  }
  async searchMusic(query) {
    const safeQuery = cleanMediaText(query || 'instrumental background music', 120) || 'instrumental background music';
    const response = await fetch(buildOpenverseMusicSearchUrl(safeQuery), {
      headers: { 'User-Agent': 'TasseAI/0.5.1 (open-license music search)' },
      signal: AbortSignal.timeout(25000),
    });
    if (!response.ok) throw new Error('Die offene Musikbibliothek ist gerade nicht erreichbar (' + response.status + ').');
    const payload = await response.json();
    const results = (Array.isArray(payload.results) ? payload.results : [])
      .map(normaliseOpenverseAudio).filter(Boolean).slice(0, 16);
    for (const asset of results) this.rememberCatalogAsset(asset);
    return results.map(({ url, allowedHosts, ...asset }) => asset);
  }
  async searchBroll(query) {
    const safeQuery = cleanMediaText(query || 'nature landscape', 100) || 'nature landscape';
    const response = await fetch(buildCommonsVideoSearchUrl(safeQuery), {
      headers: { 'User-Agent': 'TasseAI/0.5.1 (Wikimedia Commons licensed B-roll search)' },
      signal: AbortSignal.timeout(25000),
    });
    if (!response.ok) throw new Error('Wikimedia Commons ist gerade nicht erreichbar (' + response.status + ').');
    const payload = await response.json();
    const pages = Array.isArray(payload?.query?.pages) ? payload.query.pages
      : Object.values(payload?.query?.pages || {});
    const results = pages.map(normaliseCommonsVideo).filter(Boolean).slice(0, 16);
    for (const asset of results) this.rememberCatalogAsset(asset);
    return results.map(({ url, allowedHosts, ...asset }) => asset);
  }
  async downloadCatalogAsset(assetId, destinationDirectory, signal) {
    const asset = this.catalogAssets.get(String(assetId || ''));
    if (!asset) throw new Error('Diese Lizenz-Mediendatei ist nicht mehr in der aktuellen Suche verfügbar. Bitte erneut suchen.');
    const directory = path.resolve(destinationDirectory);
    await fs.mkdir(directory, { recursive: true });
    const extension = asset.filetype === 'mp3' ? '.mp3'
      : asset.filetype === 'ogg' ? '.ogg'
      : asset.filetype === 'wav' ? '.wav'
      : asset.filetype === 'flac' ? '.flac'
      : asset.filetype === 'm4a' ? '.m4a'
      : asset.filetype === 'webm' ? '.webm'
      : asset.filetype === 'ogv' ? '.ogv' : '.mp4';
    const name = cleanName(asset.id) + extension;
    const destination = path.join(directory, name);
    const downloaded = await downloadApprovedMedia(asset, destination, {
      maxBytes: asset.kind === 'music' ? 80 * 1024 * 1024 : 180 * 1024 * 1024,
      signal,
    });
    return { ...downloaded, fileName: name, asset: { ...asset, url: undefined, allowedHosts: undefined } };
  }
  async settings() {
    try { return JSON.parse(await fs.readFile(this.settingsFile, 'utf8')); }
    catch (e) { if (e.code === 'ENOENT') return {}; throw e; }
  }
  async readFeedback() {
    try {
      const parsed = JSON.parse(await fs.readFile(this.feedbackFile, 'utf8'));
      return parsed && parsed.buckets && typeof parsed.buckets === 'object' ? parsed : { version: 1, buckets: {} };
    } catch { return { version: 1, buckets: {} }; }
  }
  async recordFeedback(input) {
    if (!input || typeof input !== 'object' || typeof input.accepted !== 'boolean') throw new Error('Clip-Feedback ist ungültig.');
    const profile = Object.prototype.hasOwnProperty.call(PROFILES, input.profile) ? input.profile : 'universal';
    const source = input.source === 'visual' ? 'visual' : 'transcript';
    const eventType = ['action', 'surprise', 'win', 'fail', 'build', 'discovery', 'social', 'other'].includes(input.eventType) ? input.eventType : 'other';
    const data = await this.readFeedback();
    const key = [profile, source, eventType].join(':');
    const bucket = data.buckets[key] || { kept: 0, rejected: 0 };
    if (input.accepted) bucket.kept += 1;
    else bucket.rejected += 1;
    data.buckets[key] = bucket;
    await fs.mkdir(this.root, { recursive: true });
    const temporary = this.feedbackFile + '.' + crypto.randomUUID() + '.tmp';
    await fs.writeFile(temporary, JSON.stringify(data, null, 2), { encoding: 'utf8', flag: 'wx' });
    await fs.rename(temporary, this.feedbackFile);
    return { kept: bucket.kept, rejected: bucket.rejected, total: bucket.kept + bucket.rejected };
  }
  async status() {
    const cfg = await this.settings();
    const localRoot = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    const installRoot = path.join(localRoot, 'TasseAI');
    const defaults = {
      ffmpeg: path.join(installRoot, 'tools', 'ffmpeg', 'ffmpeg.exe'),
      ffprobe: path.join(installRoot, 'tools', 'ffmpeg', 'ffprobe.exe'),
      whisperCli: path.join(installRoot, 'tools', 'whisper', 'whisper-cli.exe'),
      whisperModel: path.join(installRoot, 'models', 'whisper', 'ggml-small.bin'),
    };
    const resolve = async (key, names) => {
      for (const candidate of [cfg[key], defaults[key]]) {
        if (typeof candidate !== 'string' || !candidate) continue;
        try { if ((await fs.stat(candidate)).isFile()) return candidate; } catch {}
      }
      return findOnPath(names);
    };
    const paths = {
      ffmpeg: await resolve('ffmpeg', ['ffmpeg']),
      ffprobe: await resolve('ffprobe', ['ffprobe']),
      whisperCli: await resolve('whisperCli', ['whisper-cli', 'main']),
      whisperModel: await resolve('whisperModel', []),
    };
    const modelOk = Boolean(paths.whisperModel && await fs.stat(paths.whisperModel).then(x => x.isFile()).catch(() => false));
    return {
      ready: Boolean(paths.ffmpeg && paths.ffprobe && paths.whisperCli && modelOk),
      automaticInstall: true,
      tools: Object.fromEntries(Object.entries(paths).map(([key, value]) => [key, {
        available: key === 'whisperModel' ? modelOk : Boolean(value),
        path: value,
      }])),
    };
  }
  async transcribeVoiceAudio(input) {
    const decoded = decodeVoiceAudioInput(input);
    const tools = await this.status();
    const required = ['ffmpeg', 'whisperCli', 'whisperModel'];
    const missing = required.filter(key => !tools.tools[key]?.available);
    if (missing.length) {
      throw new Error('Lokale Spracheingabe ist noch nicht eingerichtet. Es fehlen: ' + missing.join(', ') + '. Öffne Einstellungen → Video-Werkzeuge und richte FFmpeg sowie Whisper ein.');
    }
    await fs.mkdir(this.root, { recursive: true });
    const workingDirectory = path.join(this.root, 'voice-temp', crypto.randomUUID());
    await fs.mkdir(workingDirectory, { recursive: true });
    const sourcePath = path.join(workingDirectory, 'recording' + decoded.extension);
    const wavPath = path.join(workingDirectory, 'recording.wav');
    const outputPrefix = path.join(workingDirectory, 'transcript');
    try {
      await fs.writeFile(sourcePath, decoded.buffer, { flag: 'wx', mode: 0o600 });
      await run(tools.tools.ffmpeg.path, [
        '-hide_banner', '-loglevel', 'error', '-nostdin', '-y',
        '-i', sourcePath, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wavPath,
      ], { timeout: 45000, maxOutputChars: 24000 });
      const threads = Math.max(1, Math.min(8, (os.cpus() || []).length - 1));
      await run(tools.tools.whisperCli.path, [
        '-m', tools.tools.whisperModel.path, '-f', wavPath,
        '-nt', '-l', 'auto', '-otxt', '-of', outputPrefix, '-t', String(threads),
      ], { timeout: 180000, maxOutputChars: 24000 });
      const transcriptFile = outputPrefix + '.txt';
      const transcript = normalizeVoiceTranscript(await fs.readFile(transcriptFile, 'utf8'));
      if (!transcript) throw new Error('Whisper hat keine verständliche Sprache erkannt. Bitte sprich etwas deutlicher und versuche es erneut.');
      return { text: transcript, language: 'auto', engine: 'whisper.cpp', offline: true };
    } catch (error) {
      if (/Abgebrochen/i.test(error.message || '')) throw error;
      throw new Error('Lokale Spracherkennung fehlgeschlagen: ' + String(error.message || error).slice(0, 300));
    } finally {
      await fs.rm(workingDirectory, { recursive: true, force: true }).catch(() => undefined);
    }
  }
  async setToolPath(key, file) {
    if (!['ffmpeg', 'ffprobe', 'whisperCli', 'whisperModel'].includes(key)) throw new Error('Unbekanntes Werkzeug.');
    const ext = key === 'whisperModel' ? new Set(['.bin']) : process.platform === 'win32' ? new Set(['.exe']) : null;
    await regularFile(file, key, ext);
    const cfg = await this.settings(); cfg[key] = path.resolve(file);
    await fs.mkdir(this.root, { recursive: true });
    await fs.writeFile(this.settingsFile, JSON.stringify(cfg, null, 2), 'utf8');
    return this.status();
  }
  async inspectVideo(file) {
    const videoStat = await regularFile(file, 'Video', VIDEO_EXT);
    if (videoStat.size > 40 * 1024 ** 3) throw new Error('Videos über 40 GB werden in dieser Version nicht unterstützt.');
    const tools = await this.status();
    if (!tools.tools.ffprobe.available) throw new Error('FFprobe fehlt. Bitte FFmpeg installieren oder ffprobe auswählen.');
    const data = await run(tools.tools.ffprobe.path, ['-v', 'error', '-show_entries',
      'format=duration:stream=codec_type,width,height,avg_frame_rate,r_frame_rate', '-of', 'json', path.resolve(file)], { timeout: 30000 });
    const parsed = JSON.parse(data.stdout);
    const video = (parsed.streams || []).find(x => x.codec_type === 'video');
    const audio = (parsed.streams || []).some(x => x.codec_type === 'audio');
    const duration = Number(parsed.format && parsed.format.duration);
    if (!video || !Number.isFinite(duration) || duration <= 0) throw new Error('Kein lesbarer Videostream gefunden.');
    if (!audio) throw new Error('Das Video hat keinen Audiostream; Transkription ist nicht möglich.');
    const absolutePath = path.resolve(file);
    const frameRate = parseFrameRate(video.avg_frame_rate || video.r_frame_rate);
    return { path: absolutePath, previewUrl: pathToFileURL(absolutePath).href, name: path.basename(file), duration,
      width: Number(video.width) || 0, height: Number(video.height) || 0, frameRate };
  }
  defaultOutputDirectory() {
    return path.join(os.homedir(), 'Videos', 'TasseAI-Clips');
  }
  prepareSourceLink(input) {
    const source = validateSupportedVideoUrl(input?.url, input?.rightsConfirmed === true);
    let officialPage;
    let message;
    if (source.provider === 'youtube') {
      // Yout documents this URL shape as a way to prefill a source video.
      officialPage = 'https://yout.com/' + source.url;
      message = 'Yout.com wurde mit deinem YouTube-Link geöffnet. Wähle dort MP4 und starte den Download. Speichere die Datei im Windows-Downloads-Ordner; Tasse AI startet danach automatisch Analyse, Schnitt und TikTok-Export.';
    } else if (source.provider === 'vimeo') {
      officialPage = source.url;
      message = 'Vimeo wurde geöffnet. Nutze den Download-Button nur, wenn der Eigentümer den Download freigegeben hat. Speichere die Datei im Windows-Downloads-Ordner; Tasse AI startet danach automatisch Analyse, Schnitt und TikTok-Export.';
    } else if (source.kind === 'twitch-clip') {
      officialPage = 'https://clipsey.com/';
      message = 'Clipsey wurde geöffnet. Dein Twitch-Link liegt in der Zwischenablage: füge ihn dort ein und starte den MP4-Download. Speichere die Datei im Windows-Downloads-Ordner; Tasse AI startet danach automatisch Analyse, Schnitt und TikTok-Export.';
    } else {
      officialPage = 'https://clipsey.com/twitch-vod-downloader';
      message = 'Clipsey VOD Downloader wurde geöffnet. Dein Twitch-Link liegt in der Zwischenablage: füge ihn dort ein, wähle die Qualität und starte den MP4-Download. Wähle den Windows-Downloads-Ordner; danach startet Tasse AI automatisch Analyse, Schnitt und TikTok-Export.';
    }
    return {
      provider: source.provider,
      kind: source.kind,
      videoId: source.videoId,
      sourceUrl: source.url,
      officialPage,
      message,
    };
  }
  async assertOllamaModel(model, kind = 'Text') {
    if (typeof this.ollama?.inspectModel === 'function') {
      const status = await this.ollama.inspectModel(model);
      if (!status.reachable) throw new Error(status.message || 'Ollama ist lokal nicht erreichbar. Starte Ollama und prüfe die Verbindung erneut.');
      if (!status.installed) throw new Error(status.message || 'Das ausgewählte lokale ' + kind + '-Modell „' + model + '“ ist nicht installiert. Öffne Einstellungen → Modellmanager.');
      return status;
    }
    const health = await this.ollama.health().catch(() => ({ ok: false, models: [] }));
    if (!health.ok) throw new Error('Ollama ist unter http://127.0.0.1:11434 nicht erreichbar. Starte Ollama und prüfe die Verbindung erneut.');
    if (!(health.models || []).some(item => item.name === model)) {
      throw new Error('Das ausgewählte lokale ' + kind + '-Modell „' + model + '“ ist nicht installiert. Öffne Einstellungen → Modellmanager.');
    }
    return { ok: true, reachable: true, installed: true, model };
  }
  async startAnalysis(input, emit) {
    if (this.starting || this.active.size > 0) throw new Error('Es läuft bereits eine Clip-Analyse. Warte, bis sie fertig ist oder stoppe sie zuerst.');
    this.starting = true;
    try {
    const model = String(input.model || 'qwen3:4b');
    if (!/^[a-zA-Z0-9._:-]{1,120}$/.test(model) || /cloud/i.test(model)) throw new Error('Nur lokale Ollama-Modelle sind erlaubt.');
    const visualEnabled = input.visual !== false;
    const visionModel = visualEnabled ? String(input.visionModel || 'qwen2.5vl:3b') : null;
    await this.assertOllamaModel(model, 'Text');
    if (visualEnabled) {
      if (!/^[a-zA-Z0-9._:-]{1,120}$/.test(visionModel) || /cloud/i.test(visionModel)) throw new Error('Nur lokale Vision-Modelle sind erlaubt.');
      await this.assertOllamaModel(visionModel, 'Vision');
    }
    const video = await this.inspectVideo(input.videoPath);
    const tools = await this.status();
    if (!tools.ready) throw new Error('Bitte FFmpeg, FFprobe, whisper-cli und ein GGML-Whisper-Modell konfigurieren.');
    while (this.jobs.size >= 3) {
      const oldest = [...this.jobs.values()].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))[0];
      if (!oldest) break;
      this.jobs.delete(oldest.id);
      await fs.rm(oldest.directory, { recursive: true, force: true }).catch(() => undefined);
    }
    const id = crypto.randomUUID(), controller = new AbortController();
    const job = { id, video, status: 'running', segments: [], wordSegments: [], wordAlignmentSource: 'estimated', beatGrid: null, candidates: [], subtitleSource: null, controller, createdAt: Date.now(), visionModel, model,
      contextLength: clamp(input.contextLength, 4096, 131072, 4096), maxTokens: clamp(input.maxTokens, 256, 32768, 8192),
      cameraObservations: [], subjectObservations: [], cameraInset: null, sampledFrameCount: 0, visualSummaries: [], sceneChanges: [], videoAnalysis: null,
      directory: path.join(this.root, 'jobs', id) };
    this.jobs.set(id, job); this.active.set(id, controller);
    const send = x => { try { emit(Object.assign({ jobId: id }, x)); } catch {} };
    void this.analyse(job, input, tools, send).then(warning => {
      job.status = 'complete';
      const previewCandidates = job.candidates.map(candidate => ({
        ...candidate,
        subtitleCues: subtitleCuesForRange(job.wordSegments.length ? job.wordSegments : job.segments, candidate.start, candidate.end),
      }));
      send({ type: 'complete', video, candidates: previewCandidates, candidateStats: job.candidateStats, videoAnalysis: job.videoAnalysis, cameraInset: job.cameraInset, subtitleSource: job.subtitleSource || null, warning });
    }).catch(error => {
      job.status = 'error'; send({ type: controller.signal.aborted ? 'cancelled' : 'error', message: error.message });
    }).finally(() => this.active.delete(id));
    return { jobId: id, video };
    } finally {
      this.starting = false;
    }
  }
  async analyse(job, input, tools, emit) {
    await fs.mkdir(job.directory, { recursive: true });
    if (typeof fs.statfs === 'function') {
      try {
        const disk = await fs.statfs(job.directory);
        const availableBytes = Number(disk.bavail) * Number(disk.bsize);
        const estimatedAudioBytes = job.video.duration * 32000;
        const requiredBytes = estimatedAudioBytes * 1.35 + 256 * 1024 * 1024;
        if (Number.isFinite(availableBytes) && availableBytes < requiredBytes) {
          throw new Error('Nicht genügend freier Speicher für die lokale Transkription. Benötigt werden ungefähr ' +
            Math.ceil(requiredBytes / (1024 ** 3) * 10) / 10 + ' GB einschließlich Sicherheitsreserve.');
        }
      } catch (error) {
        if (error.message && error.message.startsWith('Nicht genügend freier Speicher')) throw error;
        // If the filesystem cannot report available space, allow FFmpeg to return its own error.
      }
    }
    const audio = path.join(job.directory, 'audio.wav');
    const prefix = path.join(job.directory, 'transcript');
    let segments = [];
    emit({ type: 'progress', stage: 'audio-preparation', message: 'Audio wird für die lokale Transkription vorbereitet …' });
    try {
      await run(tools.tools.ffmpeg.path, ['-hide_banner', '-loglevel', 'error', '-y', '-i', job.video.path,
        '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', audio], { signal: job.controller.signal, timeout: 5400000 });
      try {
        emit({ type: 'progress', stage: 'audio-analysis', message: 'Audio-Lautstärke und Dynamik werden lokal ausgewertet …' });
        job.audioDynamics = await analysePcmWave(audio, job.controller.signal);
        try {
          emit({ type: 'progress', stage: 'beat-analysis', message: 'Musikalische Beats und Tempo werden lokal erkannt …' });
          job.beatGrid = await analyseBeatGridFromWave(audio, job.controller.signal);
        } catch (beatError) {
          if (job.controller.signal.aborted) throw beatError;
          job.beatGrid = { bpm: null, confidence: 0, beats: [] };
          emit({ type: 'warning', message: 'Kein zuverlässiges Beat-Raster erkannt. Musik kann trotzdem ohne Beat-Sync verwendet werden.' });
        }
      } catch (audioError) {
        if (job.controller.signal.aborted) throw audioError;
        job.audioDynamics = [];
        emit({ type: 'warning', message: 'Audio-Dynamik konnte nicht ausgewertet werden. Die redaktionelle Clip-Bewertung läuft ohne dieses Zusatzsignal weiter.' });
      }
      let importedCaptions = null;
      if (shouldImportYouTubeCaptions(input.sourceUrl)) {
        emit({ type: 'progress', stage: 'caption-import', message: 'Vorhandene YouTube-Untertitel werden geprüft …' });
        try {
          importedCaptions = await fetchYouTubeCaptions(input.sourceUrl, {
            duration: job.video.duration,
            signal: job.controller.signal,
          });
        } catch (captionError) {
          if (job.controller.signal.aborted) throw captionError;
          emit({ type: 'warning', message: 'YouTube-Untertitel konnten nicht übernommen werden. Tasse AI verwendet stattdessen die lokale Whisper-Transkription.' });
        }
      }
      if (importedCaptions?.segments?.length) {
        segments = importedCaptions.segments;
        job.subtitleSource = {
          type: 'youtube',
          language: importedCaptions.language || 'unknown',
          isAutoGenerated: importedCaptions.isAutoGenerated === true,
          trackName: importedCaptions.trackName || '',
        };
        emit({ type: 'progress', stage: 'caption-import', message: 'Vorhandene YouTube-Untertitel (' +
          job.subtitleSource.language + ') übernommen. Wortgenaue Zeiten werden jetzt lokal mit Whisper ermittelt …' });
        const wordPrefix = prefix + '-words';
        try {
          emit({ type: 'progress', stage: 'word-alignment', message: 'Whisper richtet die übernommenen Untertitel lokal auf einzelne Wörter aus …' });
          const threads = Math.max(1, Math.min(8, (os.cpus() || []).length - 1));
          await run(tools.tools.whisperCli.path, ['-m', tools.tools.whisperModel.path, '-f', audio, '-osrt', '-ml', '1', '-of', wordPrefix,
            '-t', String(threads), '-l', 'auto', '-pp'], {
            signal: job.controller.signal, timeout: 14400000,
            onLine: line => {
              const percent = parseWhisperProgress(line);
              if (percent !== null) emit({ type: 'transcription-progress', stage: 'word-alignment', percent,
                currentSeconds: job.video.duration * percent / 100, duration: job.video.duration,
                message: 'Wortausrichtung: ' + percent + '%' });
            },
          });
          const alignedWords = parseSrt(await fs.readFile(wordPrefix + '.srt', 'utf8'));
          const matchRatio = wordTokenMatchRatio(segments, alignedWords);
          if (alignedWords.length && matchRatio >= 0.62) {
            job.wordSegments = alignedWords;
            job.wordAlignmentSource = 'whisper-word';
          } else {
            emit({ type: 'warning', message: 'Whisper-Transkript und vorhandene Untertitel unterscheiden sich zu stark. Die Untertitel bleiben erhalten; die Wortzeiten werden vorsichtig angenähert.' });
          }
        } catch (alignmentError) {
          if (job.controller.signal.aborted) throw alignmentError;
          emit({ type: 'warning', message: 'Wortgenaue Ausrichtung war nicht verfügbar. Die vorhandenen Untertitel werden mit angenäherten Wortzeiten dargestellt.' });
        } finally {
          await fs.rm(wordPrefix + '.srt', { force: true }).catch(() => undefined);
        }
      } else {
        job.subtitleSource = { type: 'whisper', language: 'auto', isAutoGenerated: true, trackName: 'Lokale Whisper-Transkription' };
        emit({ type: 'progress', stage: 'transcription', percent: 0, currentSeconds: 0, duration: job.video.duration,
          message: 'Keine passenden YouTube-Untertitel gefunden. Whisper transkribiert das Video lokal …' });
        const threads = Math.max(1, Math.min(8, (os.cpus() || []).length - 1));
        const wordPrefix = prefix + '-words';
        try {
          await run(tools.tools.whisperCli.path, ['-m', tools.tools.whisperModel.path, '-f', audio, '-osrt', '-ml', '1', '-of', wordPrefix,
            '-t', String(threads), '-l', 'auto', '-pp'], {
            signal: job.controller.signal,
            timeout: 14400000,
            onLine: line => {
              const percent = parseWhisperProgress(line);
              if (percent === null) return;
              const currentSeconds = job.video.duration * percent / 100;
              const current = timestamp(currentSeconds).slice(0, 8);
              const total = timestamp(job.video.duration).slice(0, 8);
              emit({ type: 'transcription-progress', stage: 'transcription', percent, currentSeconds,
                duration: job.video.duration, message: 'Transkription mit Wort-Zeitstempeln: ' + percent + '% · ' + current + ' / ' + total });
            },
          });
          job.wordSegments = parseSrt(await fs.readFile(wordPrefix + '.srt', 'utf8'));
          if (job.wordSegments.length) {
            job.wordAlignmentSource = 'whisper-word';
            segments = groupWordSegments(job.wordSegments);
          }
        } catch (wordError) {
          if (job.controller.signal.aborted) throw wordError;
          emit({ type: 'warning', message: 'Wort-Zeitstempel werden von dieser Whisper-Version nicht unterstützt. Tasse AI nutzt die normale Transkription.' });
        } finally {
          await fs.rm(wordPrefix + '.srt', { force: true }).catch(() => undefined);
        }
        if (!segments.length) {
          await run(tools.tools.whisperCli.path, ['-m', tools.tools.whisperModel.path, '-f', audio, '-osrt', '-of', prefix,
            '-t', String(threads), '-l', 'auto', '-pp'], {
            signal: job.controller.signal, timeout: 14400000,
            onLine: line => {
              const percent = parseWhisperProgress(line);
              if (percent !== null) emit({ type: 'transcription-progress', stage: 'transcription', percent,
                currentSeconds: job.video.duration * percent / 100, duration: job.video.duration,
                message: 'Transkription: ' + percent + '%' });
            },
          });
          segments = parseSrt(await fs.readFile(prefix + '.srt', 'utf8'));
          job.wordAlignmentSource = 'estimated';
        }
      }
    } finally {
      await fs.rm(audio, { force: true }).catch(() => undefined);
    }
    if (!segments.length) throw new Error('Es konnten keine lesbaren Untertitel oder Zeitstempel erzeugt werden. Prüfe den YouTube-Untertiteltrack oder das lokale Whisper-Modell.');
    job.segments = segments;
    const profile = PROFILES[input.profile] ? input.profile : 'universal';
    emit({ type: 'progress', message: 'Tasse AI ordnet ein, worum es im Video geht …' });
    job.videoAnalysis = await this.describeVideoContext(segments, profile, job);
    job.videoAnalysis.subtitleSource = job.subtitleSource;
    job.videoAnalysis.wordAlignmentSource = job.wordAlignmentSource;
    job.videoAnalysis.wordAlignmentExact = job.wordAlignmentSource === 'whisper-word';
    job.videoAnalysis.beatGrid = job.beatGrid ? { bpm: job.beatGrid.bpm, confidence: job.beatGrid.confidence, beatCount: job.beatGrid.beats.length } : null;
    let visualCandidates = [];
    let visualWarning = null;
    if (input.visual !== false) {
      job.videoAnalysis.cameraChecked = true;
      try {
        visualCandidates = await this.detectVisualHighlights(job, input, tools, profile, emit);
        job.cameraInset = aggregateCameraInset(job.cameraObservations, job.sampledFrameCount);
        job.videoAnalysis.visualSummary = [...new Set(job.visualSummaries)].filter(Boolean).join(' ').slice(0, 700) || '';
        job.videoAnalysis.cameraChecked = true;
        job.videoAnalysis.cameraDetected = Boolean(job.cameraInset);
        if (job.cameraInset) job.videoAnalysis.cameraLocation = job.cameraInset.location;
        if (!visualCandidates.length) visualWarning = 'Die Bildanalyse hat keine ausreichend klaren visuellen Highlights gefunden.';
      } catch (error) {
        if (job.controller.signal.aborted) throw error;
        job.videoAnalysis.cameraDetected = false;
        job.videoAnalysis.cameraWarning = 'Die Kamera-Erkennung war nicht vollständig verfügbar.';
        visualWarning = 'Visuelle Analyse war nicht vollständig verfügbar: ' + error.message;
        emit({ type: 'warning', message: visualWarning });
      }
    }
    try {
      emit({ type: 'progress', stage: 'scene-detection', message: 'Szenenwechsel und visuelle Schnittpunkte werden lokal erkannt …' });
      job.sceneChanges = await this.detectSceneChanges(job, tools);
      job.videoAnalysis.sceneChangeCount = job.sceneChanges.length;
      job.videoAnalysis.sceneChanges = job.sceneChanges.slice(0, 120);
    } catch (sceneError) {
      if (job.controller.signal.aborted) throw sceneError;
      emit({ type: 'warning', message: 'Szenenwechsel konnten nicht vollständig analysiert werden; die übrige Highlight-Auswahl läuft weiter.' });
    }
    const chunks = chunksOf(segments), found = [];
    let failed = 0;
    let firstChunkError = '';
    for (let i = 0; i < chunks.length; i++) {
      if (job.controller.signal.aborted) throw new Error('Abgebrochen.');
      const c = chunks[i];
      const transcript = c.segments.map(x => '[' + timestamp(x.start) + '–' + timestamp(x.end) + '] ' + x.text).join('\n');
      emit({ type: 'progress', message: 'Kandidaten ' + (i + 1) + '/' + chunks.length + ' werden geprüft und bewertet …' });
      const system = [
        'Du bist ein erfahrener Kurzvideo-Editor und Story-Analyst. Analysiere nur das Transkript und die angegebenen absoluten Zeitstempel.',
        PROFILES[profile],
        'Wähle nur eigenständige, wirklich starke Momente mit erkennbarem Einstieg, verständlichem Kontext und einer Auflösung, Pointe oder klaren Erkenntnis.',
        'Bevorzuge einen starken Hook in den ersten 1–3 Sekunden, eine nachvollziehbare Entwicklung und einen befriedigenden Endpunkt. Beginne am ersten für das Verständnis nötigen Satz und beende erst nach Pointe, Reaktion oder Ergebnis. Schneide nicht mitten im gesprochenen Satz.',
        'Meide Begrüßungen, Füllwörter, lange Pausen, Wiederholungen, unvollständige Gedanken, reine Werbung und allgemeine Aussagen ohne konkreten Mehrwert.',
        'Wähle lieber wenige gute Clips statt die Höchstzahl künstlich zu füllen. Fülle die gewünschte Mindestlänge nicht mit Stille oder themenfremdem Gerede. Mehrere Clips dürfen nicht denselben Moment mit leicht verschobenen Zeiten wiederholen.',
        'Eignungs-Score: bewerte jeden Kandidaten von 0 bis 100 anhand von Hook, Verständlichkeit ohne Vorwissen, Pointe oder Ergebnis, Tempo und Eigenständigkeit. 90–100 außergewöhnlich stark; 80–89 sehr stark; 70–79 gut; 60–69 gerade noch geeignet; unter 60 nicht empfehlen.',
        'Gib bis zu 12 klare, eigenständige Kandidaten zurück. Start/Ende sind Sekunden ab Videobeginn. Gib keine Varianten desselben Moments zurück. score ist redaktionelle Eignung, keine Viralitätsvorhersage.',
        'Erfinde keine visuellen Ereignisse oder Aussagen. Erstelle einen passenden, konkreten Titel, eine kurze Beschreibung und nur thematisch relevante Hashtags.',
        'Antworte ausschließlich gemäß JSON-Schema.',
      ].join(' ');
      try {
        const raw = await this.ollama.completeJson(job.model, [
          { role: 'system', content: system },
          { role: 'user', content: 'Clipdauer ' + clamp(input.minDuration, 15, 90, 20) + '–' + clamp(input.maxDuration, 15, 90, 60) +
            ' Sekunden. Video: ' + job.video.name + '. Gesamtthema: ' + (job.videoAnalysis?.summary || 'nicht sicher bestimmt') +
            '. Kategorie: ' + (job.videoAnalysis?.category || profile) + '. Abschnitt ' + c.start.toFixed(1) + '–' + c.end.toFixed(1) +
            ' Sekunden. Wähle nur die stärksten eigenständigen Momente dieses Abschnitts.\nTRANSKRIPT:\n' + transcript }
        ], job.contextLength, job.controller.signal, SCHEMA, { maxTokens: job.maxTokens });
        const parsed = JSON.parse(String(raw).replace(/^\x60{3}(?:json)?\s*/i, '').replace(/\s*\x60{3}$/, ''));
        found.push(...normaliseRows(parsed.highlights, c, job.video.duration,
          clamp(input.minDuration, 15, 90, 20), clamp(input.maxDuration, 15, 90, 60)));
      } catch (e) {
        if (job.controller.signal.aborted) throw e;
        failed++;
        if (!firstChunkError) firstChunkError = e.message || 'Unbekannter KI-Fehler';
        emit({ type: 'warning', message: 'Abschnitt ' + (i + 1) + ' übersprungen: ' + (e.message || 'Unbekannter KI-Fehler') });
      }
    }
    const minSeconds = clamp(input.minDuration, 15, 90, 20);
    const maxSeconds = clamp(input.maxDuration, 15, 90, 60);
    const alignedCandidates = [...found, ...visualCandidates].map(candidate =>
      snapClipToSpeech(candidate, segments, minSeconds, maxSeconds, job.video.duration));
    const uniqueCandidates = removeOverlaps([...alignedCandidates]);
    const requestedCount = Math.floor(clamp(input.clipCount, 1, 30, 5));
    const ranking = await this.refineCandidateRanking(uniqueCandidates, segments, requestedCount, job, emit);
    const feedbackData = await this.readFeedback();
    const rankedCandidates = ranking.candidates.map(candidate => {
      const profile = Object.prototype.hasOwnProperty.call(PROFILES, input.profile) ? input.profile : 'universal';
      const source = candidate.source === 'visual' ? 'visual' : 'transcript';
      const eventType = ['action', 'surprise', 'win', 'fail', 'build', 'discovery', 'social', 'other'].includes(candidate.eventType) ? candidate.eventType : 'other';
      return applyAudioAndFeedback(candidate, job.audioDynamics, feedbackData.buckets[[profile, source, eventType].join(':')]);
    });
    const qualifiedCount = rankedCandidates.filter(candidate =>
      clamp(candidate.score, 0, 100, 0) >= MIN_HIGHLIGHT_SCORE).length;
    job.candidates = selectDiverseCandidates(rankedCandidates, requestedCount, job.video.duration);
    job.candidateStats = {
      scored: alignedCandidates.length,
      unique: uniqueCandidates.length,
      qualified: qualifiedCount,
      requested: requestedCount,
      selected: job.candidates.length,
      reranked: ranking.reranked,
      audioSecondsAnalysed: job.audioDynamics?.length || 0,
      minimumScore: MIN_HIGHLIGHT_SCORE,
    };
    if (!job.candidates.length && failed === chunks.length && chunks.length) {
      let connectionDetail = '';
      if (typeof this.ollama?.inspectModel === 'function') {
        const status = await this.ollama.inspectModel(job.model).catch(() => null);
        if (status && !status.reachable) connectionDetail = status.message;
        else if (status && !status.installed) connectionDetail = status.message;
      }
      throw new Error('Alle ' + chunks.length + ' Transkript-Abschnitte konnten von der lokalen KI nicht ausgewertet werden. ' +
        (connectionDetail ? connectionDetail + ' ' : 'Erster Fehler: ' + firstChunkError + '. ') +
        'Das ausgewählte Textmodell war: ' + job.model + '. Prüfe die Ollama-Verbindung und starte die Analyse anschließend erneut.');
    }
    if (!job.candidates.length) throw new Error('Die KI hat ' + job.candidateStats.scored + ' mögliche Momente bewertet, aber kein eigenständiger Treffer erreichte mindestens ' + MIN_HIGHLIGHT_SCORE + '/100. Probiere ein anderes Profil oder prüfe die Untertitel.');
    await fs.writeFile(path.join(job.directory, 'analysis.json'), JSON.stringify({
      video: { name: job.video.name, duration: job.video.duration }, profile, segments,
      visualModel: job.visionModel || null, videoAnalysis: job.videoAnalysis, subtitleSource: job.subtitleSource || null,
      audioSecondsAnalysed: job.audioDynamics?.length || 0,
      cameraInset: job.cameraInset, subjectObservations: job.subjectObservations, sceneChanges: job.sceneChanges,
      candidateStats: job.candidateStats, candidates: job.candidates
    }, null, 2), 'utf8');
    const warnings = [failed ? failed + ' Transkriptabschnitte konnten nicht ausgewertet werden.' : null, visualWarning, ranking.warning,
      job.candidates.length < requestedCount ? 'Nur ' + job.candidates.length + ' von ' + requestedCount + ' gewünschten Clips erreichten die Mindestqualität von ' + MIN_HIGHLIGHT_SCORE + '/100 oder waren ausreichend eigenständig.' : null].filter(Boolean);
    return warnings.join(' ') || null;
  }
  async refineCandidateRanking(candidates, segments, requestedCount, job, emit) {
    const poolLimit = Math.min(60, Math.max(12, Math.floor(requestedCount * 4)));
    // Let the second editorial pass rescue under-scored candidates before applying the final quality threshold.
    const pool = selectDiverseCandidates(candidates, poolLimit, job.video.duration, { minimumScore: 40 });
    if (!pool.length) return { candidates, reranked: 0, warning: null };

    const allowed = new Map(pool.map(candidate => [candidate.id, candidate]));
    const updates = new Map();
    const failures = [];
    const batchSize = 6;

    for (let offset = 0; offset < pool.length; offset += batchSize) {
      if (job.controller.signal.aborted) throw new Error('Abgebrochen.');
      const batch = pool.slice(offset, offset + batchSize);
      const payload = batch.map(candidate => {
        const context = segments
          .filter(segment => segment.end >= Math.max(0, candidate.start - 3)
            && segment.start <= Math.min(job.video.duration, candidate.end + 3))
          .slice(0, 32)
          .map(segment => '[' + timestamp(segment.start).slice(0, 8) + '] ' + segment.text)
          .join('\n')
          .slice(0, 1300);
        return {
          id: candidate.id,
          start: Number(candidate.start.toFixed(1)),
          end: Number(candidate.end.toFixed(1)),
          source: candidate.source || 'transcript',
          title: candidate.title,
          reason: candidate.reason,
          firstPassScore: candidate.score,
          transcriptContext: context || 'Kein klarer Sprachkontext im Transkript vorhanden.',
          sceneChanges: (job.sceneChanges || []).filter(time => time >= candidate.start && time <= candidate.end).slice(0, 8),
        };
      });
      emit({
        type: 'progress',
        stage: 'ranking',
        message: 'Beste Momente werden im Gesamtvergleich nachbewertet ' +
          Math.min(offset + batch.length, pool.length) + '/' + pool.length + ' …',
      });
      try {
        const raw = await this.ollama.completeJson(job.model, [
          { role: 'system', content: [
            'Du bist die zweite redaktionelle Prüfstufe für Kurzvideo-Highlights.',
            'Vergleiche die Kandidaten dieser Liste miteinander. Nutze nur Titel, Begründung und den mit Zeitstempeln versehenen Transkript-Ausschnitt.',
            'Bewerte jeden Kandidaten in fünf getrennten Dimensionen von 0 bis 100:',
            'hook = wie schnell der Moment Interesse weckt; context = wie verständlich er ohne das ganze Video ist;',
            'payoff = Stärke und Klarheit von Pointe, Ergebnis oder Erkenntnis; pacing = wie wenig Leerlauf und Wiederholung vorkommt;',
            'standalone = wie gut der Ausschnitt als eigenständiger Clip funktioniert.',
            'Ein hoher First-Pass-Score ist kein Grund, Dimensionen künstlich hoch zu bewerten.',
            'Bei visuellen Kandidaten darf die angegebene visuelle Begründung berücksichtigt werden. Erfinde keine nicht sichtbaren Details.',
            'Bewerte nur wirklich eigenständige Momente. Ein guter Clip braucht verständlichen Kontext und einen erkennbaren Abschluss.',
            'sceneChanges enthält lokale visuelle Schnittmarken innerhalb des Clips; nutze sie höchstens als Hinweis auf einen Szenenwechsel, nicht als Qualitätsbeweis.',
            'note ist eine kurze, konkrete Begründung auf Deutsch. Gib genau die IDs der gelieferten Kandidaten zurück.',
            'Antworte ausschließlich gemäß JSON-Schema.',
          ].join(' ') },
          { role: 'user', content: 'Vergleiche diese Kandidaten für das Video "' + job.video.name + '":\n' + JSON.stringify(payload) },
        ], job.contextLength, job.controller.signal, RANKING_SCHEMA, { keepAlive: '4m', maxTokens: Math.min(job.maxTokens, 4096) });

        const parsed = JSON.parse(String(raw).replace(/^\x60{3}(?:json)?\s*/i, '').replace(/\s*\x60{3}$/, ''));
        for (const row of Array.isArray(parsed.rankings) ? parsed.rankings : []) {
          const candidate = allowed.get(String(row.id || ''));
          if (!candidate || updates.has(candidate.id)) continue;
          const values = ['hook', 'context', 'payoff', 'pacing', 'standalone'];
          if (!values.every(key => Number.isFinite(Number(row[key])))) continue;
          updates.set(candidate.id, applyRankingFactors(candidate, row));
        }
      } catch (error) {
        if (job.controller.signal.aborted) throw error;
        failures.push(error.message || 'Unbekannter Ranking-Fehler');
        emit({ type: 'warning', message: 'Gesamtvergleich ' + (Math.floor(offset / batchSize) + 1) +
          ' konnte nicht abgeschlossen werden. Die bisherige Bewertung bleibt erhalten.' });
      }
    }

    const rankedCandidates = candidates.map(candidate => updates.get(candidate.id) || candidate);
    const warning = failures.length
      ? (updates.size
        ? 'Ein Teil der Kandidaten konnte nicht nachbewertet werden; dafür bleibt die erste Bewertung erhalten.'
        : 'Der zweite Bewertungsdurchgang war nicht verfügbar; die erste Bewertung wird verwendet.')
      : null;
    return { candidates: rankedCandidates, reranked: updates.size, warning };
  }
  async describeVideoContext(segments, profile, job) {
    const sampled = sampleTranscriptForContext(segments, 90);
    const transcript = sampled
      .map(item => '[' + timestamp(item.start) + '] ' + item.text)
      .join('\n')
      .slice(0, 12000);
    const fallbackCategories = {
      gaming: 'gaming', podcast: 'podcast', reaction: 'reaction',
      tutorial: 'tutorial', creator: 'vlog', funny: 'reaction', vlog: 'vlog', universal: 'other',
    };
    try {
      const raw = await this.ollama.completeJson(job.model, [
        { role: 'system', content: [
          'Ordne den Inhalt des Videos anhand des Transkripts ein.',
          'Fasse knapp zusammen, worum es tatsächlich geht. Nenne nur Themen, die im Transkript erkennbar sind.',
          'Wähle die passendste Kategorie. Erfinde keine Namen, Spiele oder Ereignisse.',
          'Antworte ausschließlich nach JSON-Schema.',
        ].join(' ') },
        { role: 'user', content: 'Videodatei: ' + job.video.name + '\nAusgewählte Stellen aus dem zeitlich verteilten Transkript:\n' + transcript }
      ], job.contextLength, job.controller.signal, VIDEO_CONTEXT_SCHEMA, { keepAlive: '4m', maxTokens: Math.min(job.maxTokens, 2048) });
      const parsed = JSON.parse(String(raw).replace(/^\x60{3}(?:json)?\s*/i, '').replace(/\s*\x60{3}$/, ''));
      const allowed = ['gaming', 'podcast', 'reaction', 'tutorial', 'vlog', 'other'];
      return {
        summary: String(parsed.summary || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 420),
        category: allowed.includes(parsed.category) ? parsed.category : (fallbackCategories[profile] || 'other'),
        tone: ['energetic', 'calm', 'informative', 'humorous', 'mixed'].includes(parsed.tone) ? parsed.tone : 'mixed',
        topics: Array.isArray(parsed.topics) ? parsed.topics.map(x => String(x).replace(/[\r\n]/g, ' ').trim().slice(0, 36)).filter(Boolean).slice(0, 6) : [],
        cameraChecked: false,
        cameraDetected: false,
      };
    } catch (error) {
      if (job.controller.signal.aborted) throw error;
      return {
        summary: 'Der Inhalt konnte nur anhand des Transkripts grob geprüft werden. Die Highlight-Auswahl läuft trotzdem weiter.',
        category: fallbackCategories[profile] || 'other',
        tone: 'mixed',
        topics: [],
        cameraChecked: false,
        cameraDetected: false,
        warning: 'Die automatische Inhalts-Zusammenfassung war nicht verfügbar.',
      };
    }
  }
  async getVisualFrameBudget() {
    if (typeof this.hardwareService?.inspect !== 'function') return 360;
    try {
      const hardware = await this.hardwareService.inspect();
      return recommendVisualFrameBudget(hardware?.recommendation);
    } catch {
      return 360;
    }
  }

  async detectVisualHighlights(job, input, tools, profile, emit) {
    const model = job.visionModel;
    if (!model) return [];
    const frameDirectory = path.join(job.directory, 'visual-frames');
    await fs.mkdir(frameDirectory, { recursive: true });
    const requestedInterval = clamp(input.frameInterval, 1, 20, 5);
    const maxFrames = await this.getVisualFrameBudget();
    const interval = visualSampleInterval(job.video.duration, requestedInterval, maxFrames);
    const pattern = path.join(frameDirectory, 'frame-%04d.jpg');
    emit({ type: 'progress', stage: 'vision', message: 'Visuelle Analyse: bis zu ' + maxFrames + ' Schlüsselbilder, ungefähr alle ' + interval.toFixed(1) + ' Sekunden …' });
    try {
      await run(tools.tools.ffmpeg.path, [
        '-hide_banner', '-loglevel', 'error', '-y', '-i', job.video.path,
        '-vf', 'fps=1/' + interval.toFixed(3) + ',scale=720:-2:force_divisible_by=2',
        '-frames:v', String(maxFrames), '-q:v', '5', pattern,
      ], { signal: job.controller.signal, timeout: 90 * 60 * 1000 });
      const names = (await fs.readdir(frameDirectory))
        .filter(name => /^frame-\d{4}\.jpg$/i.test(name))
        .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
      if (!names.length) throw new Error('FFmpeg konnte keine Videobilder extrahieren.');
      const frames = names.map((name, index) => ({ index: index + 1, path: path.join(frameDirectory, name), time: index * interval }));
      job.sampledFrameCount = frames.length;
      const candidates = [];
      const batchSize = 6;
      for (let offset = 0; offset < frames.length; offset += batchSize) {
        if (job.controller.signal.aborted) throw new Error('Abgebrochen.');
        const batch = frames.slice(offset, offset + batchSize);
        const images = await Promise.all(batch.map(frame => fs.readFile(frame.path, { encoding: 'base64' })));
        const frameList = batch.map((frame, index) => 'Bild ' + (index + 1) + ' entspricht Quellzeit ' + frame.time.toFixed(2) + ' Sekunden.').join('\n');
        const system = [
          'Du bist ein sorgfältiger Video- und Stream-Analyst. Du erhältst echte Einzelbilder aus einem Videostream.',
          PROFILES[profile],
          'Beschreibe kurz den sichtbaren Videoinhalt in summary. Erkenne nur sichtbare Ereignisse: klare Wendungen, Spiel-Erfolge oder -Fehler, überraschende Situationen, sichtbare Aktionen oder Entdeckungen.',
          'Erfinde keine Bewegungen zwischen Bildern, keine Spielereignisse und keine Reaktionen, die nicht sichtbar sind.',
          'Erkenne in camera_insets ausschließlich eine echte, separate Webcam-/Facecam-Einblendung mit einer Person aus dem Streamer-Setup. Nicht die Spielfigur, kein normales Video-Panel, kein Avatar und kein Vollbild-Gesicht.',
          'Für jede erkannte Facecam gib den umschließenden Bereich als normalisierte Werte x, y, width, height von 0 bis 1 bezogen auf das ganze Bild an. frame_index ist die lokale Bildnummer dieser Anfrage (1-basiert). confidence muss mindestens 0.65 sein. Nur melden, wenn die kleine separate Kamera-Kachel tatsächlich sichtbar ist; sonst camera_insets leer lassen.',
          'Erkenne zusätzlich in subject_boxes die wichtigste echte Person im Hauptbild (Creator, Interviewgast oder Vlogger), nicht Spielfiguren, Avatare, Poster oder Personen in einer separaten Facecam-Kachel. Gib den normalisierten Personenbereich und die confidence zurück. Wenn keine klare Person sichtbar ist, bleibt subject_boxes leer.',
          'Gib bis zu 8 klare, voneinander unterscheidbare Ereignisse mit hoher Highlight-Relevanz zurück. Bewerte jedes Ereignis von 0 bis 100 nach Sichtbarkeit, Überraschung oder Aktion, Verständlichkeit und erkennbarem Ergebnis. Score ist redaktionelles Potenzial, keine Viralitätsvorhersage.',
          'Antwort ausschließlich im vorgegebenen JSON-Schema.',
        ].join('\n');
        const user = 'Video: ' + job.video.name + '\nProfil: ' + profile + '\nDie Bilder folgen exakt in dieser Reihenfolge:\n' + frameList;
        emit({ type: 'progress', stage: 'vision', message: 'Visuelle Highlight-Erkennung ' + Math.min(offset + batch.length, frames.length) + '/' + frames.length + ' Bildern …' });
        try {
          const raw = await this.ollama.completeJson(model, [
            { role: 'system', content: system },
            { role: 'user', content: user, images },
          ], job.contextLength, job.controller.signal, VISUAL_SCHEMA, { keepAlive: '4m', maxTokens: Math.min(job.maxTokens, 4096) });
          const parsed = JSON.parse(String(raw).replace(/^\x60{3}(?:json)?\s*/i, '').replace(/\s*\x60{3}$/, ''));
          if (parsed.summary) job.visualSummaries.push(String(parsed.summary).replace(/[\r\n]+/g, ' ').trim().slice(0, 260));
          for (const row of Array.isArray(parsed.camera_insets) ? parsed.camera_insets : []) {
            const frame = batch[Number(row.frame_index) - 1];
            if (!frame) continue;
            const observation = normaliseCameraObservation(row, frame.index);
            if (observation) job.cameraObservations.push(observation);
          }
          for (const row of Array.isArray(parsed.subject_boxes) ? parsed.subject_boxes : []) {
            const frame = batch[Number(row.frame_index) - 1];
            if (!frame) continue;
            const observation = normaliseSubjectObservation(row, frame.index);
            if (observation) job.subjectObservations.push({ ...observation, time: frame.time });
          }
          const localFrames = batch.map((frame, index) => ({ index: index + 1, time: frame.time }));
          candidates.push(...createVisualCandidates(parsed.events, localFrames, job.video.duration,
            clamp(input.minDuration, 15, 90, 20), clamp(input.maxDuration, 15, 90, 60), profile));
        } catch (error) {
          if (job.controller.signal.aborted) throw error;
          emit({ type: 'warning', message: 'Bildgruppe ' + (Math.floor(offset / batchSize) + 1) + ' konnte nicht ausgewertet werden: ' + error.message });
        }
      }
      return removeOverlaps(candidates).slice(0, 30);
    } finally {
      await this.ollama.unloadModel(model);
      await fs.rm(frameDirectory, { recursive: true, force: true }).catch(() => undefined);
    }
  }
  async detectSceneChanges(job, tools) {
    const result = await run(tools.tools.ffmpeg.path, [
      '-hide_banner', '-loglevel', 'info', '-i', job.video.path,
      '-vf', "fps=2,scale=320:-2,select='gt(scene,0.28)',showinfo",
      '-an', '-f', 'null', '-',
    ], { signal: job.controller.signal, timeout: 90 * 60 * 1000, maxOutputChars: 6000000 });
    return parseSceneChanges(result.stderr, job.video.duration);
  }
  async cancel(jobId) {
    const controller = this.active.get(jobId);
    if (!controller) throw new Error('Keine laufende Clip-Analyse gefunden.');
    controller.abort(); return { cancelled: true };
  }
  async exportClips(input, emit) {
    const job = this.jobs.get(input.jobId);
    if (!job || job.status !== 'complete') throw new Error('Analyse ist nicht mehr verfügbar. Bitte erneut analysieren.');
    const edits = input.edits && typeof input.edits === 'object' && !Array.isArray(input.edits) ? input.edits : {};
    const selected = (Array.isArray(input.clipIds) ? input.clipIds : [])
      .map(id => job.candidates.find(x => x.id === id))
      .filter(Boolean)
      .slice(0, 30)
      .map(candidate => applyCandidateEdit(candidate, edits[candidate.id], job.video.duration));
    if (!selected.length) throw new Error('Bitte mindestens einen Clip auswählen.');
    const requestedOutput = input.outputDirectory || this.defaultOutputDirectory();
    await fs.mkdir(requestedOutput, { recursive: true });
    const output = await fs.realpath(requestedOutput);
    const st = await fs.lstat(output);
    if (!st.isDirectory() || st.isSymbolicLink()) throw new Error('Exportordner ungültig.');
    const tools = await this.status();
    const allowedEffects = ['auto', 'none', 'gaming', 'podcast', 'tutorial', 'reaction', 'vlog', 'cinematic', 'warm', 'mono', 'vintage'];
    const effectPreset = allowedEffects.includes(input.effectPreset) ? input.effectPreset : 'auto';
    const effectFilter = resolveEffectFilter(effectPreset, job.videoAnalysis?.category || 'other');
    const format = input.format === 'original' ? 'original' : (resolveOutputProfile(input.format)?.id || 'vertical');
    const outputProfile = resolveOutputProfile(format);
    const framing = ['blur', 'crop', 'fit'].includes(input.framing) ? input.framing : 'blur';
    const zoomPreset = ['none', 'slow-in', 'slow-out', 'punch-in'].includes(input.zoomPreset) ? input.zoomPreset : 'none';
    const subtitleStyle = ['tiktok', 'clean', 'boxed'].includes(input.subtitleStyle) ? input.subtitleStyle : 'tiktok';
    const renderQuality = ['draft', 'balanced', 'high'].includes(input.renderQuality) ? input.renderQuality : 'balanced';
    const qualityPresets = {
      draft: { preset: 'veryfast', crf: 25 },
      balanced: { preset: 'veryfast', crf: 20 },
      high: { preset: 'slow', crf: 17 },
    };
    const quality = qualityPresets[renderQuality];
    const frameRate = ['30', '60'].includes(String(input.frameRate)) ? String(input.frameRate) : 'source';
    const effectiveFrameRate = frameRate === 'source' ? (job.video.frameRate || 30) : Number(frameRate);
    const normalizeAudio = input.normalizeAudio !== false;
    const cameraInset = format === 'vertical' && framing === 'blur' && input.includeStreamerCam !== false ? job.cameraInset : null;
    const folder = path.join(output, 'TasseAI-Clips-' + new Date().toISOString().replace(/[:.]/g, '-'));
    await fs.mkdir(folder);
    const mediaCredits = [];
    const downloadedAssets = new Map();
    const musicId = typeof input.musicId === 'string' ? input.musicId.slice(0, 120) : '';
    const musicVolume = clamp(input.musicVolume, 4, 30, 16) / 100;
    let musicDownload = null;
    let musicAsset = null;
    let musicWarning = null;
    if (musicId) {
      try {
        musicDownload = await this.downloadCatalogAsset(musicId, folder);
        downloadedAssets.set(musicId, musicDownload);
        musicAsset = musicDownload.asset;
        mediaCredits.push({ kind: 'Musik', fileName: musicDownload.fileName, ...musicAsset });
      } catch (error) {
        musicWarning = 'Die ausgewählte Musik konnte nicht geladen werden: ' + (error.message || 'Unbekannter Fehler');
        emit({ type: 'warning', message: musicWarning });
      }
    }
    const brollSelections = input.brollByClip && typeof input.brollByClip === 'object' && !Array.isArray(input.brollByClip)
      ? input.brollByClip : {};
    const beatSyncRequested = input.beatSync !== false;
    let musicBeatGrid = null;
    if (musicDownload) {
      const beatFile = path.join(folder, 'music-beat-analysis.wav');
      try {
        await run(tools.tools.ffmpeg.path, [
          '-hide_banner', '-loglevel', 'error', '-y', '-i', musicDownload.path,
          '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', beatFile,
        ], { timeout: 300000 });
        musicBeatGrid = await analyseBeatGridFromWave(beatFile);
      } catch (beatError) {
        musicBeatGrid = null;
        emit({ type: 'warning', message: 'Das Tempo der ausgewählten Musik konnte nicht sicher erkannt werden; B-Roll wird nicht an Musik-Beats ausgerichtet.' });
      } finally {
        await fs.rm(beatFile, { force: true }).catch(() => undefined);
      }
    }
    const result = [];
    for (let i = 0; i < selected.length; i++) {
      const item = selected[i], name = String(i + 1).padStart(2, '0') + '-' + cleanName(item.title);
      const videoPath = path.join(folder, name + '.mp4');
      const coverPath = path.join(folder, name + '-cover.jpg');
      const srtPath = path.join(folder, String(i + 1).padStart(2, '0') + '-captions.srt');
      const brollId = typeof brollSelections[item.id] === 'string' ? brollSelections[item.id].slice(0, 120) : '';
      let brollDownload = null;
      let brollWarning = null;
      if (brollId) {
        try {
          brollDownload = downloadedAssets.get(brollId) || await this.downloadCatalogAsset(brollId, folder);
          downloadedAssets.set(brollId, brollDownload);
          if (!mediaCredits.some(asset => asset.id === brollDownload.asset.id)) {
            mediaCredits.push({ kind: 'B-Roll · ' + item.title, fileName: brollDownload.fileName, ...brollDownload.asset });
          }
        } catch (error) {
          brollWarning = 'B-Roll für „' + item.title + '“ konnte nicht geladen werden: ' + (error.message || 'Unbekannter Fehler');
          emit({ type: 'warning', message: brollWarning });
        }
      }
      const burnSubtitles = input.burnSubtitles !== false;
      const pacing = input.jumpCuts === false
        ? { ranges: [{ start: 0, end: item.end - item.start }], cutCount: 0, removedSeconds: 0 }
        : createPacingEditList(job.segments, item.start, item.end);
      const pacingFilter = pacing.cutCount ? buildPacingFilterComplex(pacing.ranges) : '';
      const pacingAudioNormalizeFilter = pacingFilter
        ? buildPacingAudioNormalizeFilter(normalizeAudio, Boolean(musicDownload)) : '';
      const subtitles = pacing.cutCount
        ? clipSrtWithCuts(job.segments, item.start, item.end, pacing.ranges)
        : clipSrt(job.segments, item.start, item.end);
      if (subtitles) await fs.writeFile(srtPath, subtitles, 'utf8');
      const assPath = path.join(folder, String(i + 1).padStart(2, '0') + '-captions.ass');
      const assCaptions = burnSubtitles
        ? (job.wordAlignmentSource === 'whisper-word' && job.wordSegments.length
          ? buildKaraokeAssFromWords(job.wordSegments, item.start, item.end, pacing.ranges, subtitleStyle)
          : buildKaraokeAss(job.segments, item.start, item.end, pacing.ranges, subtitleStyle)) : '';
      if (assCaptions) await fs.writeFile(assPath, assCaptions, 'utf8');
      const requestedSubtitleFilter = burnSubtitles && assCaptions ? buildSubtitleFilter(path.basename(assPath), subtitleStyle) : '';
      emit({ type: 'export-progress', message: 'Clip ' + (i + 1) + '/' + selected.length + ' wird in einem Durchgang geschnitten und gestaltet …' });

      const expectedDuration = item.end - item.start - pacing.removedSeconds;
      const brollDuration = brollDownload ? clamp(expectedDuration * 0.18, 1.6, 3.2, 2.8) : 0;
      const brollTarget = Math.max(0, Math.min(Math.max(0, expectedDuration - brollDuration), expectedDuration * 0.44));
      const beatSource = musicDownload ? (musicBeatGrid?.beats || [])
        : (job.beatGrid?.beats || []).map(time => mapOriginalTimeToEditedTime(time, item.start, pacing.ranges));
      const localBeats = beatSource.filter(time => Number.isFinite(time) && time >= 0 && time <= expectedDuration);
      const brollAtSeconds = brollDownload
        ? snapToBeatGrid(brollTarget, { beats: localBeats }, beatSyncRequested && localBeats.length ? 0.18 : 0)
        : null;
      const brollBeatSynced = Boolean(brollDownload && beatSyncRequested && localBeats.length
        && Math.abs(brollAtSeconds - brollTarget) <= 0.18 && Math.abs(brollAtSeconds - brollTarget) > 0.005);
      const brollInputIndex = musicDownload ? 2 : 1;
      // The original video is always input 0; optional music and licensed B-roll are added as separate inputs.
      const baseArgs = ['-hide_banner', '-loglevel', 'error', '-y', '-ss', item.start.toFixed(3), '-i', job.video.path];
      if (musicDownload) baseArgs.push('-stream_loop', '-1', '-i', musicDownload.path);
      if (brollDownload) baseArgs.push('-stream_loop', '-1', '-i', brollDownload.path);
      baseArgs.push('-t', expectedDuration.toFixed(3));
      const encoderArgs = ['-c:v', 'libx264', '-preset', quality.preset, '-crf', String(quality.crf), '-pix_fmt', 'yuv420p'];
      if (frameRate !== 'source') encoderArgs.push('-r', frameRate);
      if (normalizeAudio && !musicDownload && !pacingFilter) encoderArgs.push('-af', 'loudnorm=I=-16:TP=-1.5:LRA=11');
      encoderArgs.push('-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', videoPath);
      const smartCameraAvailable = format === 'vertical' && cameraInset
        ? buildStreamerLayoutFilter(job.video, cameraInset, effectFilter, '')
        : null;
      let useCameraLayout = Boolean(smartCameraAvailable);
      let useBurnedSubtitles = Boolean(requestedSubtitleFilter);
      let cameraOverlayWarning = null;
      let subtitleWarning = null;
      const missingSubtitleFilter = error => /No such filter|Unknown filter|subtitles.*not found|libass|ass filter/i.test(String(error && error.message || error));
      let rendered = false;
      let cameraOverlayApplied = false;
      let smartReframeApplied = false;
      let burnedInSubtitles = false;
      const subjectCenter = format !== 'original'
        ? aggregateSubjectCenter(job.subjectObservations, item.start, item.end) : null;

      for (let attempt = 0; attempt < 3 && !rendered; attempt += 1) {
        const subtitleFilter = useBurnedSubtitles ? requestedSubtitleFilter : '';
        const sourceVideo = pacingFilter ? '[vbase]' : '[0:v]';
        const graphParts = [];
        if (pacingFilter) graphParts.push(pacingFilter);
        if (pacingAudioNormalizeFilter) graphParts.push(pacingAudioNormalizeFilter);
        let finalVideoLabel = '[v]';
        const safeSubtitleFilter = brollDownload ? '' : subtitleFilter;
        let attemptCameraOverlayApplied = false;
        if (outputProfile) {
          const smartCameraFilter = useCameraLayout
            ? buildStreamerLayoutFilter(job.video, cameraInset, effectFilter, safeSubtitleFilter, zoomPreset, effectiveFrameRate, sourceVideo)
            : null;
          const regularOutputFilter = buildCanvasFilter(
            outputProfile.width, outputProfile.height, framing, effectFilter,
            safeSubtitleFilter, zoomPreset, effectiveFrameRate, sourceVideo, subjectCenter
          );
          graphParts.push(smartCameraFilter || regularOutputFilter);
          attemptCameraOverlayApplied = Boolean(smartCameraFilter);
          smartReframeApplied = Boolean(subjectCenter && !smartCameraFilter);
        } else {
          const filters = [
            buildMotionFilter(job.video.width, job.video.height, zoomPreset, effectiveFrameRate),
            effectFilter,
            safeSubtitleFilter,
          ].filter(Boolean).join(',');
          graphParts.push(sourceVideo + (filters ? filters : 'null') + '[v]');
        }
        if (brollDownload) {
          const targetWidth = outputProfile?.width || job.video.width;
          const targetHeight = outputProfile?.height || job.video.height;
          graphParts.push(buildBrollOverlayFilter(
            brollInputIndex, targetWidth, targetHeight, brollAtSeconds, brollDuration, finalVideoLabel, '[vbroll]'
          ));
          finalVideoLabel = '[vbroll]';
        }
        if (brollDownload && subtitleFilter) {
          graphParts.push(finalVideoLabel + subtitleFilter + '[vfinal]');
          finalVideoLabel = '[vfinal]';
        }
        if (musicDownload) {
          graphParts.push(buildMusicMixFilter(
            expectedDuration, musicVolume, normalizeAudio, 1, pacingFilter ? '[abase]' : '[0:a]'
          ));
        }
        const renderArgs = [...baseArgs];
        if (graphParts.length) {
          renderArgs.push('-filter_complex', graphParts.join(';'), '-map', finalVideoLabel);
          renderArgs.push('-map', musicDownload ? '[aout]' : pacingFilter ? (normalizeAudio ? '[aout]' : '[abase]') : '0:a?');
        } else {
          renderArgs.push('-map', '0:v:0', '-map', '0:a?');
        }
        renderArgs.push(...encoderArgs);

        try {
          await run(tools.tools.ffmpeg.path, renderArgs, { cwd: folder, timeout: 3600000 });
          rendered = true;
          cameraOverlayApplied = attemptCameraOverlayApplied;
          burnedInSubtitles = useBurnedSubtitles;
        } catch (error) {
          if (useBurnedSubtitles && missingSubtitleFilter(error)) {
            useBurnedSubtitles = false;
            subtitleWarning = 'Diese FFmpeg-Version hat keinen libass-Untertitelfilter. Die SRT-Datei liegt separat bei; das Video wurde ohne eingebrannte Untertitel exportiert.';
            emit({ type: 'warning', message: subtitleWarning });
            await fs.rm(videoPath, { force: true }).catch(() => undefined);
            continue;
          }
          if (useCameraLayout) {
            useCameraLayout = false;
            cameraOverlayWarning = 'Die erkannte Streamer-Kamera konnte technisch nicht separat eingesetzt werden. Der normale Hochformat-Ausschnitt wird verwendet.';
            emit({ type: 'warning', message: cameraOverlayWarning });
            await fs.rm(videoPath, { force: true }).catch(() => undefined);
            continue;
          }
          throw new Error('Clip konnte nicht gerendert werden: ' + (error.message || 'Unbekannter FFmpeg-Fehler'));
        }
      }
      if (!rendered) throw new Error('Der Clip konnte nach den sicheren Export-Fallbacks nicht gerendert werden.');

      const exportedVideo = await this.inspectVideo(videoPath);
      if (outputProfile && (exportedVideo.width !== outputProfile.width || exportedVideo.height !== outputProfile.height)) {
        throw new Error('Der fertige Export hat nicht das erwartete Format ' + outputProfile.width + '×' + outputProfile.height + '.');
      }
      if (Math.abs(exportedVideo.duration - expectedDuration) > 1.5) {
        throw new Error('Der fertige Clip ist deutlich länger oder kürzer als der gewählte Schnittbereich.');
      }
      emit({ type: 'export-progress', message: 'Untertitel, Cover, Caption und Hashtags für Clip ' + (i + 1) + '/' + selected.length + ' werden erstellt …' });
      const fallbackCoverAt = Math.max(0, Math.min(expectedDuration - 0.1, expectedDuration * 0.38));
      const mappedCoverAt = typeof item.coverTime === 'number' && Number.isFinite(item.coverTime)
        ? (pacing.cutCount ? mapOriginalTimeToEditedTime(item.coverTime, item.start, pacing.ranges) : item.coverTime - item.start)
        : null;
      const preferredCoverAt = Number.isFinite(mappedCoverAt) ? mappedCoverAt : fallbackCoverAt;
      const coverAt = clamp(preferredCoverAt, 0, Math.max(0, expectedDuration - 0.1), fallbackCoverAt);
      await run(tools.tools.ffmpeg.path, ['-hide_banner', '-loglevel', 'error', '-y', '-ss',
        coverAt.toFixed(3), '-i', videoPath, '-frames:v', '1', '-q:v', '2', coverPath], { timeout: 120000 });
      const description = [item.title, '', item.caption, '', item.hashtags.map(x => '#' + x).join(' '),
        '', 'Vor Veröffentlichung Materialrechte und Kampagnenregeln prüfen.'].join('\n');
      const txtPath = path.join(folder, name + '-beschreibung.txt');
      await fs.writeFile(txtPath, description, 'utf8');
      result.push({ id: item.id, title: item.title, caption: item.caption, hashtags: item.hashtags, score: item.score,
        start: item.start, end: item.end, source: item.source || 'transcript', eventType: item.eventType || null,
        effectPreset, zoomPreset, effectCategory: job.videoAnalysis?.category || 'other',
        outputFormat: outputProfile?.id || 'original', outputLabel: outputProfile?.label || 'Originalformat',
        framing: outputProfile ? framing : 'original', renderQuality, frameRate, normalizeAudio, subtitleStyle,
        cameraOverlayApplied, cameraOverlayWarning, cameraLocation: cameraOverlayApplied ? cameraInset?.location || null : null,
        burnedInSubtitles, subtitleWarning, musicApplied: Boolean(musicDownload), musicWarning,
        musicTitle: musicAsset?.title || null, musicLicense: musicAsset?.license || null, musicSourceUrl: musicAsset?.sourceUrl || null,
        musicFileName: musicDownload?.fileName || null,
        brollApplied: Boolean(brollDownload), brollWarning, brollTitle: brollDownload?.asset?.title || null,
        brollLicense: brollDownload?.asset?.license || null, brollSourceUrl: brollDownload?.asset?.sourceUrl || null,
        brollFileName: brollDownload?.fileName || null,
        brollAtSeconds, brollBeatSynced, beatGrid: musicBeatGrid ? { bpm: musicBeatGrid.bpm, confidence: musicBeatGrid.confidence } : null,
        wordAlignmentSource: job.wordAlignmentSource, assFileName: assCaptions ? path.basename(assPath) : null,
        jumpCutsApplied: Boolean(pacing.cutCount), jumpCutCount: pacing.cutCount, removedSilenceSeconds: pacing.removedSeconds,
        smartReframeApplied,
        fileName: path.basename(videoPath), coverFileName: path.basename(coverPath),
        coverSource: typeof item.coverTime === 'number' && Number.isFinite(item.coverTime) ? 'visual-highlight' : 'clip-still',
        coverAtSeconds: coverAt,
        srtFileName: subtitles ? path.basename(srtPath) : null,
        descriptionFileName: path.basename(txtPath), videoUrl: pathToFileURL(videoPath).href,
        coverUrl: pathToFileURL(coverPath).href, srtUrl: subtitles ? pathToFileURL(srtPath).href : null,
        descriptionUrl: pathToFileURL(txtPath).href });
    }
    await fs.writeFile(path.join(folder, 'TIKTOK-POSTPAKET.txt'), buildTikTokPostGuide(result, job.videoAnalysis, mediaCredits), 'utf8');
    await fs.writeFile(path.join(folder, 'LIZENZ-UND-MEDIEN.txt'), [
      'TASSE AI – MEDIEN- UND LIZENZNACHWEISE', '',
      'Die aufgeführten Dateien wurden anhand der Lizenz-Metadaten von Openverse oder Wikimedia Commons gefiltert.',
      'Prüfe den Lizenzdatensatz und die Quelldatei vor Veröffentlichung erneut. Bei CC BY müssen Urheber, Lizenz und Änderungen korrekt angegeben werden.', '',
      ...mediaCredits.flatMap((asset, index) => [
        (index + 1) + '. ' + (asset.title || 'Mediendatei'),
        'Datei: ' + (asset.fileName || ''),
        'Verwendung: ' + (asset.kind || 'Medium'),
        'Urheber: ' + (asset.creator || 'Unbekannt'),
        'Lizenz: ' + (asset.license || 'Unbekannt') + (asset.licenseVersion ? ' ' + asset.licenseVersion : ''),
        'Quelle: ' + (asset.sourceUrl || ''), 'Lizenz-URL: ' + (asset.licenseUrl || ''),
        'Namensnennung: ' + (asset.attribution || ''), '',
      ]),
    ].join('\n'), 'utf8');
    await fs.writeFile(path.join(folder, 'export.json'), JSON.stringify({
      source: job.video.name, format: outputProfile ? outputProfile.width + 'x' + outputProfile.height : 'original',
      outputFormat: format, framing: outputProfile ? framing : 'original', renderQuality, frameRate, normalizeAudio, subtitleStyle, zoomPreset,
      exportedAt: new Date().toISOString(), clips: result, videoAnalysis: job.videoAnalysis, subtitleSource: job.subtitleSource || null,
      cameraInsetDetected: Boolean(job.cameraInset), cameraOverlayRequested: input.includeStreamerCam !== false,
      effectPreset, resolvedEffectCategory: job.videoAnalysis?.category || 'other',
      burnSubtitlesRequested: input.burnSubtitles !== false, directTikTokUpload: false,
      wordAlignment: { source: job.wordAlignmentSource, exact: job.wordAlignmentSource === 'whisper-word' },
      beatSyncRequested, musicBeatGrid: musicBeatGrid ? { bpm: musicBeatGrid.bpm, confidence: musicBeatGrid.confidence } : null,
      music: musicAsset, mediaCredits,
    }, null, 2), 'utf8');
    emit({ type: 'export-complete', outputDirectory: folder, count: result.length });
    return { outputDirectory: folder, clips: result };
  }
}
module.exports = { ClipStudioService, shouldImportYouTubeCaptions, decodeVoiceAudioInput, normalizeVoiceTranscript, parseSrt, parseWhisperProgress, timestamp, normaliseRows, removeOverlaps, chunksOf, sampleTranscriptForContext, clipSrt, clipSrtWithCuts, buildKaraokeAss, buildKaraokeAssFromWords, createPacingEditList, buildPacingFilterComplex, mapOriginalTimeToEditedTime, parseSceneChanges, cleanName, recommendVisualFrameBudget, visualSampleInterval, createVisualCandidates, snapClipToSpeech, selectDiverseCandidates, MIN_HIGHLIGHT_SCORE, applyRankingFactors, buildSubtitleFilter, buildCanvasFilter, resolveOutputProfile, wrapSubtitleBlocks, buildTikTokPostGuide, applyCandidateEdit, normaliseCameraObservation, aggregateCameraInset, normaliseSubjectObservation, aggregateSubjectCenter, cameraCropPixels, resolveEffectFilter, buildMotionFilter, parseFrameRate, buildStreamerLayoutFilter, buildVerticalFilter, scoreAudioDynamics, scoreAudioWindow, calculateFeedbackAdjustment, applyAudioAndFeedback, analysePcmWave, analyseBeatGridFromWave, buildOpenverseMusicSearchUrl, normaliseOpenverseAudio, buildCommonsVideoSearchUrl, normaliseCommonsVideo, allowedCommonsLicense, buildWordTokenList, wordTokenMatchRatio, groupWordSegments, snapToBeatGrid, buildMusicMixFilter, buildBrollOverlayFilter, buildPacingAudioNormalizeFilter, downloadApprovedMedia, subtitleCuesForRange, VIDEO_EXT };

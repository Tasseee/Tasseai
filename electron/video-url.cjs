'use strict';

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const TWITCH_ID = /^\\d{5,20}$/;
const TWITCH_CLIP = /^[A-Za-z0-9_-]{3,100}$/;

function validateSupportedVideoUrl(value, rightsConfirmed = false) {
  if (rightsConfirmed !== true) {
    throw new Error('Bestätige zuerst, dass du das Video selbst erstellt hast oder die erforderlichen Nutzungsrechte besitzt.');
  }
  if (typeof value !== 'string' || value.length > 2048) {
    throw new Error('Bitte gib einen gültigen YouTube- oder Twitch-Videolink ein.');
  }

  let parsed;
  try { parsed = new URL(value.trim()); }
  catch { throw new Error('Der Link ist ungültig. Füge eine vollständige HTTPS-Adresse ein.'); }

  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || (parsed.port && parsed.port !== '443')) {
    throw new Error('Aus Sicherheitsgründen werden nur normale HTTPS-Videolinks ohne Zugangsdaten unterstützt.');
  }
  parsed.hash = '';
  const host = parsed.hostname.toLowerCase().replace(/^www\\./, '');
  const segments = parsed.pathname.split('/').filter(Boolean);

  if (['youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(host)) {
    let id = '';
    if (parsed.pathname === '/watch') id = parsed.searchParams.get('v') || '';
    else if (['shorts', 'live', 'embed', 'v'].includes(segments[0]) && segments.length === 2) id = segments[1];
    if (!VIDEO_ID.test(id)) {
      throw new Error('Der YouTube-Link muss direkt auf ein einzelnes Video oder Short zeigen – keine Playlist oder Kanalseite.');
    }
    parsed.search = '';
    parsed.pathname = '/watch';
    parsed.searchParams.set('v', id);
    return { url: parsed.toString(), provider: 'youtube', videoId: id };
  }

  if (host === 'youtu.be') {
    const id = segments[0] || '';
    if (!VIDEO_ID.test(id)) throw new Error('Der Kurzlink enthält keine gültige YouTube-Video-ID.');
    return { url: 'https://www.youtube.com/watch?v=' + id, provider: 'youtube', videoId: id };
  }

  if (['twitch.tv', 'm.twitch.tv'].includes(host)) {
    let id = '';
    if (segments.length === 2 && segments[0] === 'videos' && TWITCH_ID.test(segments[1])) id = segments[1];
    else if (segments.length === 2 && segments[0] === 'clip' && TWITCH_CLIP.test(segments[1])) id = segments[1];
    if (!id) throw new Error('Der Twitch-Link muss direkt auf ein gespeichertes Video (VOD) oder einen Clip zeigen – keine Livestream- oder Kanalseite.');
    return { url: parsed.toString(), provider: 'twitch', videoId: id };
  }

  if (host === 'clips.twitch.tv' && segments.length === 1 && TWITCH_CLIP.test(segments[0])) {
    return { url: 'https://clips.twitch.tv/' + segments[0], provider: 'twitch', videoId: segments[0] };
  }

  throw new Error('Unterstützt werden direkte YouTube-Videos, YouTube-Shorts, Twitch-VODs und Twitch-Clips.');
}

function estimateDownloadBytes(info) {
  const values = [];
  const add = value => {
    const number = Number(value);
    if (Number.isFinite(number) && number > 0) values.push(number);
  };
  add(info?.filesize);
  add(info?.filesize_approx);
  const formats = Array.isArray(info?.formats) ? info.formats : [];
  const videoSizes = [];
  const audioSizes = [];
  for (const format of formats) {
    const size = Number(format.filesize || format.filesize_approx);
    if (!Number.isFinite(size) || size <= 0) continue;
    if (format.vcodec && format.vcodec !== 'none') videoSizes.push(size);
    if (format.acodec && format.acodec !== 'none') audioSizes.push(size);
  }
  if (videoSizes.length && audioSizes.length) values.push(Math.max(...videoSizes) + Math.max(...audioSizes));
  if (values.length) return { bytes: Math.max(...values), exact: true };
  const duration = Number(info?.duration);
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error('Die Videolänge konnte nicht ermittelt werden. Der Download wurde aus Sicherheitsgründen nicht gestartet.');
  }
  // Conservative fallback: about 10 Mbit/s plus a 35% safety reserve is
  // checked later against the actual free disk space.
  return { bytes: Math.max(256 * 1024 ** 2, duration * 1.25 * 1024 ** 2), exact: false };
}

function parseDownloaderProgress(line) {
  const marker = '__TASSEAI_PROGRESS__';
  const at = String(line || '').indexOf(marker);
  if (at < 0) return null;
  const [percentText, speedText, etaText] = String(line).slice(at + marker.length).trim().split('|');
  const percent = Number(String(percentText || '').replace('%', '').replace(',', '.').trim());
  return {
    percent: Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : null,
    speed: String(speedText || '').trim().slice(0, 40),
    eta: String(etaText || '').trim().slice(0, 40),
  };
}

module.exports = { validateSupportedVideoUrl, estimateDownloadBytes, parseDownloaderProgress };

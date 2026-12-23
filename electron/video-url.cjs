'use strict';

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const TWITCH_ID = /^\d{5,20}$/;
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
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const segments = parsed.pathname.split('/').filter(Boolean);

  if (['youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(host)) {
    let id = '';
    if (parsed.pathname === '/watch') id = parsed.searchParams.get('v') || '';
    else if (['shorts', 'embed', 'v'].includes(segments[0]) && segments.length === 2) id = segments[1];
    if (!VIDEO_ID.test(id)) {
      throw new Error('Der YouTube-Link muss direkt auf ein einzelnes Video oder Short zeigen – keine Playlist oder Kanalseite.');
    }
    parsed.search = '';
    parsed.pathname = '/watch';
    parsed.searchParams.set('v', id);
    return { url: parsed.toString(), provider: 'youtube', videoId: id, kind: 'youtube-video' };
  }

  if (host === 'youtu.be') {
    const id = segments[0] || '';
    if (!VIDEO_ID.test(id)) throw new Error('Der Kurzlink enthält keine gültige YouTube-Video-ID.');
    return { url: 'https://www.youtube.com/watch?v=' + id, provider: 'youtube', videoId: id, kind: 'youtube-video' };
  }

  if (['twitch.tv', 'm.twitch.tv'].includes(host)) {
    let id = '';
    if (segments.length === 2 && segments[0] === 'videos' && TWITCH_ID.test(segments[1])) {
      id = segments[1];
      return { url: parsed.toString(), provider: 'twitch', videoId: id, kind: 'twitch-vod' };
    }
    if ((segments.length === 2 && segments[0] === 'clip' && TWITCH_CLIP.test(segments[1]))
      || (segments.length === 3 && segments[1] === 'clip' && TWITCH_CLIP.test(segments[2]))) {
      const clipId = segments.length === 2 ? segments[1] : segments[2];
      return { url: parsed.toString(), provider: 'twitch', videoId: clipId, kind: 'twitch-clip' };
    }
    if (!id) throw new Error('Der Twitch-Link muss direkt auf ein gespeichertes Video (VOD) oder einen Clip zeigen – keine Livestream- oder Kanalseite.');
    return { url: parsed.toString(), provider: 'twitch', videoId: id, kind: 'twitch-vod' };
  }

  if (host === 'clips.twitch.tv' && segments.length === 1 && TWITCH_CLIP.test(segments[0])) {
    return { url: 'https://clips.twitch.tv/' + segments[0], provider: 'twitch', videoId: segments[0], kind: 'twitch-clip' };
  }

  if (['vimeo.com', 'player.vimeo.com'].includes(host)) {
    const id = host === 'player.vimeo.com' && segments[0] === 'video' && segments.length >= 2
      ? segments[1]
      : segments[0] || '';
    if (!/^\d{5,12}$/.test(id)) {
      throw new Error('Der Vimeo-Link muss direkt auf ein einzelnes Video zeigen.');
    }
    return {
      url: host === 'player.vimeo.com' ? 'https://vimeo.com/' + id : parsed.toString(),
      provider: 'vimeo',
      videoId: id,
      kind: 'vimeo-video',
    };
  }

  throw new Error('Unterstützt werden direkte YouTube-Videos, YouTube-Shorts, Twitch-VODs, Twitch-Clips und Vimeo-Videos.');
}

module.exports = { validateSupportedVideoUrl };

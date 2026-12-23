'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const KEY_FILES = Object.freeze({
  pexels: 'pexels-key.enc',
  deepl: 'deepl-key.enc',
  notion: 'notion-token.enc',
  discord: 'discord-webhook.enc',
  huggingface: 'huggingface-token.enc',
  twitchClientId: 'twitch-client-id.enc',
  twitchClientSecret: 'twitch-client-secret.enc',
  tiktokAccessToken: 'tiktok-access-token.enc',
  fal: 'fal-api-key.enc',
  github: 'github-token.enc',
});
const IMAGE_MODELS = new Set([
  'fal-ai/flux/schnell',
  'fal-ai/flux-2',
  'blackforestlabs/flux-3/text-to-image',
]);
const VIDEO_MODELS = new Set([
  'fal-ai/veo3.1/fast',
  'fal-ai/veo3.1',
  'fal-ai/ovi',
]);
const VIDEO_TYPES = new Map([
  ['.mp4', 'video/mp4'],
  ['.mov', 'video/quicktime'],
  ['.webm', 'video/webm'],
]);
const MAX_TIKTOK_BYTES = 64 * 1024 * 1024;
const MAX_PROMPT = 3000;
const MAX_MEDIA_BYTES = 120 * 1024 * 1024;

function cleanString(value, label, maximum = 4000) {
  if (typeof value !== 'string' || !value.trim() || value.length > maximum) {
    throw new Error(label + ' ist ungültig.');
  }
  return value.trim();
}

function normalizeRepo(value) {
  const match = cleanString(value, 'GitHub-Repository', 240).replace(/^https:\/\/github\.com\//i, '').replace(/\.git$/i, '')
    .match(/^([A-Za-z0-9_.-]{1,100})\/([A-Za-z0-9_.-]{1,100})$/);
  if (!match) throw new Error('Bitte owner/repository oder eine GitHub-URL eingeben.');
  return match[1] + '/' + match[2];
}

function safeExternalUrl(value, allowedHosts) {
  let parsed;
  try { parsed = new URL(value); } catch { throw new Error('Der Dienst hat eine ungültige Medien-URL geliefert.'); }
  if (parsed.protocol !== 'https:' || !allowedHosts.some(host => parsed.hostname === host || parsed.hostname.endsWith('.' + host))) {
    throw new Error('Der Medienanbieter hat eine nicht erlaubte Download-Adresse geliefert.');
  }
  return parsed;
}

function safeFileName(value, extension) {
  const slug = String(value || 'tasse-ai-media')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'tasse-ai-media';
  return slug + '-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex') + extension;
}

class CreatorIntegrationsService {
  constructor({ userDataPath, outputDirectory, safeStorage, fetchImpl = global.fetch } = {}) {
    if (typeof userDataPath !== 'string' || !path.isAbsolute(userDataPath)) {
      throw new Error('Der lokale Speicherort für Integrationsschlüssel ist ungültig.');
    }
    this.userDataPath = userDataPath;
    this.outputDirectory = typeof outputDirectory === 'string' && outputDirectory
      ? path.resolve(outputDirectory)
      : path.join(userDataPath, 'generated-media');
    this.safeStorage = safeStorage;
    this.fetchImpl = fetchImpl;
    this.twitchToken = null;
  }

  _keyPath(provider) {
    const file = KEY_FILES[provider];
    if (!file) throw new Error('Unbekannter Integrationsanbieter.');
    return path.join(this.userDataPath, file);
  }

  async status() {
    const credentials = {};
    for (const [provider, file] of Object.entries(KEY_FILES)) {
      credentials[provider] = await fs.access(path.join(this.userDataPath, file)).then(() => true).catch(() => false);
    }
    return {
      credentials,
      secureStorageAvailable: Boolean(this.safeStorage?.isEncryptionAvailable?.()),
      falImageReady: credentials.fal,
      falVideoReady: credentials.fal,
      pexelsReady: credentials.pexels,
    };
  }

  async setKey(provider, value) {
    const filePath = this._keyPath(provider);
    const secret = cleanString(value, 'API-Schlüssel', 2000);
    if (!this.safeStorage?.isEncryptionAvailable?.()) {
      throw new Error('Sichere lokale Verschlüsselung ist nicht verfügbar. Der Schlüssel wurde nicht gespeichert.');
    }
    if (provider === 'discord') {
      const url = new URL(secret);
      if (url.protocol !== 'https:' || !['discord.com', 'discordapp.com'].includes(url.hostname)
        || !/^\/api\/webhooks\/\d+\/[^/]+/.test(url.pathname)) {
        throw new Error('Bitte eine gültige Discord-Webhook-URL eintragen.');
      }
    }
    if (provider === 'twitchClientId' && secret.length > 200) throw new Error('Die Twitch-Client-ID ist zu lang.');
    await fs.mkdir(this.userDataPath, { recursive: true });
    await fs.writeFile(filePath, this.safeStorage.encryptString(secret), { mode: 0o600 });
    return { configured: true };
  }

  async removeKey(provider) {
    await fs.rm(this._keyPath(provider), { force: true });
    if (provider === 'twitchClientId' || provider === 'twitchClientSecret') this.twitchToken = null;
    return { configured: false };
  }

  async _getKey(provider, required = true) {
    const filePath = this._keyPath(provider);
    if (!this.safeStorage?.isEncryptionAvailable?.()) {
      if (required) throw new Error('Sichere Schlüsselentschlüsselung ist nicht verfügbar.');
      return null;
    }
    let encrypted;
    try { encrypted = await fs.readFile(filePath); }
    catch (error) {
      if (error?.code === 'ENOENT' && !required) return null;
      if (error?.code === 'ENOENT') throw new Error('Bitte zuerst den ' + provider + '-API-Key in den Einstellungen speichern.');
      throw error;
    }
    try {
      const value = this.safeStorage.decryptString(encrypted);
      if (typeof value !== 'string' || !value.trim()) throw new Error('invalid');
      return value;
    } catch {
      throw new Error('Ein gespeicherter Integrationsschlüssel konnte nicht sicher gelesen werden. Bitte speichere ihn erneut.');
    }
  }

  async _requestJson(url, options = {}, provider = 'API') {
    let response;
    const { timeoutMs = 30000, ...requestOptions } = options;
    try {
      response = await this.fetchImpl(url, {
        ...requestOptions,
        headers: { accept: 'application/json', ...(options.headers || {}) },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      if (error?.name === 'TimeoutError' || error?.name === 'AbortError') throw new Error(provider + ' hat nicht rechtzeitig geantwortet.');
      throw new Error(provider + ' ist gerade nicht erreichbar.');
    }
    if (response.status === 401 || response.status === 403) throw new Error(provider + ' hat den Schlüssel oder den Zugriff abgelehnt.');
    if (response.status === 404) throw new Error(provider + ': Ressource nicht gefunden.');
    if (response.status === 429) throw new Error(provider + ': API-Limit erreicht. Bitte später erneut versuchen.');
    if (!response.ok) {
      let detail = '';
      try {
        const payload = await response.json();
        detail = String(payload?.message || payload?.error?.message || payload?.error_description || '').slice(0, 160);
      } catch {}
      throw new Error(provider + ' antwortet mit HTTP ' + response.status + (detail ? ': ' + detail : '.'));
    }
    try { return await response.json(); }
    catch { throw new Error(provider + ' hat keine gültige JSON-Antwort geliefert.'); }
  }

  async searchPexels(query, type = 'photos') {
    const search = cleanString(query, 'Suchbegriff', 160);
    const key = await this._getKey('pexels');
    if (!['photos', 'videos'].includes(type)) throw new Error('Pexels-Medientyp ist ungültig.');
    const endpoint = type === 'photos' ? 'https://api.pexels.com/v1/search' : 'https://api.pexels.com/v1/videos/search';
    const url = new URL(endpoint);
    url.searchParams.set('query', search);
    url.searchParams.set('per_page', '15');
    const payload = await this._requestJson(url.toString(), { headers: { Authorization: key } }, 'Pexels');
    const items = type === 'photos' ? (payload.photos || []) : (payload.videos || []);
    return {
      type,
      total: Number(payload.total_results) || items.length,
      items: items.slice(0, 15).map(item => type === 'photos' ? ({
        id: item.id,
        pageUrl: String(item.url || ''),
        previewUrl: String(item.src?.medium || item.src?.small || ''),
        downloadUrl: String(item.src?.large || item.src?.original || ''),
        photographer: String(item.photographer || ''),
        photographerUrl: String(item.photographer_url || ''),
        alt: String(item.alt || ''),
        width: Number(item.width) || 0,
        height: Number(item.height) || 0,
      }) : ({
        id: item.id,
        pageUrl: String(item.url || ''),
        previewUrl: String(item.image || ''),
        duration: Number(item.duration) || 0,
        width: Number(item.width) || 0,
        height: Number(item.height) || 0,
        userName: String(item.user?.name || ''),
        userUrl: String(item.user?.url || ''),
        files: (Array.isArray(item.video_files) ? item.video_files : []).slice(0, 8).map(file => ({
          quality: String(file.quality || ''),
          width: Number(file.width) || 0,
          height: Number(file.height) || 0,
          link: String(file.link || ''),
          fileType: String(file.file_type || ''),
        })),
      })),
    };
  }

  async translateDeepL(input = {}) {
    const text = cleanString(input.text, 'Übersetzungstext', 8000);
    const target = String(input.targetLanguage || 'DE').toUpperCase();
    if (!/^[A-Z]{2,3}$/.test(target)) throw new Error('Zielsprache ist ungültig.');
    const source = input.sourceLanguage ? String(input.sourceLanguage).toUpperCase() : '';
    if (source && !/^[A-Z]{2,3}$/.test(source)) throw new Error('Ausgangssprache ist ungültig.');
    const key = await this._getKey('deepl');
    const base = key.endsWith(':fx') ? 'https://api-free.deepl.com' : 'https://api.deepl.com';
    const payload = await this._requestJson(base + '/v2/translate', {
      method: 'POST',
      headers: { Authorization: 'DeepL-Auth-Key ' + key, 'content-type': 'application/json' },
      body: JSON.stringify({
        text: [text],
        target_lang: target,
        ...(source ? { source_lang: source } : {}),
      }),
    }, 'DeepL');
    return {
      translatedText: String(payload?.translations?.[0]?.text || ''),
      detectedSourceLanguage: String(payload?.translations?.[0]?.detected_source_language || ''),
      billedCharacters: Number(payload?.translations?.[0]?.billed_characters) || text.length,
    };
  }

  async sendDiscordMessage(input = {}) {
    const content = cleanString(input.message, 'Discord-Nachricht', 1900);
    const webhook = await this._getKey('discord');
    const url = new URL(webhook);
    if (url.protocol !== 'https:' || !['discord.com', 'discordapp.com'].includes(url.hostname)
      || !/^\/api\/webhooks\/\d+\/[^/]+/.test(url.pathname)) {
      throw new Error('Die gespeicherte Discord-Webhook-URL ist ungültig.');
    }
    const response = await this.fetchImpl(url.toString(), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok && response.status !== 204) throw new Error('Discord-Webhook antwortet mit HTTP ' + response.status + '.');
    return { sent: true };
  }

  async createNotionPage(input = {}) {
    const title = cleanString(input.title || 'Tasse AI Export', 'Notion-Titel', 150);
    const content = cleanString(input.markdown || '', 'Notion-Inhalt', 15000);
    const markdown = '# ' + title.replace(/[\r\n#]/g, ' ').trim() + '\n\n' + content;
    const token = await this._getKey('notion');
    const payload = await this._requestJson('https://api.notion.com/v1/pages', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'Notion-Version': '2026-12-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ markdown }),
    }, 'Notion');
    return {
      created: true,
      id: String(payload.id || ''),
      url: String(payload.url || ''),
      title,
    };
  }

  async searchHuggingFace(query) {
    const search = cleanString(query, 'Hugging-Face-Suchbegriff', 120);
    const token = await this._getKey('huggingface', false);
    const url = new URL('https://huggingface.co/api/models');
    url.searchParams.set('search', search);
    url.searchParams.set('limit', '20');
    url.searchParams.set('sort', 'downloads');
    url.searchParams.set('direction', '-1');
    const payload = await this._requestJson(url.toString(), {
      headers: token ? { Authorization: 'Bearer ' + token } : {},
    }, 'Hugging Face');
    return (Array.isArray(payload) ? payload : []).slice(0, 20).map(model => ({
      id: String(model.id || ''),
      downloads: Number(model.downloads) || 0,
      likes: Number(model.likes) || 0,
      pipelineTag: String(model.pipeline_tag || ''),
      lastModified: String(model.lastModified || ''),
      tags: Array.isArray(model.tags) ? model.tags.slice(0, 8).map(tag => String(tag)) : [],
      url: model.id ? 'https://huggingface.co/' + encodeURIComponent(model.id).replace('%2F', '/') : '',
    }));
  }

  async _getTwitchAppToken() {
    const clientId = await this._getKey('twitchClientId');
    const clientSecret = await this._getKey('twitchClientSecret');
    if (this.twitchToken && this.twitchToken.expiresAt > Date.now() + 60000) return { ...this.twitchToken, clientId };
    const payload = await this._requestJson('https://id.twitch.tv/oauth2/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, grant_type: 'client_credentials' }),
    }, 'Twitch OAuth');
    if (!payload.access_token) throw new Error('Twitch hat kein Zugriffstoken zurückgegeben.');
    this.twitchToken = {
      accessToken: String(payload.access_token),
      expiresAt: Date.now() + (Number(payload.expires_in) || 3600) * 1000,
    };
    return { ...this.twitchToken, clientId };
  }

  async searchTwitchVideos(login) {
    const broadcaster = cleanString(login, 'Twitch-Kanalname', 60).replace(/^@/, '');
    if (!/^[A-Za-z0-9_]{1,60}$/.test(broadcaster)) throw new Error('Twitch-Kanalname ist ungültig.');
    const auth = await this._getTwitchAppToken();
    const headers = { 'Client-Id': auth.clientId, Authorization: 'Bearer ' + auth.accessToken };
    const users = await this._requestJson('https://api.twitch.tv/helix/users?login=' + encodeURIComponent(broadcaster), { headers }, 'Twitch');
    const user = Array.isArray(users.data) ? users.data[0] : null;
    if (!user?.id) throw new Error('Twitch-Kanal wurde nicht gefunden.');
    const [videos, clips] = await Promise.all([
      this._requestJson('https://api.twitch.tv/helix/videos?user_id=' + encodeURIComponent(user.id) + '&type=archive&first=15', { headers }, 'Twitch VODs'),
      this._requestJson('https://api.twitch.tv/helix/clips?broadcaster_id=' + encodeURIComponent(user.id) + '&first=15', { headers }, 'Twitch Clips'),
    ]);
    return {
      broadcaster: { id: String(user.id), login: String(user.login), displayName: String(user.display_name || user.login), profileImage: String(user.profile_image_url || '') },
      videos: (videos.data || []).slice(0, 15).map(video => ({
        id: String(video.id || ''),
        title: String(video.title || ''),
        url: String(video.url || ''),
        thumbnailUrl: String(video.thumbnail_url || '').replace('%{width}', '320').replace('%{height}', '180'),
        duration: String(video.duration || ''),
        createdAt: String(video.created_at || ''),
        viewCount: Number(video.view_count) || 0,
      })),
      clips: (clips.data || []).slice(0, 15).map(clip => ({
        id: String(clip.id || ''),
        title: String(clip.title || ''),
        url: String(clip.url || ''),
        thumbnailUrl: String(clip.thumbnail_url || ''),
        duration: Number(clip.duration) || 0,
        viewCount: Number(clip.view_count) || 0,
      })),
    };
  }

  async getGithubActions(input = {}) {
    const repository = normalizeRepo(input.repository);
    const token = await this._getKey('github', false);
    const headers = {
      accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    };
    const payload = await this._requestJson('https://api.github.com/repos/' + repository + '/actions/runs?per_page=15', { headers }, 'GitHub Actions');
    return {
      repository,
      runs: (payload.workflow_runs || []).slice(0, 15).map(run => ({
        id: Number(run.id) || 0,
        name: String(run.name || run.display_title || 'Workflow'),
        branch: String(run.head_branch || ''),
        status: String(run.status || ''),
        conclusion: String(run.conclusion || ''),
        createdAt: String(run.created_at || ''),
        url: String(run.html_url || ''),
        commit: String(run.head_sha || '').slice(0, 12),
      })),
    };
  }

  async uploadTikTokDraft(filePath) {
    const token = await this._getKey('tiktokAccessToken');
    const absolute = path.resolve(String(filePath || ''));
    const ext = path.extname(absolute).toLowerCase();
    const mimeType = VIDEO_TYPES.get(ext);
    if (!mimeType) throw new Error('Bitte eine MP4-, MOV- oder WebM-Datei auswählen.');
    const metadata = await fs.lstat(absolute);
    if (!metadata.isFile() || metadata.isSymbolicLink() || metadata.size < 1 || metadata.size > MAX_TIKTOK_BYTES) {
      throw new Error('TikTok-Drafts unterstützen hier einzelne Videodateien bis maximal 64 MB.');
    }
    const bytes = await fs.readFile(absolute);
    const init = await this._requestJson('https://open.tiktokapis.com/v2/post/publish/inbox/video/init/', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'content-type': 'application/json; charset=UTF-8' },
      body: JSON.stringify({
        source_info: {
          source: 'FILE_UPLOAD',
          video_size: bytes.length,
          chunk_size: bytes.length,
          total_chunk_count: 1,
        },
      }),
    }, 'TikTok');
    if (init?.error?.code && init.error.code !== 'ok') throw new Error('TikTok: ' + String(init.error.message || init.error.code).slice(0, 200));
    const publishId = String(init?.data?.publish_id || '');
    const uploadUrl = String(init?.data?.upload_url || '');
    if (!publishId || !uploadUrl) throw new Error('TikTok hat keine gültige Draft-Upload-Adresse zurückgegeben.');
    const target = new URL(uploadUrl);
    if (target.protocol !== 'https:' || target.hostname !== 'open-upload.tiktokapis.com') {
      throw new Error('TikTok hat eine nicht erlaubte Upload-Adresse geliefert.');
    }
    const uploaded = await this.fetchImpl(target.toString(), {
      method: 'PUT',
      headers: {
        'Content-Type': mimeType,
        'Content-Range': 'bytes 0-' + (bytes.length - 1) + '/' + bytes.length,
      },
      body: bytes,
      signal: AbortSignal.timeout(120000),
    });
    if (uploaded.status !== 201 && uploaded.status !== 206) throw new Error('TikTok-Datei-Upload fehlgeschlagen (HTTP ' + uploaded.status + ').');
    return {
      uploaded: true,
      publishId,
      fileName: path.basename(absolute),
      bytes: bytes.length,
      message: 'Video wurde als Entwurf hochgeladen. Öffne deine TikTok-Inbox, um es zu bearbeiten und selbst zu veröffentlichen.',
    };
  }

  async _falJson(url, options, provider = 'fal') {
    const parsed = safeExternalUrl(url, ['queue.fal.run']);
    return this._requestJson(parsed.toString(), options, provider);
  }

  async generateFalMedia(input = {}) {
    if (input.confirmCostAndPrivacy !== true) {
      throw new Error('Bitte bestätige vor dem Cloud-Auftrag die möglichen Kosten und die externe Verarbeitung deiner Eingabe.');
    }
    const mode = input.mode === 'video' ? 'video' : 'image';
    const prompt = cleanString(input.prompt, 'Prompt', MAX_PROMPT);
    const model = cleanString(input.model || (mode === 'video' ? 'fal-ai/veo3.1/fast' : 'fal-ai/flux/schnell'), 'Modell', 120);
    if (mode === 'image' && !IMAGE_MODELS.has(model)) throw new Error('Dieses Bildmodell ist nicht freigegeben.');
    if (mode === 'video' && !VIDEO_MODELS.has(model)) throw new Error('Dieses Videomodell ist nicht freigegeben.');
    const key = await this._getKey('fal');
    const submitted = await this._falJson('https://queue.fal.run/' + model, {
      method: 'POST',
      headers: { Authorization: 'Key ' + key, 'content-type': 'application/json' },
      body: JSON.stringify({ prompt }),
      timeoutMs: 60000,
    }, 'fal');
    const statusUrl = String(submitted.status_url || '');
    const responseUrl = String(submitted.response_url || '');
    if (!statusUrl || !responseUrl || !submitted.request_id) throw new Error('fal hat keine gültigen Queue-Adressen zurückgegeben.');
    const started = Date.now();
    let status = 'IN_QUEUE';
    let statusPayload = {};
    while (Date.now() - started < 8 * 60 * 1000) {
      statusPayload = await this._falJson(statusUrl, {
        method: 'GET',
        headers: { Authorization: 'Key ' + key },
        timeoutMs: 30000,
      }, 'fal-Status');
      status = String(statusPayload.status || '');
      if (status === 'COMPLETED') break;
      await new Promise(resolve => setTimeout(resolve, 2200));
    }
    if (status !== 'COMPLETED') throw new Error('Die fal-Generierung hat das Zeitlimit überschritten. Der Auftrag kann bei fal noch laufen.');
    if (statusPayload.error) throw new Error('fal-Generierung fehlgeschlagen: ' + String(statusPayload.error).slice(0, 300));
    const result = await this._falJson(responseUrl, {
      method: 'GET',
      headers: { Authorization: 'Key ' + key },
      timeoutMs: 45000,
    }, 'fal-Ergebnis');
    const media = mode === 'image' ? result?.images?.[0] : result?.video;
    const mediaUrl = String(media?.url || '');
    if (!mediaUrl) throw new Error('fal hat kein Medienergebnis zurückgegeben.');
    const allowed = safeExternalUrl(mediaUrl, ['fal.media', 'fal.ai', 'storage.googleapis.com']);
    let fileResponse;
    try {
      fileResponse = await this.fetchImpl(allowed.toString(), { signal: AbortSignal.timeout(90000) });
    } catch {
      throw new Error('Das generierte Medium konnte nicht vom fal-CDN geladen werden.');
    }
    if (!fileResponse.ok) throw new Error('Das generierte Medium konnte nicht heruntergeladen werden (HTTP ' + fileResponse.status + ').');
    const declared = Number(fileResponse.headers?.get?.('content-length')) || 0;
    if (declared > MAX_MEDIA_BYTES) throw new Error('Das generierte Medium ist größer als 120 MB.');
    const bytes = Buffer.from(await fileResponse.arrayBuffer());
    if (!bytes.length || bytes.length > MAX_MEDIA_BYTES) throw new Error('Das generierte Medium ist leer oder größer als 120 MB.');
    const contentType = String(fileResponse.headers?.get?.('content-type') || media.content_type || '');
    let extension = path.extname(allowed.pathname).toLowerCase();
    if (!['.png', '.jpg', '.jpeg', '.webp', '.mp4', '.webm', '.mov'].includes(extension)) {
      extension = mode === 'video' ? '.mp4' : (contentType.includes('webp') ? '.webp' : contentType.includes('jpeg') ? '.jpg' : '.png');
    }
    if ((mode === 'image' && ['.mp4', '.webm', '.mov'].includes(extension))
      || (mode === 'video' && !['.mp4', '.webm', '.mov'].includes(extension))) {
      throw new Error('fal hat einen unerwarteten Medientyp geliefert.');
    }
    await fs.mkdir(this.outputDirectory, { recursive: true });
    const fileName = safeFileName(prompt, extension);
    const outputPath = path.join(this.outputDirectory, fileName);
    await fs.writeFile(outputPath, bytes, { flag: 'wx', mode: 0o600 });
    return {
      mode,
      model,
      requestId: String(submitted.request_id),
      fileName,
      outputPath,
      previewUrl: allowed.toString(),
      bytes: bytes.length,
      inferenceSeconds: Number(statusPayload.metrics?.inference_time) || null,
    };
  }

  async openOutputFolder() {
    await fs.mkdir(this.outputDirectory, { recursive: true });
    return { path: this.outputDirectory };
  }
}

module.exports = {
  CreatorIntegrationsService,
  KEY_FILES,
  IMAGE_MODELS,
  VIDEO_MODELS,
  MAX_TIKTOK_BYTES,
  MAX_MEDIA_BYTES,
  normalizeRepo,
  safeExternalUrl,
};
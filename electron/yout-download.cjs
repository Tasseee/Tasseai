'use strict';

const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { Readable, Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { validateSupportedVideoUrl } = require('./video-url.cjs');

const YOUT_MP4_ENDPOINT = 'https://dvr.yout.com/mp4';
const MAX_VIDEO_BYTES = 40 * 1024 ** 3;
const ALLOWED_PROVIDERS = new Set(['youtube', 'twitch']);

function safeMessage(error) {
  const message = String(error?.message || error || 'Unbekannter Download-Fehler');
  return message.replace(/[\r\n\t]+/g, ' ').slice(0, 900);
}

class YoutApiClient {
  constructor(options = {}) {
    if (!options.safeStorage || typeof options.safeStorage.encryptString !== 'function'
      || typeof options.safeStorage.decryptString !== 'function') {
      throw new TypeError('Electron safeStorage ist erforderlich.');
    }
    if (typeof options.inspectVideo !== 'function') {
      throw new TypeError('inspectVideo muss eine Funktion sein.');
    }
    this.root = path.join(options.userData || path.join(os.homedir(), '.tasse-ai'), 'clip-studio');
    this.keyFile = path.join(this.root, 'yout-api-key.bin');
    this.settingsFile = path.join(this.root, 'yout-api-settings.json');
    this.safeStorage = options.safeStorage;
    this.inspectVideo = options.inspectVideo;
    this.fetchImpl = options.fetchImpl || globalThis.fetch;
    this.active = new Map();
    this.maxBytes = Number(options.maxBytes) > 0 ? Math.min(Number(options.maxBytes), MAX_VIDEO_BYTES) : MAX_VIDEO_BYTES;
    if (typeof this.fetchImpl !== 'function') throw new TypeError('Fetch ist in dieser Node-Version nicht verfügbar.');
  }

  encryptionAvailable() {
    try { return Boolean(this.safeStorage.isEncryptionAvailable()); }
    catch { return false; }
  }

  async settings() {
    try {
      const parsed = JSON.parse(await fs.readFile(this.settingsFile, 'utf8'));
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (error) {
      if (error.code === 'ENOENT') return {};
      throw error;
    }
  }

  async status() {
    const encryptionAvailable = this.encryptionAvailable();
    const [keyStat, settings] = await Promise.all([
      fs.stat(this.keyFile).catch(() => null),
      this.settings(),
    ]);
    const configured = Boolean(keyStat?.isFile() && encryptionAvailable);
    const usageConfirmed = settings.youtUsageConfirmed === true;
    return {
      configured,
      encryptionAvailable,
      usageConfirmed,
      enabled: configured && usageConfirmed,
      activeDownloads: this.active.size,
      endpoint: YOUT_MP4_ENDPOINT,
    };
  }

  async setApiKey(value) {
    if (!this.encryptionAvailable()) {
      throw new Error('Windows kann den API-Schlüssel gerade nicht sicher verschlüsseln. Starte Tasse AI normal unter deinem Windows-Benutzerkonto neu.');
    }
    if (typeof value !== 'string' || value.trim().length < 8 || value.trim().length > 1024) {
      throw new Error('Der Yout-API-Schlüssel ist ungültig.');
    }
    await fs.mkdir(this.root, { recursive: true });
    const encrypted = this.safeStorage.encryptString(value.trim());
    if (!Buffer.isBuffer(encrypted) || encrypted.length < 16) {
      throw new Error('Der API-Schlüssel konnte nicht sicher verschlüsselt werden.');
    }
    await fs.writeFile(this.keyFile, encrypted, { mode: 0o600 });
    return this.status();
  }

  async removeApiKey() {
    await fs.rm(this.keyFile, { force: true });
    await fs.mkdir(this.root, { recursive: true });
    const settings = await this.settings();
    settings.youtUsageConfirmed = false;
    await fs.writeFile(this.settingsFile, JSON.stringify(settings, null, 2), { mode: 0o600 });
    return this.status();
  }

  async setUsageConfirmed(value) {
    if (typeof value !== 'boolean') throw new Error('Die Yout-Nutzungsbestätigung ist ungültig.');
    await fs.mkdir(this.root, { recursive: true });
    const settings = await this.settings();
    settings.youtUsageConfirmed = value;
    await fs.writeFile(this.settingsFile, JSON.stringify(settings, null, 2), { mode: 0o600 });
    return this.status();
  }

  async readApiKey() {
    if (!this.encryptionAvailable()) throw new Error('Sichere Windows-Speicherung ist nicht verfügbar.');
    let encrypted;
    try { encrypted = await fs.readFile(this.keyFile); }
    catch (error) {
      if (error.code === 'ENOENT') throw new Error('Noch kein Yout-API-Schlüssel hinterlegt.');
      throw error;
    }
    try {
      const key = this.safeStorage.decryptString(encrypted);
      if (typeof key !== 'string' || key.length < 8) throw new Error('invalid');
      return key;
    } catch {
      throw new Error('Der gespeicherte Yout-API-Schlüssel kann nicht entschlüsselt werden. Hinterlege ihn bitte erneut.');
    }
  }

  async startDownload(input, onEvent = () => {}) {
    if (!input || input.rightsConfirmed !== true) {
      throw new Error('Bestätige zuerst, dass du die schriftliche Erlaubnis für dieses Video besitzt.');
    }
    const settings = await this.settings();
    if (settings.youtUsageConfirmed !== true) {
      throw new Error('Der automatische Yout-API-Download ist deaktiviert. Verwende ihn nur, wenn der Kontoinhaber die Kostenfreigabe hat und Yout die konkrete Nutzung als nicht-kommerziell bestätigt hat.');
    }
    const key = await this.readApiKey();
    const source = validateSupportedVideoUrl(input.url, true);
    if (!ALLOWED_PROVIDERS.has(source.provider)) {
      throw new Error('Der Yout-Hintergrunddownload unterstützt in Tasse AI derzeit nur YouTube und Twitch.');
    }
    if (this.active.size > 0) throw new Error('Es läuft bereits ein Yout-Download. Warte, bis er abgeschlossen ist.');

    const quality = ['480', '720', '1080'].includes(String(input.quality)) ? String(input.quality) : '720';
    const id = crypto.randomUUID();
    const controller = new AbortController();
    const emit = event => {
      try { onEvent({ downloadId: id, provider: source.provider, ...event }); } catch {}
    };
    this.active.set(id, controller);
    emit({ type: 'waiting', message: 'Yout API startet den MP4-Download im Hintergrund …' });

    void this.downloadToFile({ id, source, key, quality, controller, emit })
      .catch(error => {
        emit({
          type: controller.signal.aborted ? 'cancelled' : 'error',
          message: controller.signal.aborted ? 'Der Hintergrunddownload wurde abgebrochen.' : safeMessage(error),
        });
      })
      .finally(() => this.active.delete(id));

    return {
      downloadId: id,
      provider: source.provider,
      kind: source.kind,
      message: 'MP4 wird über die Yout-API im Hintergrund geladen. Du musst kein Browserfenster bedienen.',
    };
  }

  async downloadToFile({ id, source, key, quality, controller, emit }) {
    const directory = path.join(this.root, 'sources');
    await fs.mkdir(directory, { recursive: true });
    const baseName = source.provider + '-' + String(source.videoId || 'video').replace(/[^a-zA-Z0-9_-]/g, '') + '-' + Date.now();
    const partialPath = path.join(directory, id + '.part.mp4');
    const finalPath = path.join(directory, baseName + '.mp4');
    const body = new URLSearchParams({
      video_url: Buffer.from(source.url, 'utf8').toString('base64'),
      start_time: 'false',
      end_time: 'false',
      title: 'TasseAI-' + baseName,
      video_quality: quality,
      format: 'mp4',
    });

    emit({ type: 'download-progress', message: 'Yout verarbeitet den Link und bereitet die MP4-Datei vor …', percent: 2 });
    const response = await this.fetchImpl(YOUT_MP4_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: key,
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'video/mp4, application/octet-stream, application/*',
      },
      body,
      redirect: 'follow',
      signal: controller.signal,
    });

    if (!response?.ok) {
      const details = typeof response?.text === 'function' ? safeMessage(await response.text()) : '';
      throw new Error('Yout API antwortet mit HTTP ' + (response?.status || 'unbekannt') + (details ? ': ' + details : ''));
    }
    if (!response.body) throw new Error('Yout API hat keine Videodaten zurückgegeben.');
    const contentType = String(response.headers?.get?.('content-type') || '').toLowerCase();
    if (/text\/html|application\/json|text\/plain/.test(contentType)) {
      const details = typeof response.text === 'function' ? safeMessage(await response.text()) : 'unerwartete Textantwort';
      throw new Error('Yout API hat keine MP4-Datei zurückgegeben: ' + details);
    }
    const declaredLength = Number(response.headers?.get?.('content-length'));
    if (Number.isFinite(declaredLength) && declaredLength > this.maxBytes) {
      throw new Error('Das Video ist größer als das erlaubte Importlimit von 40 GB.');
    }

    let received = 0;
    let lastReported = 0;
    const meter = new Transform({
      transform: (chunk, encoding, callback) => {
        received += chunk.length;
        if (received > this.maxBytes) {
          callback(new Error('Das Video überschreitet das maximale Importlimit von 40 GB.'));
          return;
        }
        if (received - lastReported >= 8 * 1024 * 1024) {
          lastReported = received;
          const percent = declaredLength > 0 ? Math.min(95, Math.round(received / declaredLength * 95)) : null;
          emit({
            type: 'download-progress',
            message: 'MP4 wird geladen … ' + (received / 1024 / 1024).toFixed(0) + ' MB',
            percent,
            bytesReceived: received,
            totalBytes: Number.isFinite(declaredLength) && declaredLength > 0 ? declaredLength : null,
          });
        }
        callback(null, chunk);
      },
    });

    try {
      await pipeline(
        Readable.fromWeb(response.body),
        meter,
        fsSync.createWriteStream(partialPath, { flags: 'wx' }),
        { signal: controller.signal },
      );
      if (received < 1024) throw new Error('Yout API hat eine leere oder unvollständige Videodatei geliefert.');
      emit({ type: 'download-progress', message: 'Download abgeschlossen. FFprobe prüft die Videodatei …', percent: 97 });
      await this.inspectVideo(partialPath);
      await fs.rename(partialPath, finalPath);
      const video = await this.inspectVideo(finalPath);
      emit({
        type: 'complete',
        video,
        source: { provider: source.provider, kind: source.kind, videoId: source.videoId, url: source.url },
        message: 'MP4 wurde geladen und erfolgreich geprüft. Die lokale Highlight-Analyse startet …',
        percent: 100,
      });
      return video;
    } catch (error) {
      await fs.rm(partialPath, { force: true }).catch(() => undefined);
      await fs.rm(finalPath, { force: true }).catch(() => undefined);
      if (controller.signal.aborted) throw new Error('Abgebrochen.');
      throw error;
    }
  }

  cancel(downloadId) {
    const controller = this.active.get(downloadId);
    if (!controller) throw new Error('Es läuft kein passender Yout-Download mehr.');
    controller.abort();
    return { cancelled: true };
  }

  cancelAll() {
    for (const controller of this.active.values()) controller.abort();
    return { cancelled: true, count: this.active.size };
  }
}

module.exports = { YoutApiClient, YOUT_MP4_ENDPOINT, MAX_VIDEO_BYTES };

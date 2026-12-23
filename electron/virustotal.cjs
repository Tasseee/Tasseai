'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const API_BASE = 'https://www.virustotal.com/api/v3';
const MAX_UPLOAD_BYTES = 32 * 1024 * 1024;
const HASH_PATTERN = /^[a-f0-9]{64}$/i;
const ANALYSIS_PATTERN = /^[a-zA-Z0-9._/:=+-]{8,180}$/;

class VirusTotalService {
  constructor({ userDataPath, safeStorage, fetchImpl = global.fetch } = {}) {
    if (typeof userDataPath !== 'string' || !path.isAbsolute(userDataPath)) {
      throw new Error('Der lokale Speicherort für VirusTotal ist ungültig.');
    }
    this.keyPath = path.join(userDataPath, 'virustotal-api-key.enc');
    this.safeStorage = safeStorage;
    this.fetchImpl = fetchImpl;
  }

  async status() {
    const keyConfigured = await fs.access(this.keyPath).then(() => true).catch(() => false);
    return {
      keyConfigured,
      secureStorageAvailable: Boolean(this.safeStorage?.isEncryptionAvailable?.()),
      maxUploadBytes: MAX_UPLOAD_BYTES,
      uploadLimitLabel: '32 MB',
    };
  }

  async setApiKey(value) {
    if (typeof value !== 'string' || value.trim().length < 20 || value.trim().length > 256 || /\s/.test(value.trim())) {
      throw new Error('Der VirusTotal-API-Schlüssel sieht ungültig aus.');
    }
    if (!this.safeStorage?.isEncryptionAvailable?.()) {
      throw new Error('Sichere lokale Schlüsselverschlüsselung ist auf diesem System nicht verfügbar. Der Schlüssel wurde nicht gespeichert.');
    }
    const encrypted = this.safeStorage.encryptString(value.trim());
    await fs.mkdir(path.dirname(this.keyPath), { recursive: true });
    await fs.writeFile(this.keyPath, encrypted, { mode: 0o600 });
    return { configured: true };
  }

  async removeApiKey() {
    await fs.rm(this.keyPath, { force: true });
    return { configured: false };
  }

  async getApiKey() {
    if (!this.safeStorage?.isEncryptionAvailable?.()) {
      throw new Error('Sichere Schlüsselentschlüsselung ist nicht verfügbar.');
    }
    let encrypted;
    try {
      encrypted = await fs.readFile(this.keyPath);
    } catch (error) {
      if (error?.code === 'ENOENT') throw new Error('Bitte zuerst einen VirusTotal-API-Schlüssel in den Sicherheitseinstellungen speichern.');
      throw error;
    }
    try {
      const key = this.safeStorage.decryptString(encrypted);
      if (typeof key !== 'string' || key.length < 20 || key.length > 256) throw new Error('invalid');
      return key;
    } catch {
      throw new Error('Der gespeicherte VirusTotal-Schlüssel konnte nicht sicher gelesen werden. Bitte speichere ihn erneut.');
    }
  }

  async request(endpoint, options = {}) {
    const key = await this.getApiKey();
    let response;
    try {
      response = await this.fetchImpl(API_BASE + endpoint, {
        ...options,
        headers: {
          accept: 'application/json',
          'x-apikey': key,
          ...(options.headers || {}),
        },
        signal: AbortSignal.timeout(25000),
      });
    } catch (error) {
      if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
        throw new Error('VirusTotal hat nicht rechtzeitig geantwortet.');
      }
      throw new Error('VirusTotal ist gerade nicht erreichbar.');
    }
    if (response.status === 404) return { notFound: true };
    if (response.status === 401 || response.status === 403) throw new Error('VirusTotal hat den API-Schlüssel abgelehnt. Bitte prüfe ihn.');
    if (response.status === 429) throw new Error('Das VirusTotal-API-Limit ist erreicht. Bitte später erneut versuchen.');
    if (!response.ok) {
      const details = await response.text().catch(() => '');
      throw new Error('VirusTotal-Fehler HTTP ' + response.status + (details ? ': ' + details.slice(0, 180) : '.'));
    }
    return response.json();
  }

  async lookupHash(hash) {
    if (typeof hash !== 'string' || !HASH_PATTERN.test(hash)) {
      throw new Error('Der Datei-Hash ist ungültig.');
    }
    const payload = await this.request('/files/' + hash.toLowerCase());
    if (payload.notFound) return { found: false, sha256: hash.toLowerCase() };
    const data = payload?.data;
    const attributes = data?.attributes || {};
    const stats = attributes.last_analysis_stats || {};
    return {
      found: true,
      sha256: hash.toLowerCase(),
      fileName: String(attributes.meaningful_name || attributes.names?.[0] || '').slice(0, 180),
      fileType: String(attributes.type_description || '').slice(0, 100),
      size: Number(attributes.size) || 0,
      lastAnalysisDate: Number(attributes.last_analysis_date) || null,
      stats: {
        malicious: Number(stats.malicious) || 0,
        suspicious: Number(stats.suspicious) || 0,
        undetected: Number(stats.undetected) || 0,
        harmless: Number(stats.harmless) || 0,
        timeout: Number(stats.timeout) || 0,
        confirmedTimeout: Number(stats['confirmed-timeout']) || 0,
        failure: Number(stats.failure) || 0,
        typeUnsupported: Number(stats['type-unsupported']) || 0,
      },
      permalink: 'https://www.virustotal.com/gui/file/' + hash.toLowerCase(),
    };
  }

  async uploadFile(input) {
    if (!input || typeof input !== 'object') throw new Error('Datei-Upload ist ungültig.');
    const bytes = Buffer.isBuffer(input.bytes) ? input.bytes
      : input.bytes instanceof Uint8Array ? Buffer.from(input.bytes)
      : null;
    if (!bytes || bytes.length < 1 || bytes.length > MAX_UPLOAD_BYTES) {
      throw new Error('VirusTotal-Uploads sind in Tasse AI auf Dateien bis 32 MB begrenzt.');
    }
    const fileName = typeof input.fileName === 'string' ? path.basename(input.fileName).slice(0, 180) : 'file.bin';
    if (!fileName || /[\u0000-\u001f]/.test(fileName)) throw new Error('Dateiname ist ungültig.');
    const mimeType = typeof input.mimeType === 'string' && /^[a-zA-Z0-9.+-]+\/[a-zA-Z0-9.+-]+$/.test(input.mimeType)
      ? input.mimeType
      : 'application/octet-stream';
    const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
    const form = new FormData();
    form.append('file', new Blob([bytes], { type: mimeType }), fileName);
    const payload = await this.request('/files', { method: 'POST', body: form });
    const analysisId = String(payload?.data?.id || '');
    if (!ANALYSIS_PATTERN.test(analysisId)) throw new Error('VirusTotal hat keine gültige Analyse-ID zurückgegeben.');
    return {
      submitted: true,
      analysisId,
      sha256,
      permalink: 'https://www.virustotal.com/gui/file/' + sha256,
    };
  }

  async getAnalysis(analysisId) {
    if (typeof analysisId !== 'string' || !ANALYSIS_PATTERN.test(analysisId)) {
      throw new Error('Die VirusTotal-Analyse-ID ist ungültig.');
    }
    const payload = await this.request('/analyses/' + encodeURIComponent(analysisId));
    if (payload.notFound) return { found: false, status: 'not_found' };
    const attributes = payload?.data?.attributes || {};
    const stats = attributes.stats || {};
    return {
      found: true,
      status: String(attributes.status || 'queued').slice(0, 40),
      stats: {
        malicious: Number(stats.malicious) || 0,
        suspicious: Number(stats.suspicious) || 0,
        undetected: Number(stats.undetected) || 0,
        harmless: Number(stats.harmless) || 0,
        timeout: Number(stats.timeout) || 0,
        confirmedTimeout: Number(stats['confirmed-timeout']) || 0,
        failure: Number(stats.failure) || 0,
        typeUnsupported: Number(stats['type-unsupported']) || 0,
      },
    };
  }
}

module.exports = { VirusTotalService, MAX_UPLOAD_BYTES };
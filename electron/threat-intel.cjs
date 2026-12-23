'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

const KEY_FILES = Object.freeze({
  abusech: 'abusech-auth-key.enc',
  safeBrowsing: 'google-safe-browsing-key.enc',
  urlscan: 'urlscan-api-key.enc',
});
const SHA256_PATTERN = /^[a-f0-9]{64}$/i;
const ECOSYSTEMS = new Set(['npm', 'PyPI', 'Maven', 'Go', 'crates.io', 'NuGet', 'Packagist', 'RubyGems', 'Hex']);

function validateSha256(value) {
  if (typeof value !== 'string' || !SHA256_PATTERN.test(value.trim())) throw new Error('Der SHA-256-Hash ist ungültig.');
  return value.trim().toLowerCase();
}

function normalizeUrl(value) {
  if (typeof value !== 'string' || value.length > 2048) throw new Error('Die URL ist ungültig.');
  let parsed;
  try { parsed = new URL(value.trim()); } catch { throw new Error('Bitte eine vollständige http- oder https-URL eingeben.'); }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
    throw new Error('Nur HTTP- und HTTPS-URLs ohne eingebettete Zugangsdaten sind erlaubt.');
  }
  parsed.hash = '';
  return parsed.toString();
}

function normalizeGithubRepo(value) {
  if (typeof value !== 'string' || value.length > 300) throw new Error('Die GitHub-Repository-Adresse ist ungültig.');
  const candidate = value.trim().replace(/\.git$/i, '');
  let parsed;
  try { parsed = new URL(candidate.includes('://') ? candidate : 'https://' + candidate); }
  catch { throw new Error('Bitte eine GitHub-Adresse wie github.com/owner/repository eingeben.'); }
  const parts = parsed.pathname.split('/').filter(Boolean);
  if (parsed.hostname.toLowerCase() !== 'github.com' || parts.length !== 2
    || !/^[A-Za-z0-9_.-]{1,100}$/.test(parts[0])
    || !/^[A-Za-z0-9_.-]{1,100}$/.test(parts[1])) {
    throw new Error('Es werden nur öffentliche GitHub-Repositories im Format github.com/owner/repository unterstützt.');
  }
  return 'github.com/' + parts[0] + '/' + parts[1];
}

class ThreatIntelService {
  constructor({ userDataPath, safeStorage, fetchImpl = global.fetch } = {}) {
    if (typeof userDataPath !== 'string' || !path.isAbsolute(userDataPath)) throw new Error('Der lokale Speicherort für Sicherheitsschlüssel ist ungültig.');
    this.userDataPath = userDataPath;
    this.safeStorage = safeStorage;
    this.fetchImpl = fetchImpl;
  }

  _keyPath(provider) {
    const file = KEY_FILES[provider];
    if (!file) throw new Error('Unbekannter Sicherheitsanbieter.');
    return path.join(this.userDataPath, file);
  }

  async status() {
    const keys = {};
    for (const [provider, file] of Object.entries(KEY_FILES)) {
      keys[provider] = await fs.access(path.join(this.userDataPath, file)).then(() => true).catch(() => false);
    }
    return { keys, secureStorageAvailable: Boolean(this.safeStorage?.isEncryptionAvailable?.()) };
  }

  async setKey(provider, value) {
    const filePath = this._keyPath(provider);
    if (typeof value !== 'string' || value.trim().length < 8 || value.trim().length > 256 || /\s/.test(value.trim())) {
      throw new Error('Der API-Schlüssel sieht ungültig aus.');
    }
    if (!this.safeStorage?.isEncryptionAvailable?.()) {
      throw new Error('Sichere lokale Schlüsselverschlüsselung ist nicht verfügbar. Der Schlüssel wurde nicht gespeichert.');
    }
    await fs.mkdir(this.userDataPath, { recursive: true });
    await fs.writeFile(filePath, this.safeStorage.encryptString(value.trim()), { mode: 0o600 });
    return { configured: true };
  }

  async removeKey(provider) {
    await fs.rm(this._keyPath(provider), { force: true });
    return { configured: false };
  }

  async _getKey(provider) {
    const filePath = this._keyPath(provider);
    if (!this.safeStorage?.isEncryptionAvailable?.()) return null;
    let encrypted;
    try { encrypted = await fs.readFile(filePath); }
    catch (error) {
      if (error?.code === 'ENOENT') return null;
      throw error;
    }
    try {
      const key = this.safeStorage.decryptString(encrypted);
      if (typeof key !== 'string' || key.length < 8 || key.length > 256) throw new Error('invalid');
      return key;
    } catch { throw new Error('Ein gespeicherter API-Schlüssel konnte nicht sicher gelesen werden. Bitte speichere ihn erneut.'); }
  }

  async _requestJson(url, options, provider) {
    let response;
    try {
      response = await this.fetchImpl(url, {
        ...options,
        headers: { accept: 'application/json', ...(options?.headers || {}) },
        signal: AbortSignal.timeout(20000),
      });
    } catch (error) {
      if (error?.name === 'TimeoutError' || error?.name === 'AbortError') throw new Error(provider + ' hat nicht rechtzeitig geantwortet.');
      throw new Error(provider + ' ist gerade nicht erreichbar.');
    }
    if (response.status === 404) return { notFound: true };
    if (response.status === 401 || response.status === 403) throw new Error(provider + ' hat den API-Schlüssel oder den Zugriff abgelehnt.');
    if (response.status === 429) throw new Error(provider + ': API-Limit erreicht. Bitte später erneut versuchen.');
    if (!response.ok) throw new Error(provider + ' antwortet mit HTTP ' + response.status + '.');
    try { return await response.json(); } catch { throw new Error(provider + ' hat keine gültige JSON-Antwort geliefert.'); }
  }

  async _settled(label, work) {
    try { return await work(); }
    catch (error) { return { provider: label, error: error?.message || 'Abfrage fehlgeschlagen.' }; }
  }

  async _lookupMalwareBazaar(hash, authKey) {
    const body = new URLSearchParams({ query: 'get_info', hash });
    const payload = await this._requestJson('https://mb-api.abuse.ch/api/v1/', {
      method: 'POST',
      headers: { 'Auth-Key': authKey, 'content-type': 'application/x-www-form-urlencoded' },
      body,
    }, 'MalwareBazaar');
    const first = Array.isArray(payload?.data) ? payload.data[0] : null;
    return {
      provider: 'MalwareBazaar',
      found: payload?.query_status === 'ok' && Boolean(first),
      fileName: String(first?.file_name || '').slice(0, 180),
      fileType: String(first?.file_type || '').slice(0, 80),
      signature: String(first?.signature || '').slice(0, 120),
      firstSeen: String(first?.first_seen || '').slice(0, 40),
      tags: Array.isArray(first?.tags) ? first.tags.slice(0, 12).map(tag => String(tag).slice(0, 60)) : [],
    };
  }

  async _lookupThreatFox(hash, authKey) {
    const payload = await this._requestJson('https://threatfox-api.abuse.ch/api/v1/', {
      method: 'POST',
      headers: { 'Auth-Key': authKey, 'content-type': 'application/json' },
      body: JSON.stringify({ query: 'search_hash', hash }),
    }, 'ThreatFox');
    const items = Array.isArray(payload?.data) ? payload.data : [];
    return {
      provider: 'ThreatFox',
      found: payload?.query_status === 'ok' && items.length > 0,
      indicators: items.slice(0, 10).map(item => ({
        ioc: String(item?.ioc || '').slice(0, 240),
        threatType: String(item?.threat_type_desc || item?.threat_type || '').slice(0, 120),
        malware: String(item?.malware_printable || item?.malware || '').slice(0, 100),
        confidence: Number(item?.confidence_level) || null,
        lastSeen: String(item?.last_seen || '').slice(0, 40),
      })),
    };
  }

  async lookupHash(value) {
    const hash = validateSha256(value);
    const authKey = await this._getKey('abusech');
    if (!authKey) return {
      hash,
      malwareBazaar: { provider: 'MalwareBazaar', skipped: true, reason: 'abuse.ch-API-Key fehlt.' },
      threatFox: { provider: 'ThreatFox', skipped: true, reason: 'abuse.ch-API-Key fehlt.' },
    };
    const [malwareBazaar, threatFox] = await Promise.all([
      this._settled('MalwareBazaar', () => this._lookupMalwareBazaar(hash, authKey)),
      this._settled('ThreatFox', () => this._lookupThreatFox(hash, authKey)),
    ]);
    return { hash, malwareBazaar, threatFox };
  }

  async _lookupUrlhaus(url, authKey) {
    const body = new URLSearchParams({ url });
    const payload = await this._requestJson('https://urlhaus-api.abuse.ch/v1/url/', {
      method: 'POST',
      headers: { 'Auth-Key': authKey, 'content-type': 'application/x-www-form-urlencoded' },
      body,
    }, 'URLhaus');
    return {
      provider: 'URLhaus',
      found: payload?.query_status === 'ok',
      urlStatus: String(payload?.url_status || '').slice(0, 40),
      threat: String(payload?.threat || '').slice(0, 100),
      dateAdded: String(payload?.date_added || '').slice(0, 40),
      tags: Array.isArray(payload?.tags) ? payload.tags.slice(0, 12).map(tag => String(tag).slice(0, 60)) : [],
      reference: String(payload?.urlhaus_reference || '').slice(0, 300),
    };
  }

  async _lookupSafeBrowsing(url, apiKey) {
    const endpoint = new URL('https://safebrowsing.googleapis.com/v4/threatMatches:find');
    endpoint.searchParams.set('key', apiKey);
    const payload = await this._requestJson(endpoint.toString(), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        client: { clientId: 'tasse-ai', clientVersion: '0.5.2' },
        threatInfo: {
          threatTypes: ['MALWARE', 'SOCIAL_ENGINEERING', 'UNWANTED_SOFTWARE', 'POTENTIALLY_HARMFUL_APPLICATION'],
          platformTypes: ['ANY_PLATFORM'],
          threatEntryTypes: ['URL'],
          threatEntries: [{ url }],
        },
      }),
    }, 'Google Safe Browsing');
    const matches = Array.isArray(payload?.matches) ? payload.matches : [];
    return {
      provider: 'Google Safe Browsing',
      found: matches.length > 0,
      matches: matches.slice(0, 10).map(match => ({
        threatType: String(match?.threatType || '').slice(0, 80),
        platformType: String(match?.platformType || '').slice(0, 80),
        cacheDuration: String(match?.cacheDuration || '').slice(0, 60),
      })),
    };
  }

  async checkUrl(value) {
    const url = normalizeUrl(value);
    const [authKey, safeBrowsingKey] = await Promise.all([this._getKey('abusech'), this._getKey('safeBrowsing')]);
    const [urlhaus, safeBrowsing] = await Promise.all([
      authKey ? this._settled('URLhaus', () => this._lookupUrlhaus(url, authKey))
        : Promise.resolve({ provider: 'URLhaus', skipped: true, reason: 'abuse.ch-API-Key fehlt.' }),
      safeBrowsingKey ? this._settled('Google Safe Browsing', () => this._lookupSafeBrowsing(url, safeBrowsingKey))
        : Promise.resolve({ provider: 'Google Safe Browsing', skipped: true, reason: 'Google-Safe-Browsing-Key fehlt.' }),
    ]);
    return { url, urlhaus, safeBrowsing };
  }

  async submitUrlscan(value, visibility = 'private') {
    const url = normalizeUrl(value);
    if (!['private', 'unlisted', 'public'].includes(visibility)) throw new Error('Die urlscan-Sichtbarkeit ist ungültig.');
    const apiKey = await this._getKey('urlscan');
    if (!apiKey) throw new Error('Bitte zuerst einen urlscan.io-API-Key speichern.');
    const payload = await this._requestJson('https://urlscan.io/api/v1/scan/', {
      method: 'POST',
      headers: { 'API-Key': apiKey, 'content-type': 'application/json' },
      body: JSON.stringify({ url, visibility }),
    }, 'urlscan.io');
    return {
      provider: 'urlscan.io',
      scanId: String(payload?.uuid || '').slice(0, 100),
      visibility,
      resultUrl: String(payload?.result || '').slice(0, 500),
      apiUrl: String(payload?.api || '').slice(0, 500),
    };
  }

  async queryOsvPackage(input = {}) {
    const ecosystem = String(input.ecosystem || '').trim();
    const name = String(input.name || '').trim();
    const version = String(input.version || '').trim();
    if (!ECOSYSTEMS.has(ecosystem) || !/^[A-Za-z0-9@._+:/-]{1,200}$/.test(name)
      || !/^[A-Za-z0-9._+:-]{1,120}$/.test(version)) {
      throw new Error('Paketname, Version oder Ecosystem ist ungültig.');
    }
    const payload = await this._requestJson('https://api.osv.dev/v1/query', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ package: { name, ecosystem }, version }),
    }, 'OSV.dev');
    const vulns = Array.isArray(payload?.vulns) ? payload.vulns : [];
    return {
      provider: 'OSV.dev', ecosystem, name, version, count: vulns.length,
      vulnerabilities: vulns.slice(0, 30).map(vulnerability => ({
        id: String(vulnerability?.id || '').slice(0, 80),
        summary: String(vulnerability?.summary || vulnerability?.details || '').slice(0, 240),
        modified: String(vulnerability?.modified || '').slice(0, 40),
        aliases: Array.isArray(vulnerability?.aliases) ? vulnerability.aliases.slice(0, 6).map(alias => String(alias).slice(0, 60)) : [],
      })),
    };
  }

  async queryScorecard(value) {
    const repository = normalizeGithubRepo(value);
    const payload = await this._requestJson('https://api.scorecard.dev/projects/' + repository, { method: 'GET' }, 'OpenSSF Scorecard');
    if (payload?.notFound) return { provider: 'OpenSSF Scorecard', repository, found: false };
    return {
      provider: 'OpenSSF Scorecard', repository, found: true,
      score: Number.isFinite(Number(payload?.score)) ? Number(payload.score) : null,
      date: String(payload?.date || '').slice(0, 40),
      checks: Array.isArray(payload?.checks) ? payload.checks.slice(0, 40).map(check => ({
        name: String(check?.name || '').slice(0, 100),
        score: Number.isFinite(Number(check?.score)) ? Number(check.score) : null,
        reason: String(check?.reason || '').slice(0, 220),
      })) : [],
    };
  }
}

module.exports = { ThreatIntelService, validateSha256, normalizeUrl, normalizeGithubRepo, ECOSYSTEMS };
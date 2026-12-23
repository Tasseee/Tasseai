'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { ThreatIntelService, normalizeUrl, normalizeGithubRepo } = require('../electron/threat-intel.cjs');

async function createService(fetchImpl) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-threat-intel-'));
  const safeStorage = {
    isEncryptionAvailable: () => true,
    encryptString: value => Buffer.from('encrypted:' + value, 'utf8'),
    decryptString: value => {
      const text = value.toString('utf8');
      if (!text.startsWith('encrypted:')) throw new Error('bad key');
      return text.slice('encrypted:'.length);
    },
  };
  return { root, service: new ThreatIntelService({ userDataPath: root, safeStorage, fetchImpl }) };
}

test('stores API keys encrypted and only exposes configured flags', async () => {
  const { root, service } = await createService(async () => ({ ok: true, json: async () => ({}) }));
  try {
    await service.setKey('abusech', 'test-abusech-key-123456');
    await service.setKey('safeBrowsing', 'test-google-safe-browsing-key-123456');
    assert.equal(await fs.readFile(path.join(root, 'abusech-auth-key.enc'), 'utf8'), 'encrypted:test-abusech-key-123456');
    assert.deepEqual(await service.status(), {
      keys: { abusech: true, safeBrowsing: true, urlscan: false },
      secureStorageAvailable: true,
    });
    await service.removeKey('abusech');
    assert.equal((await service.status()).keys.abusech, false);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('looks up SHA-256 with MalwareBazaar and ThreatFox without uploading a file', async () => {
  const seen = [];
  const { root, service } = await createService(async (url, options) => {
    seen.push({ url: String(url), options });
    if (String(url).includes('mb-api.abuse.ch')) {
      return { ok: true, status: 200, json: async () => ({ query_status: 'ok', data: [{ file_name: 'sample.exe', file_type: 'exe', signature: 'Test family', tags: ['test'] }] }) };
    }
    return { ok: true, status: 200, json: async () => ({ query_status: 'ok', data: [{ ioc: 'bad.example', threat_type_desc: 'Command and control', malware_printable: 'Test family' }] }) };
  });
  try {
    await service.setKey('abusech', 'test-abusech-key-123456');
    const result = await service.lookupHash('a'.repeat(64));
    assert.equal(result.malwareBazaar.found, true);
    assert.equal(result.malwareBazaar.fileName, 'sample.exe');
    assert.equal(result.threatFox.found, true);
    assert.equal(seen.length, 2);
    assert.ok(seen.every(item => item.options.headers['Auth-Key'] === 'test-abusech-key-123456'));
    assert.ok(seen.every(item => item.options.method === 'POST'));
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('checks a URL with URLhaus and Google Safe Browsing', async () => {
  const seen = [];
  const { root, service } = await createService(async (url, options) => {
    seen.push({ url: String(url), options });
    if (String(url).includes('urlhaus-api')) {
      return { ok: true, status: 200, json: async () => ({ query_status: 'ok', url_status: 'online', threat: 'malware_download', tags: ['test'] }) };
    }
    return { ok: true, status: 200, json: async () => ({ matches: [{ threatType: 'MALWARE' }] }) };
  });
  try {
    await service.setKey('abusech', 'test-abusech-key-123456');
    await service.setKey('safeBrowsing', 'test-google-safe-browsing-key-123456');
    const result = await service.checkUrl('https://example.test/download#local-fragment');
    assert.equal(result.url, 'https://example.test/download');
    assert.equal(result.urlhaus.found, true);
    assert.equal(result.safeBrowsing.found, true);
    assert.equal(seen.length, 2);
    assert.ok(seen.some(item => item.url.includes('threatMatches:find')));
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('submits urlscan requests as private by default and validates visibility', async () => {
  let payload;
  const { root, service } = await createService(async (url, options) => {
    payload = JSON.parse(options.body);
    return { ok: true, status: 200, json: async () => ({ uuid: 'scan-123', result: 'https://urlscan.io/result/scan-123/' }) };
  });
  try {
    await service.setKey('urlscan', 'test-urlscan-key-123456');
    const result = await service.submitUrlscan('https://example.test');
    assert.equal(payload.visibility, 'private');
    assert.equal(result.visibility, 'private');
    await assert.rejects(() => service.submitUrlscan('https://example.test', 'invalid'), /Sichtbarkeit/);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('queries OSV.dev and OpenSSF Scorecard', async () => {
  const requested = [];
  const { root, service } = await createService(async (url, options) => {
    requested.push({ url: String(url), options });
    if (String(url).includes('api.osv.dev')) {
      return { ok: true, status: 200, json: async () => ({ vulns: [{ id: 'GHSA-test', summary: 'Example vulnerability' }] }) };
    }
    return { ok: true, status: 200, json: async () => ({ score: 8.7, date: '2026-12-01', checks: [{ name: 'Binary-Artifacts', score: 10, reason: 'No binary artifacts found' }] }) };
  });
  try {
    const osv = await service.queryOsvPackage({ ecosystem: 'npm', name: 'react', version: '19.0.0' });
    assert.equal(osv.count, 1);
    assert.equal(osv.vulnerabilities[0].id, 'GHSA-test');
    const scorecard = await service.queryScorecard('https://github.com/ossf/scorecard');
    assert.equal(scorecard.score, 8.7);
    assert.equal(scorecard.repository, 'github.com/ossf/scorecard');
    assert.equal(requested.length, 2);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('rejects unsafe URLs, unsupported repositories, hashes, and packages', async () => {
  const { root, service } = await createService(async () => { throw new Error('network must not be used'); });
  try {
    await assert.rejects(() => service.lookupHash('bad-hash'), /SHA-256/);
    await assert.rejects(() => service.checkUrl('file:///etc/passwd'), /HTTP/);
    await assert.rejects(() => service.checkUrl('https://user:pass@example.com'), /Zugangsdaten/);
    await assert.rejects(() => service.queryScorecard('https://example.com/owner/repo'), /GitHub/);
    await assert.rejects(() => service.queryOsvPackage({ ecosystem: 'unknown', name: 'react', version: '1' }), /ungültig/);
    assert.equal(normalizeUrl('https://example.com/x#fragment'), 'https://example.com/x');
    assert.equal(normalizeGithubRepo('github.com/ossf/scorecard'), 'github.com/ossf/scorecard');
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
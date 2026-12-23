'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { VirusTotalService, MAX_UPLOAD_BYTES } = require('../electron/virustotal.cjs');

async function createService(fetchImpl) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-vt-'));
  const safeStorage = {
    isEncryptionAvailable: () => true,
    encryptString: value => Buffer.from('encrypted:' + value, 'utf8'),
    decryptString: value => {
      const text = value.toString('utf8');
      if (!text.startsWith('encrypted:')) throw new Error('bad key');
      return text.slice('encrypted:'.length);
    },
  };
  return {
    root,
    service: new VirusTotalService({ userDataPath: root, safeStorage, fetchImpl }),
  };
}

test('stores API keys encrypted and never returns the secret in status', async () => {
  const { root, service } = await createService(async () => ({ ok: true, json: async () => ({}) }));
  try {
    const key = 'example-virus-total-community-key-123456';
    await service.setApiKey(key);
    const stored = await fs.readFile(path.join(root, 'virustotal-api-key.enc'), 'utf8');
    assert.equal(stored, 'encrypted:' + key);
    assert.deepEqual(await service.status(), {
      keyConfigured: true,
      secureStorageAvailable: true,
      maxUploadBytes: MAX_UPLOAD_BYTES,
      uploadLimitLabel: '32 MB',
    });
    await service.removeApiKey();
    assert.equal((await service.status()).keyConfigured, false);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('looks up a SHA-256 hash and returns a compact detection summary', async () => {
  let requested = '';
  const { root, service } = await createService(async (url, options) => {
    requested = String(url);
    assert.equal(options.headers['x-apikey'], 'example-virus-total-community-key-123456');
    return {
      ok: true, status: 200,
      json: async () => ({ data: { attributes: {
        meaningful_name: 'demo.exe',
        size: 1234,
        last_analysis_date: 1700000000,
        last_analysis_stats: { malicious: 2, suspicious: 1, undetected: 50, harmless: 4 },
      } } }),
    };
  });
  try {
    await service.setApiKey('example-virus-total-community-key-123456');
    const hash = 'a'.repeat(64);
    const result = await service.lookupHash(hash);
    assert.match(requested, new RegExp('/files/' + hash));
    assert.equal(result.found, true);
    assert.deepEqual(result.stats, {
      malicious: 2, suspicious: 1, undetected: 50, harmless: 4,
      timeout: 0, confirmedTimeout: 0, failure: 0, typeUnsupported: 0,
    });
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('hash lookup reports a missing file without uploading it', async () => {
  const { root, service } = await createService(async () => ({ ok: false, status: 404 }));
  try {
    await service.setApiKey('example-virus-total-community-key-123456');
    assert.deepEqual(await service.lookupHash('b'.repeat(64)), { found: false, sha256: 'b'.repeat(64) });
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('uploads only a provided small byte buffer and returns the analysis id', async () => {
  const bytes = Buffer.from('safe test file');
  const expectedHash = crypto.createHash('sha256').update(bytes).digest('hex');
  let uploadedName = '';
  const { root, service } = await createService(async (url, options) => {
    const form = options.body;
    const file = form.get('file');
    uploadedName = file.name;
    return { ok: true, status: 200, json: async () => ({ data: { id: 'analysis-id:123456789' } }) };
  });
  try {
    await service.setApiKey('example-virus-total-community-key-123456');
    const result = await service.uploadFile({ fileName: '../demo.exe', mimeType: 'application/x-msdownload', bytes: new Uint8Array(bytes) });
    assert.equal(result.sha256, expectedHash);
    assert.equal(result.analysisId, 'analysis-id:123456789');
    assert.equal(uploadedName, 'demo.exe');
    await assert.rejects(() => service.uploadFile({ fileName: 'huge.bin', bytes: new Uint8Array(MAX_UPLOAD_BYTES + 1) }), /32 MB/);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('rejects invalid hashes and upload analysis identifiers', async () => {
  const { root, service } = await createService(async () => ({ ok: true, status: 200, json: async () => ({ data: { id: 'bad id' } }) }));
  try {
    await service.setApiKey('example-virus-total-community-key-123456');
    await assert.rejects(() => service.lookupHash('not-a-hash'), /ungültig/);
    await assert.rejects(() => service.uploadFile({ fileName: 'demo.bin', bytes: new Uint8Array([1, 2, 3]) }), /Analyse-ID/);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

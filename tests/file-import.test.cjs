'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { readChatFile } = require('../electron/file-import.cjs');

test('importiert Textdateien samt Inhalt', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-import-'));
  try {
    const file = path.join(dir, 'notiz.md');
    await fs.writeFile(file, '# Hallo Tasse', 'utf8');
    const result = await readChatFile(file);
    assert.equal(result.kind, 'text');
    assert.equal(result.content, '# Hallo Tasse');
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
test('importiert Bilder als begrenzte Base64-Anhänge', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-import-image-'));
  try {
    const file = path.join(dir, 'bild.png');
    await fs.writeFile(file, Buffer.from([137,80,78,71,13,10,26,10]));
    const result = await readChatFile(file);
    assert.equal(result.kind, 'image');
    assert.equal(result.mimeType, 'image/png');
    assert.equal(Buffer.from(result.base64, 'base64').length, 8);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
test('importiert unbekannte Endungen als Referenz und liest Secret-Dateien nicht ein', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-import-other-'));
  try {
    const binary = path.join(dir, 'archive.7z');
    const secret = path.join(dir, '.env');
    await fs.writeFile(binary, Buffer.from([0,1,2,3]));
    await fs.writeFile(secret, 'API_KEY=not-for-model');
    const generic = await readChatFile(binary);
    const protectedFile = await readChatFile(secret);
    assert.equal(generic.kind, 'file');
    assert.equal(protectedFile.kind, 'file');
    assert.equal('content' in protectedFile, false);
    assert.match(protectedFile.note, /Sicherheitsgründen/);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

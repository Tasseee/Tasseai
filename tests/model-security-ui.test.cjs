'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

test('model explorer is wired through the isolated preload bridge', () => {
  const preload = fs.readFileSync(path.join(root, 'electron', 'preload.cjs'), 'utf8');
  const main = fs.readFileSync(path.join(root, 'electron', 'main.cjs'), 'utf8');
  const settings = fs.readFileSync(path.join(root, 'src', 'views', 'SettingsView.jsx'), 'utf8');

  assert.match(preload, /searchModelCatalog:\s*\(query\)\s*=>\s*ipcRenderer\.invoke\('tasse:model:search-catalog'/);
  assert.match(main, /handle\('tasse:model:search-catalog'/);
  assert.match(settings, /window\.tasse\.searchModelCatalog/);
  assert.match(settings, /value="coding"/);
  assert.match(settings, /value="size-small"/);
  assert.match(settings, /value="size-large"/);
  assert.match(settings, /value="speed"/);
  assert.match(settings, /benchmarkHistory/);
});

test('VirusTotal scanner requires deliberate hash consent and separate upload consent', () => {
  const preload = fs.readFileSync(path.join(root, 'electron', 'preload.cjs'), 'utf8');
  const main = fs.readFileSync(path.join(root, 'electron', 'main.cjs'), 'utf8');
  const settings = fs.readFileSync(path.join(root, 'src', 'views', 'SettingsView.jsx'), 'utf8');
  const scanner = fs.readFileSync(path.join(root, 'electron', 'virustotal.cjs'), 'utf8');

  assert.match(preload, /lookupVirusTotal/);
  assert.match(preload, /uploadVirusTotalFile/);
  assert.match(main, /handle\('tasse:virustotal:lookup'/);
  assert.match(main, /handle\('tasse:virustotal:upload'/);
  assert.match(settings, /onDrop=/);
  assert.match(settings, /securityHashConsent/);
  assert.match(settings, /securityUploadConsent/);
  assert.match(settings, /window\.crypto\?\.subtle/);
  assert.match(scanner, /MAX_UPLOAD_BYTES = 32 \* 1024 \* 1024/);
  assert.match(scanner, /encryptString/);
  assert.match(settings, /kein Ersatz für Windows Defender/);
});

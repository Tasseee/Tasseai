'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {
  ALLOWED_EXTENSIONS, safeArtifactStem, validateArtifactInput, saveAssistantArtifact,
} = require('../electron/artifacts.cjs');

test('safeArtifactStem strips paths, invalid characters and Windows reserved names', () => {
  assert.equal(safeArtifactStem('../my:page.html'), 'my-page');
  assert.equal(safeArtifactStem('CON'), 'datei-CON');
  assert.equal(safeArtifactStem('   '), 'tasse-ai-datei');
});

test('validateArtifactInput accepts supported source formats and bounds file size', () => {
  const result = validateArtifactInput({ fileName: 'index.html', extension: 'html', content: '<h1>Hello</h1>' });
  assert.equal(result.fileName, 'index.html');
  assert.equal(result.extension, 'html');
  assert.equal(result.content, '<h1>Hello</h1>');
  assert.ok(ALLOWED_EXTENSIONS.has('html'));
  assert.throws(() => validateArtifactInput({ fileName: 'bad.exe', extension: 'exe', content: 'no' }), /nicht freigegeben/);
  assert.throws(() => validateArtifactInput({ fileName: 'large.txt', extension: 'txt', content: 'x'.repeat(2 * 1024 * 1024 + 1) }), /2 MB/);
});

test('saveAssistantArtifact opens a save dialog and writes the selected file', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-ai-artifact-'));
  try {
    let dialogOptions;
    const dialog = {
      async showSaveDialog(_window, options) {
        dialogOptions = options;
        return { canceled: false, filePath: path.join(directory, 'index.html') };
      },
    };
    const saved = await saveAssistantArtifact({
      fileName: '../../index.html',
      extension: 'html',
      content: '<!doctype html><title>Tasse AI</title>',
    }, dialog, null, directory);
    assert.equal(saved.fileName, 'index.html');
    assert.equal(await fs.readFile(saved.filePath, 'utf8'), '<!doctype html><title>Tasse AI</title>');
    assert.equal(dialogOptions.defaultPath, path.join(directory, 'index.html'));
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

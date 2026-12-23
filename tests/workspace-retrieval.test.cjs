'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { WorkspaceService } = require('../electron/services.cjs');

test('workspace retrieval ranks relevant local code and returns surrounding line context', async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-retrieval-'));
  const root = path.join(temp, 'project');
  await fs.mkdir(path.join(root, 'src', 'auth'), { recursive: true });
  await fs.mkdir(path.join(root, 'docs'), { recursive: true });
  try {
    await fs.writeFile(path.join(root, 'src', 'auth', 'session.js'), [
      '// Session and token helpers',
      'export function createLoginSession(user) {',
      '  return refreshSessionToken(user.id);',
      '}',
    ].join('\n'));
    await fs.writeFile(path.join(root, 'docs', 'overview.md'), '# Project overview\nA small desktop app.\n');
    await fs.writeFile(path.join(root, '.env'), 'API_TOKEN=must-not-be-scanned\n');
    const service = new WorkspaceService();
    const workspace = await service.register(root);
    const result = await service.search(workspace.id, 'login refresh session token', { maxResults: 5, maxFiles: 50 });
    assert.equal(result.ranking, 'token-coverage+path+phrase');
    assert.ok(result.matches.length >= 1);
    assert.equal(result.matches[0].relativePath, 'src/auth/session.js');
    assert.ok(result.matches[0].lineStart >= 1);
    assert.ok(result.matches[0].lineEnd >= result.matches[0].lineStart);
    assert.match(result.matches[0].text, /refreshSessionToken/);
    assert.equal(result.matches.some(item => item.relativePath === '.env'), false);
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
});

test('workspace retrieval rejects empty and oversized search text', async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-retrieval-invalid-'));
  try {
    const service = new WorkspaceService();
    const workspace = await service.register(temp);
    await assert.rejects(() => service.search(workspace.id, '  '), /Suchbegriff/);
    await assert.rejects(() => service.search(workspace.id, 'x'.repeat(241)), /Suchbegriff/);
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
});

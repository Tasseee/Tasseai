'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { WorkspaceService } = require('../electron/services.cjs');

test('symbol search finds declarations before usages across source files', async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-symbol-search-'));
  const root = path.join(temp, 'project');
  await fs.mkdir(path.join(root, 'src', 'auth'), { recursive: true });
  await fs.mkdir(path.join(root, 'src', 'ui'), { recursive: true });
  try {
    await fs.writeFile(path.join(root, 'src', 'auth', 'session.ts'), [
      'export async function refreshSessionToken(userId: string) {',
      '  return userId;',
      '}',
    ].join('\n'));
    await fs.writeFile(path.join(root, 'src', 'ui', 'login.ts'), [
      'import { refreshSessionToken } from "../auth/session";',
      'export const submitLogin = () => refreshSessionToken("user-1");',
    ].join('\n'));
    await fs.writeFile(path.join(root, '.env'), 'refreshSessionToken=private\n');
    const service = new WorkspaceService();
    const workspace = await service.register(root);
    const result = await service.searchSymbols(workspace.id, 'refreshSessionToken');
    assert.equal(result.method, 'identifier-definition-reference-heuristic');
    assert.equal(result.definitionCount, 1);
    assert.ok(result.referenceCount >= 1);
    assert.equal(result.matches[0].kind, 'definition');
    assert.equal(result.matches[0].relativePath, 'src/auth/session.ts');
    assert.equal(result.matches.some(item => item.relativePath === '.env'), false);
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
});

test('symbol search recognizes Python and Go declaration forms', async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-symbol-languages-'));
  try {
    await fs.writeFile(path.join(temp, 'auth.py'), 'class TokenManager:\n    def refresh(self):\n        return True\n');
    await fs.writeFile(path.join(temp, 'session.go'), 'package main\nfunc refreshToken() bool { return true }\n');
    const service = new WorkspaceService();
    const workspace = await service.register(temp);
    const python = await service.searchSymbols(workspace.id, 'TokenManager');
    const go = await service.searchSymbols(workspace.id, 'refreshToken');
    assert.equal(python.definitionCount, 1);
    assert.equal(go.definitionCount, 1);
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
});

test('symbol search rejects arbitrary expressions and limits identifier length', async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-symbol-invalid-'));
  try {
    const service = new WorkspaceService();
    const workspace = await service.register(temp);
    await assert.rejects(() => service.searchSymbols(workspace.id, 'x; rm -rf /'), /gültigen/);
    await assert.rejects(() => service.searchSymbols(workspace.id, 'a'.repeat(121)), /gültigen/);
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
});

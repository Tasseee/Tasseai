'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { PassThrough, Writable } = require('node:stream');
const {
  LANGUAGE_SERVERS,
  LspFrameParser,
  encodeLspFrame,
  normalizeLanguage,
  LspService,
} = require('../electron/lsp.cjs');

test('LSP frame parser handles fragmented and concatenated Content-Length messages', () => {
  const parser = new LspFrameParser();
  const first = encodeLspFrame({ jsonrpc: '2.0', id: 1, result: { capabilities: {} } });
  const second = encodeLspFrame({ jsonrpc: '2.0', method: 'textDocument/publishDiagnostics', params: { diagnostics: [] } });
  assert.deepEqual(parser.push(first.subarray(0, 12)), []);
  assert.deepEqual(parser.push(Buffer.concat([first.subarray(12), second])), [
    { jsonrpc: '2.0', id: 1, result: { capabilities: {} } },
    { jsonrpc: '2.0', method: 'textDocument/publishDiagnostics', params: { diagnostics: [] } },
  ]);
});

test('LSP frame parser rejects missing lengths, invalid JSON and oversized frames', () => {
  const parser = new LspFrameParser();
  assert.throws(() => parser.push(Buffer.from('X-Header: 2\r\n\r\n{}')), /Content-Length/);
  const invalid = Buffer.from('Content-Length: 1\r\n\r\n{');
  assert.throws(() => new LspFrameParser().push(invalid), /ungültiges JSON/);
  assert.throws(() => encodeLspFrame({ jsonrpc: '2.0', text: 'x'.repeat(4 * 1024 * 1024) }), /zu groß/);
});

test('LSP adapter exposes only supported, fixed language server commands', () => {
  assert.equal(normalizeLanguage('typescript'), 'typescript');
  assert.equal(normalizeLanguage('python'), 'python');
  assert.equal(LANGUAGE_SERVERS.go.command, 'gopls');
  assert.equal(LANGUAGE_SERVERS.cpp.command, 'clangd');
  assert.throws(() => normalizeLanguage('../../bin/sh'), /kein LSP-Adapter/);
});

test('LSP service starts a server in the selected workspace and writes framed JSON-RPC messages', async () => {
  const spawned = [];
  let service;
  const fakeSpawn = (command, args, options) => {
    const child = new EventEmitter();
    child.stdin = new Writable({ write(chunk, _encoding, callback) { spawned.push({ command, args, frame: Buffer.from(chunk), options }); callback(); } });
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.kill = () => { child.emit('close', null, 'SIGTERM'); return true; };
    return child;
  };
  const root = process.cwd();
  const workspaceId = 'lsp-test-workspace';
  const workspaces = {
    get: id => {
      assert.equal(id, workspaceId);
      return { root };
    },
    assertRoot: async workspace => workspace.root,
    resolve: async (_id, relativePath) => ({ absolutePath: require('node:path').join(root, relativePath), relativePath, exists: true }),
  };
  service = new LspService(workspaces, () => {}, fakeSpawn);
  const started = await service.start(workspaceId, {
    language: 'typescript',
    name: 'Fake TypeScript LSP',
    command: process.execPath,
    realPath: process.execPath,
    cwd: root,
    local: false,
    isCmd: false,
    args: ['--version'],
  });
  assert.equal(started.language, 'typescript');
  assert.ok(started.rootUri.startsWith('file:'));
  assert.equal(service.send(started.id, { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }), true);
  assert.match(spawned[0].frame.toString('utf8'), /^Content-Length: \d+\r\n\r\n/);
  assert.deepEqual(JSON.parse(spawned[0].frame.toString('utf8').split('\r\n\r\n')[1]), {
    jsonrpc: '2.0', id: 1, method: 'initialize', params: {},
  });
  assert.equal(await service.stop(started.id), true);
  assert.equal(service.servers.size, 0);
});

test('LSP messages are rejected when the server id or JSON-RPC shape is invalid', async () => {
  const service = new LspService({ get: () => ({}) });
  assert.throws(() => service.send('missing', { jsonrpc: '2.0', id: 1 }), /nicht mehr aktiv/);
  assert.throws(() => encodeLspFrame(null));
});

test('LSP bridge rejects unsupported renderer requests but accepts JSON-RPC responses', async () => {
  const { EventEmitter } = require('node:events');
  const { PassThrough, Writable } = require('node:stream');
  const { LspService } = require('../electron/lsp.cjs');
  const written = [];
  const child = new EventEmitter();
  child.stdin = new Writable({ write(chunk, _encoding, callback) { written.push(Buffer.from(chunk)); callback(); } });
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.kill = () => { child.emit('close', null, 'SIGTERM'); };
  const root = process.cwd();
  const workspaces = { get: () => ({ root }), assertRoot: async item => item.root };
  const service = new LspService(workspaces, () => {}, () => child);
  const started = await service.start('workspace', {
    language: 'typescript', name: 'Test LSP', command: process.execPath,
    realPath: process.execPath, cwd: root, local: false, isCmd: false, args: [],
  });
  assert.throws(() => service.send(started.id, {
    jsonrpc: '2.0', id: 2, method: 'workspace/executeCommand', params: { command: 'arbitrary' },
  }), /nicht freigegeben/);
  assert.equal(service.send(started.id, { jsonrpc: '2.0', id: 3, result: { applied: false } }), true);
  assert.equal(written.length, 1);
  await service.stop(started.id);
});

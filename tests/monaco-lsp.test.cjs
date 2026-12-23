'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const modulePromise = import('../src/utils/monaco-lsp.mjs');

test('LSP document URIs encode each relative path segment under the project root', async () => {
  const { uriForRelativePath, languageForPath } = await modulePromise;
  assert.equal(uriForRelativePath('file:///C:/Projects/My%20Game/', 'src/My File.ts'), 'file:///C:/Projects/My%20Game/src/My%20File.ts');
  assert.equal(languageForPath('src/App.tsx'), 'typescript');
  assert.equal(languageForPath('src/main.py'), 'python');
  assert.equal(languageForPath('src/game.lua'), 'lua');
});

test('Monaco LSP client initializes, opens documents and synchronizes edits using JSON-RPC', async () => {
  const { MonacoLspClient } = await modulePromise;
  const sent = [];
  let eventHandler;
  const tasse = {
    onLanguageServerEvent(callback) { eventHandler = callback; return () => { eventHandler = null; }; },
    async startLanguageServer() { return { id: 'server-1', name: 'Test LSP', language: 'typescript', rootUri: 'file:///project/' }; },
    async sendLanguageServerMessage(id, message) {
      assert.equal(id, 'server-1');
      sent.push(message);
      if (message.method === 'initialize') eventHandler({ type: 'message', serverId: id, message: { jsonrpc: '2.0', id: message.id, result: { capabilities: {} } } });
      if (message.method === 'shutdown') eventHandler({ type: 'message', serverId: id, message: { jsonrpc: '2.0', id: message.id, result: null } });
    },
    async readFile() { return { content: 'export const value = 1;' }; },
    async stopLanguageServer() { return true; },
  };
  const editorModel = { uri: { toString: () => 'inmemory://editor/1' }, isDisposed: () => false };
  const editor = { getModel: () => editorModel };
  class Range {
    constructor(startLineNumber, startColumn, endLineNumber, endColumn) {
      Object.assign(this, { startLineNumber, startColumn, endLineNumber, endColumn });
    }
  }
  const monaco = {
    Range,
    MarkerSeverity: { Error: 8, Warning: 4, Info: 2, Hint: 1 },
    languages: {
      CompletionItemKind: { Text: 0 },
      CompletionItemInsertTextRule: { None: 0, InsertAsSnippet: 4 },
      registerCompletionItemProvider: () => ({ dispose() {} }),
      registerDefinitionProvider: () => ({ dispose() {} }),
      registerHoverProvider: () => ({ dispose() {} }),
    },
    editor: {
      setModelMarkers() {},
      getModel() { return null; },
      createModel() { return {}; },
    },
    Uri: { parse: value => ({ toString: () => value }) },
  };
  const statuses = [];
  const client = new MonacoLspClient(tasse, monaco, editor, { onStatus: value => statuses.push(value) });
  await client.start('workspace-1', 'typescript');
  await client.openDocument('src/index.ts', 'export const value = 1;');
  await client.changeDocument('export const value = 2;');
  assert.ok(sent.some(message => message.method === 'initialize'));
  assert.ok(sent.some(message => message.method === 'initialized'));
  assert.ok(sent.some(message => message.method === 'textDocument/didOpen'));
  assert.ok(sent.some(message => message.method === 'textDocument/didChange' && message.params.textDocument.version === 2));
  assert.ok(statuses.includes('Test LSP verbunden'));
  await client.stop();
  assert.ok(sent.some(message => message.method === 'shutdown'));
  assert.equal(client.serverId, '');
});

test('server workspace edit requests are explicitly rejected rather than writing project files', async () => {
  const { MonacoLspClient } = await modulePromise;
  let eventHandler;
  const sent = [];
  const tasse = {
    onLanguageServerEvent(callback) { eventHandler = callback; return () => {}; },
    async startLanguageServer() { return { id: 'server-2', name: 'Test LSP', language: 'typescript', rootUri: 'file:///project/' }; },
    async sendLanguageServerMessage(id, message) {
      sent.push(message);
      if (message.method === 'initialize') eventHandler({ type: 'message', serverId: id, message: { jsonrpc: '2.0', id: message.id, result: { capabilities: {} } } });
    },
    async stopLanguageServer() { return true; },
  };
  const monaco = { languages: { registerCompletionItemProvider: () => ({ dispose() {} }), registerDefinitionProvider: () => ({ dispose() {} }), registerHoverProvider: () => ({ dispose() {} }) }, editor: { setModelMarkers() {}, getModel: () => null }, Uri: { parse: value => ({ toString: () => value }) } };
  const client = new MonacoLspClient(tasse, monaco, { getModel: () => null });
  await client.start('workspace-1', 'typescript');
  eventHandler({ type: 'message', serverId: 'server-2', message: { jsonrpc: '2.0', id: 44, method: 'workspace/applyEdit', params: { edit: {} } } });
  await Promise.resolve();
  const response = sent.find(item => item.id === 44);
  assert.equal(response.result.applied, false);
  assert.match(response.result.failureReason, /niemals automatisch/);
  await client.stop();
});

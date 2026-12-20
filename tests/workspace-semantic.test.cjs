'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {
  WorkspaceService,
  OllamaService,
  splitEmbeddingChunks,
  cosineSimilarity,
  buildChatOptions,
} = require('../electron/services.cjs');

const vectorFor = text => {
  const value = String(text || '').toLowerCase();
  const vector = Array(96).fill(0);
  if (/renew|sign.?in|authentication|cookie|session/.test(value)) vector[0] = 1;
  else if (/invoice|database|billing|storage/.test(value)) vector[1] = 1;
  else vector[2] = 1;
  return vector;
};

test('embedding chunks preserve file path and exact source line ranges', () => {
  const lines = Array.from({ length: 60 }, (_item, index) => 'Line ' + (index + 1) + ': a short source statement.');
  const content = lines.join('\n');
  const chunks = splitEmbeddingChunks('src/example.js', 'revision-1', content, { maxCharacters: 900, overlap: 120 });
  assert.ok(chunks.length > 1);
  assert.equal(chunks[0].relativePath, 'src/example.js');
  assert.equal(chunks[0].revision, 'revision-1');
  assert.equal(chunks[0].lineStart, 1);
  assert.ok(chunks.every(chunk => chunk.lineEnd >= chunk.lineStart));
  assert.ok(chunks.every(chunk => chunk.text.length <= 900));
});

test('cosine similarity ranks aligned semantic vectors above unrelated vectors', () => {
  const aligned = Array(96).fill(0);
  const unrelated = Array(96).fill(0);
  aligned[0] = 1;
  unrelated[1] = 1;
  assert.equal(cosineSimilarity(aligned, aligned), 1);
  assert.equal(cosineSimilarity(aligned, unrelated), 0);
  assert.equal(cosineSimilarity([1, 2], [1]), -1);
});

test('hybrid search finds relevant project code without exact query words and caches unchanged embeddings', async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-semantic-'));
  const root = path.join(temp, 'project');
  await fs.mkdir(path.join(root, 'src', 'auth'), { recursive: true });
  await fs.mkdir(path.join(root, 'src', 'billing'), { recursive: true });
  try {
    await fs.writeFile(path.join(root, 'src', 'auth', 'session.js'),
      'export function createAuthenticationCookie(account) {\n  return cookieJar.issue(account.id);\n}\n');
    await fs.writeFile(path.join(root, 'src', 'billing', 'invoices.js'),
      'export const databaseInvoiceArchive = storage.loadBillingRecords();\n');
    const workspaces = new WorkspaceService();
    const workspace = await workspaces.register(root);
    const ollama = new OllamaService();
    let embedRequests = 0;
    ollama.health = async () => ({
      ok: true,
      models: [{ name: 'embeddinggemma-2:270m', size: 304 * 1024 * 1024 }],
    });
    ollama.request = async (_endpoint, body) => {
      embedRequests += 1;
      return new Response(JSON.stringify({ embeddings: body.input.map(vectorFor) }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    const first = await ollama.searchWorkspace(workspaces, workspace.id, 'How can I renew my sign-in?', { maxResults: 4, maxFiles: 50 });
    assert.equal(first.method, 'hybrid-semantic');
    assert.equal(first.embeddingModel, 'embeddinggemma-2:270m');
    assert.equal(first.matches[0].relativePath, 'src/auth/session.js');
    assert.ok(first.matches[0].semanticScore > 0.9);
    const firstRequests = embedRequests;
    const second = await ollama.searchWorkspace(workspaces, workspace.id, 'renew session', { maxResults: 4, maxFiles: 50 });
    assert.equal(second.method, 'hybrid-semantic');
    assert.equal(embedRequests, firstRequests + 1, 'unchanged files should reuse cached vectors and embed only the query');
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
});

test('hybrid search falls back to lexical retrieval when no local embedding model is installed', async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-semantic-fallback-'));
  try {
    const file = path.join(temp, 'session.js');
    await fs.writeFile(file, 'export function refreshSessionToken() { return true; }\n');
    const workspaces = new WorkspaceService();
    const workspace = await workspaces.register(temp);
    const ollama = new OllamaService();
    let requests = 0;
    ollama.health = async () => ({ ok: true, models: [] });
    ollama.request = async () => { requests += 1; throw new Error('Should not call embed API.'); };
    const result = await ollama.searchWorkspace(workspaces, workspace.id, 'refresh session token', { maxFiles: 10 });
    assert.equal(result.method, 'lexical-fallback');
    assert.equal(result.semanticAvailable, false);
    assert.ok(result.matches.length > 0);
    assert.equal(requests, 0);
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
});

test('structured model outputs can use the full Qwen3.8 context ceiling', () => {
  const options = buildChatOptions({ contextLength: 262144, mode: 'think' });
  assert.equal(options.num_ctx, 262144);
});

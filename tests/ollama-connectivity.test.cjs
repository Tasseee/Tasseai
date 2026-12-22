'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { OllamaService } = require('../electron/services.cjs');

const originalFetch = global.fetch;
test.afterEach(() => { global.fetch = originalFetch; });

test('Ollama model inspection confirms an installed local text model', async () => {
  global.fetch = async url => {
    assert.equal(String(url), 'http://127.0.0.1:11434/api/tags');
    return new Response(JSON.stringify({ models: [{ name: 'qwen3:4b', size: 1234 }] }), { status: 200 });
  };
  const result = await new OllamaService().inspectModel('qwen3:4b');
  assert.equal(result.ok, true); assert.equal(result.reachable, true); assert.equal(result.installed, true);
  assert.equal(result.model, 'qwen3:4b');
});

test('Ollama model inspection distinguishes a missing model from an offline service', async () => {
  global.fetch = async () => new Response(JSON.stringify({ models: [{ name: 'llama3:8b' }] }), { status: 200 });
  const missing = await new OllamaService().inspectModel('qwen3:4b');
  assert.equal(missing.reachable, true); assert.equal(missing.installed, false);
  assert.match(missing.message, /nicht installiert/); assert.match(missing.message, /llama3:8b/);
  global.fetch = async () => { throw Object.assign(new Error('fetch failed'), { cause: { code: 'ECONNREFUSED' } }); };
  const offline = await new OllamaService().inspectModel('qwen3:4b');
  assert.equal(offline.reachable, false); assert.equal(offline.installed, false);
  assert.match(offline.message, /ECONNREFUSED/);
});

test('Ollama request explains a disconnected endpoint and preserves cancellation', async () => {
  global.fetch = async (_url, options = {}) => {
    if (options.signal?.aborted) throw new DOMException('Abgebrochen', 'AbortError');
    throw Object.assign(new Error('fetch failed'), { cause: { code: 'ECONNREFUSED' } });
  };
  const service = new OllamaService();
  await assert.rejects(
    service.request('/api/chat', {}, new AbortController().signal),
    error => error.message.includes('127.0.0.1:11434') && error.message.includes('ECONNREFUSED'),
  );
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(service.request('/api/chat', {}, controller.signal), error => error.name === 'AbortError');
});

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { OllamaService } = require('../electron/services.cjs');

const inferencePromise = import('../src/utils/inference-performance.mjs');

test('speed profile switches default Q8 chat to Q4 when available and caps context at 8K', async () => {
  const { resolveChatInference } = await inferencePromise;
  const result = resolveChatInference({
    profile: 'speed',
    selectedModel: 'qwen3.8:27b-q8_0',
    installedModels: ['qwen3.8:27b-q8_0', 'qwen3.8:27b'],
    contextLength: 32768,
  });
  assert.equal(result.model, 'qwen3.8:27b');
  assert.equal(result.contextLength, 8192);
  assert.equal(result.switchedToQ4, true);
  assert.equal(result.contextLimited, true);
});

test('speed profile never swaps an image request away from its selected vision model', async () => {
  const { resolveChatInference } = await inferencePromise;
  const result = resolveChatInference({
    profile: 'speed',
    selectedModel: 'qwen2.5vl:7b',
    installedModels: ['qwen2.5vl:7b', 'qwen3.8:27b'],
    hasImages: true,
    contextLength: 32768,
  });
  assert.equal(result.model, 'qwen2.5vl:7b');
  assert.equal(result.contextLength, 8192);
  assert.equal(result.switchedToQ4, false);
});

test('balanced inference preserves the selected model and configured context', async () => {
  const { resolveChatInference } = await inferencePromise;
  const result = resolveChatInference({
    profile: 'balanced',
    selectedModel: 'qwen3.8:27b-q8_0',
    installedModels: ['qwen3.8:27b-q8_0', 'qwen3.8:27b'],
    contextLength: 32768,
  });
  assert.equal(result.model, 'qwen3.8:27b-q8_0');
  assert.equal(result.contextLength, 32768);
  assert.equal(result.contextLimited, false);
});

test('benchmark warms the model, uses fixed 4K context and calculates actual output tokens per second', async () => {
  const ollama = new OllamaService();
  const requests = [];
  ollama.request = async (endpoint, body) => {
    requests.push({ endpoint, body });
    const payload = requests.length === 1
      ? { eval_count: 8, eval_duration: 200000000, load_duration: 2500000000 }
      : { eval_count: 64, eval_duration: 2000000000, prompt_eval_count: 40, prompt_eval_duration: 500000000 };
    return new Response(JSON.stringify(payload), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const result = await ollama.benchmarkModel('qwen3.8:27b');
  assert.equal(requests.length, 2);
  assert.equal(requests[0].body.options.num_predict, 8);
  assert.equal(requests[1].body.options.num_ctx, 4096);
  assert.equal(requests[0].body.keep_alive, '30m');
  assert.equal(result.outputTokens, 64);
  assert.equal(result.outputTokensPerSecond, 32);
  assert.equal(result.promptTokensPerSecond, 80);
  assert.equal(result.warmupLoadDurationMs, 2500);
});

test('runtime status calculates GPU share from Ollama memory reporting', async () => {
  const ollama = new OllamaService();
  const originalFetch = global.fetch;
  global.fetch = async url => {
    assert.ok(String(url).endsWith('/api/ps'));
    return new Response(JSON.stringify({
      models: [{
        name: 'qwen3.8:27b-q8_0',
        size: 300,
        size_vram: 240,
        context_length: 8192,
        expires_at: '2026-12-20T18:00:00Z',
      }],
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  try {
    const result = await ollama.runtimeStatus();
    assert.equal(result.available, true);
    assert.equal(result.models[0].gpuSharePercent, 80);
    assert.equal(result.models[0].processor, '80 % GPU / 20 % CPU');
    assert.equal(result.models[0].contextLength, 8192);
  } finally {
    global.fetch = originalFetch;
  }
});


test('speed profile keeps the selected Q8 model for complex analysis requests', async () => {
  const { resolveChatInference } = await inferencePromise;
  const result = resolveChatInference({
    profile: 'speed',
    selectedModel: 'qwen3.8:27b-q8_0',
    installedModels: ['qwen3.8:27b-q8_0', 'qwen3.8:27b'],
    preferQuality: true,
    contextLength: 32768,
  });
  assert.equal(result.model, 'qwen3.8:27b-q8_0');
  assert.equal(result.switchedToQ4, false);
  assert.equal(result.contextLength, 8192);
});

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

test('benchmark warms the model, uses fixed 2K context and calculates actual output tokens per second', async () => {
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
  assert.equal(requests[1].body.options.num_ctx, 2048);
  assert.equal(requests[0].body.keep_alive, '30s');
  assert.equal(requests[1].body.keep_alive, '0');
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


test('hardware estimates can size common models and safely identify unknown custom tags', async () => {
  const { estimateModelMemoryGiB, estimateAvailableModelMemoryGiB } = await inferencePromise;
  assert.equal(estimateModelMemoryGiB('qwen3.8:27b-q8_0'), 30);
  assert.equal(estimateModelMemoryGiB('qwen3.8:27b'), 18.5);
  assert.equal(estimateModelMemoryGiB('qwen3:4b'), 2.8);
  assert.equal(estimateModelMemoryGiB('dolphin3:8b'), 5.5);
  assert.equal(estimateModelMemoryGiB('custom-local:latest'), null);
  assert.equal(estimateAvailableModelMemoryGiB(null), null);
  assert.equal(estimateAvailableModelMemoryGiB({ ramFreeGiB: 20, gpus: [{ vramFreeGiB: 8 }] }), 20 * 0.72 + 8 * 0.82);
  assert.equal(estimateAvailableModelMemoryGiB({ ramFreeGiB: null, ramGiB: 64, gpus: [{ vramFreeGiB: null, vramGiB: 8 }] }), 64 * 0.7 * 0.72 + 8 * 0.8 * 0.82);
  assert.equal(estimateAvailableModelMemoryGiB({ ramFreeGiB: 0, ramGiB: 64, gpus: [{ vramFreeGiB: 0, vramGiB: 24 }] }), 0);
});

test('automatic chat model selection fits smaller and medium hardware profiles', async () => {
  const { chooseChatModel } = await import('../src/utils/model-selection.mjs');
  const available = ['qwen3.8:27b-q8_0', 'qwen3.8:27b', 'qwen3:14b', 'qwen3:8b', 'qwen3:4b'];
  assert.equal(chooseChatModel(available, '', { ramFreeGiB: 11, gpus: [] }), 'qwen3:8b');
  assert.equal(chooseChatModel(['qwen3:8b', 'qwen3:4b'], '', { ramFreeGiB: 5.5, gpus: [] }), 'qwen3:4b');
  assert.equal(
    chooseChatModel(available, '', { ramFreeGiB: 24, gpus: [{ vramFreeGiB: 8 }] }),
    'qwen3.8:27b',
  );
});

test('automatic coding model selection avoids coder-next when system memory is limited', async () => {
  const { chooseAgentModel } = await import('../src/utils/model-selection.mjs');
  const result = chooseAgentModel('auto', [
    'qwen3-coder-next:latest', 'qwen3-coder:30b', 'qwen2.5-coder:7b', 'qwen3:8b',
  ], { ramFreeGiB: 11, gpus: [] });
  assert.equal(result, 'qwen2.5-coder:7b');
  assert.notEqual(result, 'qwen3-coder-next:latest');
});

test('manual chat and coding model choices are not silently replaced', async () => {
  const { chooseChatModel, chooseAgentModel } = await import('../src/utils/model-selection.mjs');
  const hardware = { ramFreeGiB: 5, gpus: [] };
  assert.equal(chooseChatModel(['qwen3.8:27b-q8_0', 'qwen3:4b'], 'qwen3.8:27b-q8_0', hardware), 'qwen3.8:27b-q8_0');
  assert.equal(chooseAgentModel('qwen3-coder-next:latest', ['qwen3-coder-next:latest', 'qwen2.5-coder:3b'], hardware), 'qwen3-coder-next:latest');
});

test('speed profile picks Q4 when it fits and discloses the model change', async () => {
  const { resolveChatInference } = await inferencePromise;
  const result = resolveChatInference({
    profile: 'speed',
    selectedModel: 'qwen3.8:27b-q8_0',
    installedModels: ['qwen3.8:27b-q8_0', 'qwen3.8:27b'],
    contextLength: 32768,
    hardware: { ramFreeGiB: 24, gpus: [{ vramFreeGiB: 8 }], suggestedContext: 16384 },
  });
  assert.equal(result.model, 'qwen3.8:27b');
  assert.equal(result.switchedToQ4, true);
  assert.equal(result.contextLength, 8192);
  assert.match(result.modelReason, /Q4/);
});

test('speed profile falls back to the smallest compatible installed model when selected model is too large', async () => {
  const { resolveChatInference } = await inferencePromise;
  const result = resolveChatInference({
    profile: 'speed',
    selectedModel: 'qwen3.8:27b-q8_0',
    installedModels: ['qwen3.8:27b-q8_0', 'qwen3.8:27b', 'qwen3:8b', 'qwen3:4b'],
    contextLength: 32768,
    hardware: { ramFreeGiB: 5.5, gpus: [], suggestedContext: 4096 },
  });
  assert.equal(result.model, 'qwen3:4b');
  assert.equal(result.contextLength, 4096);
  assert.equal(result.contextLimited, true);
  assert.match(result.modelReason, /kleineres installiertes Modell/);
});

test('balanced mode preserves the selected model and configured context on smaller hardware', async () => {
  const { resolveChatInference } = await inferencePromise;
  const result = resolveChatInference({
    profile: 'balanced',
    selectedModel: 'qwen3.8:27b-q8_0',
    installedModels: ['qwen3.8:27b-q8_0', 'qwen3:4b'],
    contextLength: 32768,
    hardware: { ramFreeGiB: 5.5, gpus: [], suggestedContext: 4096 },
  });
  assert.equal(result.model, 'qwen3.8:27b-q8_0');
  assert.equal(result.contextLength, 32768);
  assert.equal(result.modelReason, '');
});

test('speed mode does not downgrade image requests or quality-focused reasoning', async () => {
  const { resolveChatInference } = await inferencePromise;
  const common = {
    profile: 'speed',
    selectedModel: 'qwen3.8:27b-q8_0',
    installedModels: ['qwen3.8:27b-q8_0', 'qwen3.8:27b', 'qwen3:4b'],
    contextLength: 16384,
    hardware: { ramFreeGiB: 5, gpus: [], suggestedContext: 4096 },
  };
  assert.equal(resolveChatInference({ ...common, hasImages: true }).model, 'qwen3.8:27b-q8_0');
  assert.equal(resolveChatInference({ ...common, preferQuality: true }).model, 'qwen3.8:27b-q8_0');
});

test('without hardware telemetry speed mode retains the Q8-to-Q4 behavior', async () => {
  const { resolveChatInference } = await inferencePromise;
  const result = resolveChatInference({
    profile: 'speed',
    selectedModel: 'qwen3.8:27b-q8_0',
    installedModels: ['qwen3.8:27b-q8_0', 'qwen3.8:27b'],
    contextLength: 16384,
  });
  assert.equal(result.model, 'qwen3.8:27b');
  assert.equal(result.memoryBudgetGiB, null);
});

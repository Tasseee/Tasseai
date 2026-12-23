'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createOllamaUsage, addOllamaRoundUsage, finalizeOllamaUsage } = require('../electron/ollama-metrics.cjs');

test('Ollama-Messwerte werden nur aus abgeschlossenen Streaming-Runden übernommen', () => {
  const total = createOllamaUsage();
  assert.equal(addOllamaRoundUsage(total, { prompt_eval_count: 99, done: false }), false);
  assert.equal(addOllamaRoundUsage(total, {
    done: true,
    prompt_eval_count: 120,
    eval_count: 48,
    prompt_eval_duration: 2_000_000_000,
    eval_duration: 1_000_000_000,
    load_duration: 300_000_000,
    total_duration: 3_400_000_000,
  }), true);
  assert.deepEqual(finalizeOllamaUsage(total), {
    source: 'ollama',
    promptTokens: 120,
    outputTokens: 48,
    promptDurationNs: 2_000_000_000,
    outputDurationNs: 1_000_000_000,
    loadDurationNs: 300_000_000,
    totalDurationNs: 3_400_000_000,
    rounds: 1,
    promptTokensPerSecond: 60,
    outputTokensPerSecond: 48,
  });
});

test('Werkzeug-Runden werden für tatsächlichen Tokenverbrauch und Durchsatz aggregiert', () => {
  const total = createOllamaUsage();
  addOllamaRoundUsage(total, { done: true, prompt_eval_count: 100, eval_count: 20, prompt_eval_duration: 1_000_000_000, eval_duration: 500_000_000 });
  addOllamaRoundUsage(total, { done: true, prompt_eval_count: 160, eval_count: 30, prompt_eval_duration: 2_000_000_000, eval_duration: 1_000_000_000 });
  const result = finalizeOllamaUsage(total);
  assert.equal(result.promptTokens, 260);
  assert.equal(result.outputTokens, 50);
  assert.equal(result.rounds, 2);
  assert.equal(result.promptTokensPerSecond, 86.7);
  assert.equal(result.outputTokensPerSecond, 33.3);
});

test('Ohne Ollama-Abschlussmetriken wird kein Messwert erfunden', () => {
  assert.equal(finalizeOllamaUsage(createOllamaUsage()), null);
});

test('completeJson reports exact Ollama usage for non-streaming agent calls', async () => {
  const { OllamaService } = require('../electron/services.cjs');
  const service = Object.create(OllamaService.prototype);
  service.request = async () => ({
    json: async () => ({
      done: true,
      prompt_eval_count: 321,
      eval_count: 45,
      prompt_eval_duration: 1_000_000_000,
      eval_duration: 1_500_000_000,
      load_duration: 200_000_000,
      total_duration: 2_800_000_000,
      message: { content: '{"ok":true}' },
    }),
  });
  let reported = null;
  const result = await service.completeJson(
    'qwen3:4b',
    [{ role: 'user', content: 'Test' }],
    4096,
    undefined,
    { type: 'object' },
    { maxTokens: 512, onUsage: usage => { reported = usage; } },
  );
  assert.equal(result, '{"ok":true}');
  assert.equal(reported.source, 'ollama');
  assert.equal(reported.promptTokens, 321);
  assert.equal(reported.outputTokens, 45);
  assert.equal(reported.promptTokensPerSecond, 321);
  assert.equal(reported.outputTokensPerSecond, 30);
  assert.equal(reported.rounds, 1);
});


test('completeJson defaults to the larger chat context and output allowance', async () => {
  const { OllamaService } = require('../electron/services.cjs');
  const service = Object.create(OllamaService.prototype);
  let requestBody = null;
  service.request = async (_url, body) => {
    requestBody = body;
    return { json: async () => ({ done: true, message: { content: '{"ok":true}' } }) };
  };
  await service.completeJson('qwen3:4b', [{ role: 'user', content: 'Test' }], undefined, undefined, { type: 'object' }, {});
  assert.equal(requestBody.options.num_ctx, 8192);
  assert.equal(requestBody.options.num_predict, 8192);
});

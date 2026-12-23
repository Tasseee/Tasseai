'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildChatOptions,
  normalizeJsonResponse,
  modelSupportsThinking,
} = require('../electron/services.cjs');

test('coding chat uses a focused low-randomness inference profile', () => {
  const options = buildChatOptions({ mode: 'coding', contextLength: 16384, maxTokens: 3072 });
  assert.equal(options.num_ctx, 16384);
  assert.equal(options.temperature, 0.12);
  assert.equal(options.top_p, 0.9);
  assert.equal(options.num_predict, 3072);
  const highBudget = buildChatOptions({ mode: 'coding', contextLength: 131072, maxTokens: 32768 });
  assert.equal(highBudget.num_ctx, 131072);
  assert.equal(highBudget.num_predict, 32768);
});

test('thinking and research chat use separate balanced inference profiles', () => {
  assert.equal(buildChatOptions({ mode: 'think' }).temperature, 0.28);
  assert.equal(buildChatOptions({ mode: 'research' }).temperature, 0.2);
  assert.equal(buildChatOptions({ mode: 'security' }).temperature, 0.18);
  assert.equal(buildChatOptions({ mode: 'fast' }).temperature, 0.45);
});

test('explicit inference settings are accepted only inside safe bounds', () => {
  assert.equal(buildChatOptions({ mode: 'coding', temperature: 0.35 }).temperature, 0.35);
  assert.equal(buildChatOptions({ mode: 'coding', temperature: 9 }).temperature, 0.12);
  assert.equal(buildChatOptions({ mode: 'fast', contextLength: 90000 }).num_ctx, 90000);
  assert.equal(buildChatOptions({ mode: 'fast', contextLength: 200000 }).num_ctx, 200000);
  assert.equal(buildChatOptions({ mode: 'fast', maxTokens: 40000 }).num_predict, 40000);
  assert.equal(buildChatOptions({ mode: 'fast', maxTokens: 1 }).num_predict, 256);
});

test('structured model output accepts fenced JSON and text surrounding one JSON object', () => {
  const raw = 'Ergebnis:\n```json\n{"ready":true,"summary":"Fertig"}\n```\nDanke.';
  assert.deepEqual(JSON.parse(normalizeJsonResponse(raw)), { ready: true, summary: 'Fertig' });
});

test('structured JSON extraction respects escaped quotes and braces inside strings', () => {
  const raw = 'Antwort: {"text":"Eine Klammer } und ein Anführungszeichen: \\"","nested":{"ok":true}} Ende';
  assert.deepEqual(JSON.parse(normalizeJsonResponse(raw)), {
    text: 'Eine Klammer } und ein Anführungszeichen: "',
    nested: { ok: true },
  });
});

test('invalid structured responses fail closed', () => {
  assert.equal(normalizeJsonResponse('Ich denke, das Ergebnis ist fertig.'), null);
  assert.equal(normalizeJsonResponse('[1,2,3]'), null);
  assert.equal(normalizeJsonResponse(''), null);
});

test('native thinking is enabled only for supported local model families', () => {
  assert.equal(modelSupportsThinking('qwen3:4b'), true);
  assert.equal(modelSupportsThinking('deepseek-r1:7b'), true);
  assert.equal(modelSupportsThinking('qwen2.5-coder:3b'), false);
});

test('automatic model selection prefers reasoning-capable models for chat and coding', async () => {
  const { chooseChatModel, chooseAgentModel } = await import('../src/utils/model-selection.mjs');
  const installed = ['llava:7b', 'qwen2.5-coder:3b', 'qwen3:4b', 'qwen3:8b'];
  assert.equal(chooseChatModel(installed), 'qwen3:8b');
  assert.equal(chooseAgentModel('auto', installed), 'qwen3:8b');
  assert.equal(chooseAgentModel('qwen2.5-coder:3b', installed), 'qwen2.5-coder:3b');
});

test('automatic selection refuses vision-only models when no text model is installed', async () => {
  const { chooseChatModel, chooseAgentModel } = await import('../src/utils/model-selection.mjs');
  const visionOnly = ['llava:7b', 'qwen2.5vl:3b'];
  assert.equal(chooseChatModel(visionOnly), '');
  assert.equal(chooseAgentModel('auto', visionOnly), '');
});

test('automatic selection falls back to installed usable models and avoids vision-only models', async () => {
  const { chooseChatModel, chooseAgentModel } = await import('../src/utils/model-selection.mjs');
  assert.equal(chooseChatModel(['llava:7b', 'mistral-nemo:12b']), 'mistral-nemo:12b');
  assert.equal(chooseAgentModel('auto', ['llava:7b', 'qwen2.5-coder:3b']), 'qwen2.5-coder:3b');
  assert.equal(chooseAgentModel('auto', ['custom-local:latest']), 'custom-local:latest');
  assert.equal(chooseChatModel([]), '');
});


test('automatic selection prefers newly installed local Qwen coding and reasoning models', async () => {
  const { chooseChatModel, chooseAgentModel } = await import('../src/utils/model-selection.mjs');
  const installed = ['qwen3:8b', 'qwen3.8:27b', 'qwen3-coder:30b', 'qwen3-coder-next:latest', 'qwen2.5vl:3b'];
  assert.equal(chooseChatModel(installed), 'qwen3.8:27b');
  assert.equal(chooseAgentModel('auto', installed), 'qwen3-coder-next:latest');
  assert.equal(chooseAgentModel('qwen3-coder-next:latest', installed), 'qwen3-coder-next:latest');
  assert.equal(chooseAgentModel('qwen2.5vl:3b', installed), '');
});


test('Dolphin 3 can be selected explicitly for chat and the coding agent', async () => {
  const { chooseChatModel, chooseAgentModel } = await import('../src/utils/model-selection.mjs');
  const installed = ['dolphin3:8b'];
  assert.equal(chooseChatModel(installed, 'dolphin3:8b'), 'dolphin3:8b');
  assert.equal(chooseAgentModel('dolphin3:8b', installed), 'dolphin3:8b');
});

test('Dolphin 3 is included in the settings install catalog', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const settings = fs.readFileSync(path.join(__dirname, '..', 'src', 'views', 'SettingsView.jsx'), 'utf8');
  assert.match(settings, /name: 'dolphin3:8b'/);
  assert.match(settings, /ca\. 4,9 GB/);
});

test('chat IPC accepts the full 65,536-token setting exposed in preferences', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const main = fs.readFileSync(path.join(__dirname, '..', 'electron', 'main.cjs'), 'utf8');
  assert.match(main, /Math\.min\(65536, Number\(input\.maxTokens\)/);
});


test('manual benchmark uses a smaller context and releases the model after measurement', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const services = fs.readFileSync(path.join(__dirname, '..', 'electron', 'services.cjs'), 'utf8');
  assert.ok(services.includes("keep_alive: '30s'"));
  assert.ok(services.includes("options: { num_ctx: 2048, num_predict: 8, temperature: 0 }"));
  assert.ok(services.includes("keep_alive: '0'"));
  assert.ok(services.includes("options: { num_ctx: 2048, num_predict: 96, temperature: 0.1, top_p: 0.9 }"));
});

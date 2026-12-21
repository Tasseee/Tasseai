'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { OllamaService } = require('../electron/services.cjs');

const encoder = new TextEncoder();
function ndjsonStream(rows) {
  return new ReadableStream({
    start(controller) {
      for (const row of rows) controller.enqueue(encoder.encode(JSON.stringify(row) + '\n'));
      controller.close();
    },
  });
}
function mockResponse(rows) {
  return { body: ndjsonStream(rows) };
}
const done = {
  done: true,
  prompt_eval_count: 12,
  eval_count: 5,
  prompt_eval_duration: 100000000,
  eval_duration: 500000000,
};

test('normal chat reveals one completed response instead of incremental word-sized deltas', async () => {
  const service = Object.create(OllamaService.prototype);
  service.request = async () => mockResponse([
    { message: { content: 'Die Antwort ' }, done: false },
    { message: { content: 'ist vollständig.' }, done: false },
    { ...done, message: { content: '' } },
  ]);
  const deltas = [];
  const result = await service.chat(
    [{ role: 'user', content: 'Erkläre das.' }],
    { model: 'qwen3:4b', mode: 'think', thinking: true, contextLength: 8192, maxTokens: 512 },
    delta => deltas.push(delta),
  );
  assert.deepEqual(deltas, ['Die Antwort ist vollständig.']);
  assert.equal(result.usage.outputTokens, 5);
});

test('tool-planning text stays hidden and only the final tool-assisted answer is revealed', async () => {
  const service = Object.create(OllamaService.prototype);
  const responses = [
    mockResponse([
      {
        message: {
          content: 'Ich prüfe das zuerst.',
          tool_calls: [{
            index: 0,
            id: 'call-1',
            type: 'function',
            function: { name: 'web_fetch', arguments: { url: 'x' } },
          }],
        },
        done: false,
      },
      { ...done, message: {} },
    ]),
    mockResponse([
      { message: { content: 'Das ist die fertige Antwort.' }, done: false },
      { ...done, message: {} },
    ]),
  ];
  let requests = 0;
  service.request = async () => responses[requests++];
  const deltas = [];
  await service.chatWithTools(
    [{ role: 'user', content: 'Was steht dort?' }],
    { model: 'qwen3:4b', mode: 'fast', thinking: false, contextLength: 8192, maxTokens: 512 },
    delta => deltas.push(delta),
    () => {},
  );
  assert.equal(requests, 2);
  assert.deepEqual(deltas, ['Das ist die fertige Antwort.']);
});

test('a failed stream never reveals a partial response', async () => {
  const service = Object.create(OllamaService.prototype);
  service.request = async () => mockResponse([
    { message: { content: 'Unvollständig' }, done: false },
    { error: 'Testfehler' },
  ]);
  const deltas = [];
  await assert.rejects(() => service.chat(
    [{ role: 'user', content: 'Test' }],
    { model: 'qwen3:4b', mode: 'fast', thinking: false, contextLength: 8192, maxTokens: 512 },
    delta => deltas.push(delta),
  ), /Testfehler/);
  assert.deepEqual(deltas, []);
});


test('cancelling while a response is buffered discards the partial text', async () => {
  const service = Object.create(OllamaService.prototype);
  const controller = new AbortController();
  service.request = async (_endpoint, _body, signal) => ({
    body: new ReadableStream({
      start(streamController) {
        streamController.enqueue(encoder.encode(JSON.stringify({
          message: { content: 'Noch nicht vollständig' }, done: false,
        }) + '\\n'));
        signal.addEventListener('abort', () => {
          streamController.error(new DOMException('Abgebrochen', 'AbortError'));
        }, { once: true });
      },
    }),
  });
  const deltas = [];
  const operation = service.chat(
    [{ role: 'user', content: 'Test' }],
    { model: 'qwen3:4b', mode: 'fast', thinking: false, contextLength: 8192, maxTokens: 512 },
    delta => deltas.push(delta),
    controller.signal,
  );
  setTimeout(() => controller.abort(), 20);
  await assert.rejects(operation, /Abgebrochen|AbortError/);
  assert.deepEqual(deltas, []);
});

test('chat start shows a preparation status and distinguishes supported native thinking', () => {
  const main = fs.readFileSync(require.resolve('../electron/main.cjs'), 'utf8');
  assert.match(main, /const usesNativeThinking = opts\.thinking && modelSupportsThinking\(model\)/);
  assert.match(main, /Tasse AI denkt die Antwort im Hintergrund durch/);
  assert.match(main, /Tasse AI bereitet die Antwort vor/);
});

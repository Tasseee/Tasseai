'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

test('local storage failures never prevent the app from opening', async () => {
  const { readLastPage, shouldShowFirstRun, markFirstRunComplete } = await import('../src/utils/app-state.mjs');
  const brokenStorage = {
    getItem() { throw new Error('storage blocked'); },
    setItem() { throw new Error('storage blocked'); },
  };
  assert.equal(readLastPage(brokenStorage, ['chat', 'coding']), 'chat');
  assert.equal(shouldShowFirstRun(brokenStorage), true);
  assert.equal(markFirstRunComplete(brokenStorage), false);
});

test('only known navigation pages are restored and setup completion is persisted', async () => {
  const { readLastPage, shouldShowFirstRun, markFirstRunComplete } = await import('../src/utils/app-state.mjs');
  const data = new Map([['tasse.lastPage', 'clips']]);
  const storage = {
    getItem(key) { return data.get(key) ?? null; },
    setItem(key, value) { data.set(key, value); },
  };
  assert.equal(readLastPage(storage, ['chat', 'coding', 'clips']), 'clips');
  assert.equal(readLastPage(storage, ['chat', 'coding']), 'chat');
  assert.equal(shouldShowFirstRun(storage), true);
  assert.equal(markFirstRunComplete(storage), true);
  assert.equal(shouldShowFirstRun(storage), false);
});

test('invalid health responses are normalized without inventing models', async () => {
  const { normalizeHealthSnapshot } = await import('../src/utils/app-state.mjs');
  assert.deepEqual(normalizeHealthSnapshot(null), { ok: false, models: [] });
  assert.deepEqual(normalizeHealthSnapshot({ ok: true, models: [{ name: 'qwen3:4b' }, null, 'invalid', {}] }), {
    ok: true,
    models: [{ name: 'qwen3:4b' }],
  });
});

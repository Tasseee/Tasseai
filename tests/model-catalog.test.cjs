'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  clearOllamaModelCatalogCache,
  parseOllamaSearchResults,
  parseParameterBillions,
  searchOllamaModelCatalog,
} = require('../electron/model-catalog.cjs');

function card({ name, summary = '', downloads = '1.2M', tags = '8 tags', updated = '2 weeks ago', extra = '' }) {
  return '<li x-test-model><a href="/library/' + name + '" class="group w-full">' +
    '<span x-test-search-response-title>' + name + '</span>' +
    '<span x-test-pull-count>' + downloads + '</span>' +
    '<span x-test-tag-count>' + tags + '</span>' +
    '<span x-test-updated>' + updated + '</span>' + extra +
    '<p class="max-w-lg text-sm">' + summary + '</p></a></li>';
}

test('parses official Ollama search cards into model metadata', () => {
  const models = parseOllamaSearchResults([
    card({ name: 'qwen-coder', summary: 'A coding model with tool calling for agent workflows.', downloads: '2.4M' }),
    card({ name: 'gemma-vision', summary: 'A 12B multimodal model with image understanding.', extra: '<span>vision</span>' }),
  ].join(''));

  assert.equal(models.length, 2);
  assert.equal(models[0].name, 'qwen-coder');
  assert.equal(models[0].downloadsValue, 2400000);
  assert.ok(models[0].categories.includes('coding'));
  assert.ok(models[0].categories.includes('tools'));
  assert.equal(models[1].parametersB, 12);
  assert.ok(models[1].categories.includes('vision'));
  assert.equal(models[0].url, 'https://ollama.com/library/qwen-coder');
});

test('parses current library anchor cards without legacy test attributes', () => {
  const models = parseOllamaSearchResults(
    '<a href="/library/qwen4"><strong>qwen4</strong><span>vision tools thinking</span><p>27B general purpose model</p></a>' +
    '<a href="/library/cloud-only"><strong>cloud-only</strong><span>cloud</span></a>'
  );
  assert.equal(models.length, 1);
  assert.equal(models[0].name, 'qwen4');
  assert.equal(models[0].parametersB, 27);
  assert.ok(models[0].categories.includes('vision'));
});

test('excludes cloud-only and unsafe model references', () => {
  const models = parseOllamaSearchResults([
    card({ name: 'local-model', summary: 'A local chat model.' }),
    card({ name: 'private/cloud-model', summary: 'A model.' }),
    card({ name: 'remote-model', summary: 'A model requiring cloud inference.' }),
  ].join(''));
  assert.deepEqual(models.map(model => model.name), ['local-model']);
});

test('deduplicates repeated model families and ignores unrelated list entries', () => {
  const models = parseOllamaSearchResults([
    card({ name: 'same-model' }),
    card({ name: 'same-model', summary: 'duplicate' }),
    '<li><span x-test-search-response-title>not-a-model-card</span></li>',
  ].join(''));
  assert.equal(models.length, 1);
});

test('extracts estimated parameter counts from model text', () => {
  assert.equal(parseParameterBillions('qwen-coder 7B'), 7);
  assert.equal(parseParameterBillions('embedding model 300M'), 0.3);
  assert.equal(parseParameterBillions('model without a size'), null);
});

test('queries only the official catalog, caches results, and validates query length', async () => {
  clearOllamaModelCatalogCache();
  const previousFetch = global.fetch;
  let calls = 0;
  let requestedUrl = '';
  global.fetch = async url => {
    calls += 1;
    requestedUrl = String(url);
    return { ok: true, status: 200, text: async () => card({ name: 'catalog-model', summary: 'A useful chat model.' }) };
  };
  try {
    const first = await searchOllamaModelCatalog('catalog test');
    const second = await searchOllamaModelCatalog('catalog test');
    assert.equal(calls, 1);
    assert.equal(first.models[0].name, 'catalog-model');
    assert.equal(second.cached, true);
    assert.match(requestedUrl, /^https:\/\/ollama\.com\/search\?q=catalog%20test$/);
    await assert.rejects(() => searchOllamaModelCatalog('x'.repeat(101)), /100 Zeichen/);
  } finally {
    global.fetch = previousFetch;
    clearOllamaModelCatalogCache();
  }
});

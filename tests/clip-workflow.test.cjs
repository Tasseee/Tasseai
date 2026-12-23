'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

test('automatic TikTok link exports always request three clips', async () => {
  const { AUTO_TIKTOK_CLIP_COUNT, resolveClipCount } = await import('../src/utils/clip-workflow.mjs');
  assert.equal(AUTO_TIKTOK_CLIP_COUNT, 3);
  assert.equal(resolveClipCount('5', true), 3);
  assert.equal(resolveClipCount('20', true), 3);
});

test('manual clip count remains configurable and invalid values fall back safely', async () => {
  const { resolveClipCount } = await import('../src/utils/clip-workflow.mjs');
  assert.equal(resolveClipCount('8', false), 8);
  assert.equal(resolveClipCount('0', false), 1);
  assert.equal(resolveClipCount('not-a-number', false), 3);
});

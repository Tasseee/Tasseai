'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { recommendHardwareProfile } = require('../electron/features.cjs');

test('hardware recommendations scale context and response budgets with RAM and VRAM', () => {
  assert.deepEqual(recommendHardwareProfile(16, []), {
    recommendation: 'small',
    suggestedContext: 4096,
    suggestedMaxTokens: 4096,
    detectedVramGiB: 0,
  });
  assert.equal(recommendHardwareProfile(32, []).suggestedContext, 8192);
  assert.equal(recommendHardwareProfile(64, [{ vramGiB: 16 }]).suggestedContext, 16384);
  assert.equal(recommendHardwareProfile(96, [{ vramGiB: 24 }]).suggestedContext, 32768);
  assert.equal(recommendHardwareProfile(128, [{ vramGiB: 32 }]).suggestedContext, 65536);
  assert.equal(recommendHardwareProfile(192, []).suggestedContext, 131072);
  assert.equal(recommendHardwareProfile(128, []).suggestedMaxTokens, 24576);
});

test('hardware recommendation safely handles missing and malformed GPU data', () => {
  const result = recommendHardwareProfile('not available', [{ vramGiB: NaN }, null, {}]);
  assert.equal(result.suggestedContext, 4096);
  assert.equal(result.detectedVramGiB, 0);
});

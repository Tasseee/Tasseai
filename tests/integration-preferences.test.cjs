'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

let INTEGRATION_PROVIDERS;
let DEFAULT_ENABLED_INTEGRATIONS;
let readEnabledIntegrations;
let writeEnabledIntegrations;
let readAutoCheckIntegrations;
let writeAutoCheckIntegrations;
let getIntegrationConnectionState;

test.before(async () => {
  ({
    INTEGRATION_PROVIDERS,
    DEFAULT_ENABLED_INTEGRATIONS,
    readEnabledIntegrations,
    writeEnabledIntegrations,
    readAutoCheckIntegrations,
    writeAutoCheckIntegrations,
    getIntegrationConnectionState,
  } = await import('../src/utils/integration-preferences.mjs'));
});

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value)),
  };
}

test('loads safe default services without requiring external API keys', () => {
  const selected = readEnabledIntegrations(memoryStorage());
  assert.deepEqual(selected, DEFAULT_ENABLED_INTEGRATIONS);
  for (const id of ['osv', 'scorecard', 'huggingface', 'github']) assert.ok(selected.includes(id));
});

test('stores only known, unique integration selections', () => {
  const storage = memoryStorage();
  const written = writeEnabledIntegrations(['fal', 'fal', 'not-a-provider', 'pexels'], storage);
  assert.deepEqual(written, ['fal', 'pexels']);
  assert.deepEqual(readEnabledIntegrations(storage), ['fal', 'pexels']);
});

test('recovers from invalid stored preferences', () => {
  const storage = memoryStorage({ 'tasse.enabledIntegrations': '{broken' });
  assert.deepEqual(readEnabledIntegrations(storage), DEFAULT_ENABLED_INTEGRATIONS);
});

test('auto-connect checking is enabled by default and can be disabled', () => {
  const storage = memoryStorage();
  assert.equal(readAutoCheckIntegrations(storage), true);
  writeAutoCheckIntegrations(false, storage);
  assert.equal(readAutoCheckIntegrations(storage), false);
  writeAutoCheckIntegrations(true, storage);
  assert.equal(readAutoCheckIntegrations(storage), true);
});

test('no-key providers are recognized as automatically available', () => {
  const osv = INTEGRATION_PROVIDERS.find(item => item.id === 'osv');
  const scorecard = INTEGRATION_PROVIDERS.find(item => item.id === 'scorecard');
  assert.equal(getIntegrationConnectionState(osv).ready, true);
  assert.equal(getIntegrationConnectionState(scorecard).label, 'Automatisch verbunden');
});

test('Twitch and TikTok require their provider credentials and authorization', () => {
  const twitch = INTEGRATION_PROVIDERS.find(item => item.id === 'twitch');
  const tiktok = INTEGRATION_PROVIDERS.find(item => item.id === 'tiktok');
  assert.equal(getIntegrationConnectionState(twitch).ready, false);
  assert.match(getIntegrationConnectionState(tiktok).detail, /freigeben|Berechtigung/);
  const readyTwitch = getIntegrationConnectionState(twitch, {
    integrations: { credentials: { twitchClientId: true, twitchClientSecret: true } },
  });
  assert.equal(readyTwitch.ready, true);
});

test('public Hugging Face and GitHub endpoints remain usable without optional tokens', () => {
  for (const id of ['huggingface', 'github']) {
    const provider = INTEGRATION_PROVIDERS.find(item => item.id === id);
    assert.equal(getIntegrationConnectionState(provider).ready, true);
    assert.match(getIntegrationConnectionState(provider).label, /Öffentlich/);
  }
});
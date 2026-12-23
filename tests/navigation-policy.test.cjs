'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { isAllowedAppNavigation } = require('../electron/navigation-policy.cjs');

test('development navigation only allows the exact configured local origin', () => {
  const options = { devServerUrl: 'http://127.0.0.1:5173' };
  assert.equal(isAllowedAppNavigation('http://127.0.0.1:5173/', options), true);
  assert.equal(isAllowedAppNavigation('http://127.0.0.1:5173/src/main.jsx', options), true);
  assert.equal(isAllowedAppNavigation('http://127.0.0.1:5173.evil.example/', options), false);
  assert.equal(isAllowedAppNavigation('http://127.0.0.1:5174/', options), false);
  assert.equal(isAllowedAppNavigation('https://127.0.0.1:5173/', options), false);
  assert.equal(isAllowedAppNavigation('http://127.0.0.1:5173@evil.example/', options), false);
  assert.equal(isAllowedAppNavigation('file:///etc/passwd', options), false);
});

test('production navigation stays on the exact packaged renderer file', () => {
  const appFilePath = path.join(__dirname, '..', 'dist', 'index.html');
  const appUrl = pathToFileURL(appFilePath).href;
  const options = { appFilePath };
  assert.equal(isAllowedAppNavigation(appUrl, options), true);
  assert.equal(isAllowedAppNavigation(appUrl + '#settings', options), true);
  assert.equal(isAllowedAppNavigation(pathToFileURL(path.join(__dirname, '..', 'README.md')).href, options), false);
  assert.equal(isAllowedAppNavigation('file:///etc/passwd', options), false);
  assert.equal(isAllowedAppNavigation('https://example.com/', options), false);
});

test('navigation policy rejects malformed URLs and unconfigured origins', () => {
  assert.equal(isAllowedAppNavigation('not a url', { devServerUrl: 'http://127.0.0.1:5173' }), false);
  assert.equal(isAllowedAppNavigation('http://127.0.0.1:5173/', {}), false);
  assert.equal(isAllowedAppNavigation('', {}), false);
});

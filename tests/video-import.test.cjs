'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { VIDEO_EXT } = require('../electron/clip-studio.cjs');
const { VIDEO_EXTENSIONS } = require('../electron/download-watcher.cjs');

const commonFormats = [
  '.mp4', '.mov', '.mkv', '.webm', '.avi', '.m4v', '.mpg', '.mpeg',
  '.m2v', '.ts', '.m2ts', '.mts', '.wmv', '.flv', '.3gp', '.ogv',
  '.vob', '.mxf', '.asf', '.f4v',
];

test('manual video import and download watcher accept the same common video formats', () => {
  for (const extension of commonFormats) {
    assert.equal(VIDEO_EXT.has(extension), true, 'Clip import should accept ' + extension);
    assert.equal(VIDEO_EXTENSIONS.has(extension), true, 'Download watcher should detect ' + extension);
  }
  assert.deepEqual([...VIDEO_EXT].sort(), [...VIDEO_EXTENSIONS].sort());
});

test('native video picker includes the shared format list and an all-files fallback', () => {
  const main = fs.readFileSync(require.resolve('../electron/main.cjs'), 'utf8');
  assert.match(main, /extensions:\s*\[\.\.\.VIDEO_EXT\]/);
  assert.match(main, /name:\s*'Alle Dateien',\s*extensions:\s*\['\*'\]/);
  assert.match(main, /defaultPath:\s*app\.getPath\('videos'\)/);
});

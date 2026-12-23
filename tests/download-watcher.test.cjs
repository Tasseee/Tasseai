'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { ClipDownloadWatcher } = require('../electron/download-watcher.cjs');

function createWatcher(directory, onEvent, inspectVideo) {
  return new ClipDownloadWatcher({
    directory,
    onEvent,
    inspectVideo,
    stableIntervalMs: 5,
    stableChecks: 2,
    pollIntervalMs: 1000,
    timeoutMs: 5000,
    watchFactory: () => ({ on() {}, close() {} }),
  });
}

test('ignores a video that was already present when the download watcher starts', async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-download-watcher-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  await fs.writeFile(path.join(directory, 'old-video.mp4'), Buffer.alloc(96 * 1024, 1));
  const inspected = [];
  const watcher = createWatcher(directory, () => {}, async filePath => {
    inspected.push(filePath);
    return { path: filePath };
  });
  t.after(() => watcher.stop());

  watcher.start('twitch');
  await new Promise(resolve => setTimeout(resolve, 80));
  assert.deepEqual(inspected, []);
});

test('automatically picks up a new stable video downloaded after the watcher starts', async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-download-watcher-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  let completed;
  const done = new Promise(resolve => { completed = resolve; });
  const watcher = createWatcher(directory, event => {
    if (event.type === 'complete') completed(event.video);
  }, async filePath => ({ path: filePath }));
  t.after(() => watcher.stop());

  watcher.start('twitch');
  const filePath = path.join(directory, 'new-vod.mp4');
  await fs.writeFile(filePath, Buffer.alloc(96 * 1024, 2));
  watcher.queueCandidate('new-vod.mp4');

  const result = await Promise.race([
    done,
    new Promise((_, reject) => setTimeout(() => reject(new Error('new download was not detected')), 2000)),
  ]);
  assert.equal(result.path, filePath);
});

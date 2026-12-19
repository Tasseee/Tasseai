'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { ClipDownloadWatcher } = require('../electron/download-watcher.cjs');

const pause = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

test('completed video downloads are inspected and emitted automatically', async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-download-watch-'));
  let watcher;
  t.after(async () => {
    watcher?.stop();
    await fs.rm(directory, { recursive: true, force: true });
  });
  const events = [];
  let resolveComplete;
  const completed = new Promise(resolve => { resolveComplete = resolve; });
  watcher = new ClipDownloadWatcher({
    directory,
    inspectVideo: async filePath => ({ path: filePath, name: path.basename(filePath), duration: 22, width: 1280, height: 720 }),
    onEvent: event => {
      events.push(event);
      if (event.type === 'complete') resolveComplete(event);
    },
    stableIntervalMs: 15,
    stableChecks: 2,
    minimumBytes: 16,
    timeoutMs: 3000,
  });
  watcher.start('youtube');
  const filePath = path.join(directory, 'owned-video.mp4');
  await fs.writeFile(filePath, Buffer.alloc(256, 1));
  const result = await Promise.race([
    completed,
    pause(2500).then(() => null),
  ]);
  assert.ok(result, 'expected a completed download event');
  assert.equal(result.provider, 'youtube');
  assert.equal(result.video.path, filePath);
  assert.equal(watcher.active, false);
  assert.ok(events.some(event => event.type === 'waiting'));
});

test('partial browser downloads are not handed to FFprobe before completion', async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-download-partial-'));
  let watcher;
  t.after(async () => {
    watcher?.stop();
    await fs.rm(directory, { recursive: true, force: true });
  });
  const events = [];
  let resolveComplete;
  const completed = new Promise(resolve => { resolveComplete = resolve; });
  watcher = new ClipDownloadWatcher({
    directory,
    inspectVideo: async filePath => ({ path: filePath, name: path.basename(filePath), duration: 12, width: 720, height: 1280 }),
    onEvent: event => {
      events.push(event);
      if (event.type === 'complete') resolveComplete(event);
    },
    stableIntervalMs: 20,
    stableChecks: 2,
    minimumBytes: 16,
    timeoutMs: 3000,
  });
  watcher.start('twitch');
  await fs.writeFile(path.join(directory, 'stream-clip.mp4.crdownload'), Buffer.alloc(40, 2));
  await fs.writeFile(path.join(directory, 'stream-clip.mp4'), Buffer.alloc(256, 2));
  await pause(120);
  assert.equal(events.some(event => event.type === 'complete'), false);
  await fs.rm(path.join(directory, 'stream-clip.mp4.crdownload'), { force: true });
  const result = await Promise.race([
    completed,
    pause(2500).then(() => null),
  ]);
  assert.ok(result, 'expected the final video to be imported after the partial file disappeared');
  assert.equal(result.provider, 'twitch');
});

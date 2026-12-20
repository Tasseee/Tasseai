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
  const scans = [];
  const checks = [];
  let resolveComplete;
  const completed = new Promise(resolve => { resolveComplete = resolve; });
  watcher = new ClipDownloadWatcher({
    directory,
    inspectVideo: async filePath => ({ path: filePath, name: path.basename(filePath), duration: 22, width: 1280, height: 720 }),
    onEvent: event => {
      events.push(event);
      if (event.type === 'complete') resolveComplete(event);
    },
    onScan: entries => scans.push(entries),
    onCandidateCheck: detail => checks.push(detail),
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
  assert.ok(result, 'expected a completed download event; observed events: ' + JSON.stringify(events) + '; scans: ' + JSON.stringify(scans) + '; checks: ' + JSON.stringify(checks));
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
  const scans = [];
  const checks = [];
  let resolveComplete;
  const completed = new Promise(resolve => { resolveComplete = resolve; });
  watcher = new ClipDownloadWatcher({
    directory,
    inspectVideo: async filePath => ({ path: filePath, name: path.basename(filePath), duration: 12, width: 720, height: 1280 }),
    onEvent: event => {
      events.push(event);
      if (event.type === 'complete') resolveComplete(event);
    },
    onScan: entries => scans.push(entries),
    onCandidateCheck: detail => checks.push(detail),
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
  assert.ok(result, 'expected the final video to be imported after the partial file disappeared; observed events: ' + JSON.stringify(events) + '; scans: ' + JSON.stringify(scans) + '; checks: ' + JSON.stringify(checks));
  assert.equal(result.provider, 'twitch');
});


test('download watcher falls back to directory polling when Windows fs.watch events are missed', async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-download-poll-'));
  let watcher;
  t.after(async () => {
    watcher?.stop();
    await fs.rm(directory, { recursive: true, force: true });
  });
  let resolveComplete;
  const scans = [];
  const checks = [];
  const completed = new Promise(resolve => { resolveComplete = resolve; });
  watcher = new ClipDownloadWatcher({
    directory,
    watchFactory: () => ({ close() {}, on() { return this; } }),
    inspectVideo: async filePath => ({ path: filePath, name: path.basename(filePath), duration: 180, width: 1280, height: 720 }),
    onEvent: event => { if (event.type === 'complete') resolveComplete(event); },
    onScan: entries => scans.push(entries),
    onCandidateCheck: detail => checks.push(detail),
    pollIntervalMs: 15,
    stableIntervalMs: 10,
    stableChecks: 2,
    minimumBytes: 16,
    timeoutMs: 3000,
  });
  watcher.start('youtube');
  const filePath = path.join(directory, 'poll-detected.mp4');
  await fs.writeFile(filePath, Buffer.alloc(512, 7));
  const result = await Promise.race([completed, pause(2000).then(() => null)]);
  assert.ok(result, 'polling should detect the file when fs.watch does not emit; scans: ' + JSON.stringify(scans));
  assert.equal(result.video.path, filePath);
});

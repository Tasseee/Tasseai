'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { Readable } = require('node:stream');
const { YoutApiClient, YOUT_MP4_ENDPOINT } = require('../electron/yout-download.cjs');

function fakeSafeStorage() {
  const crypt = value => Buffer.from([...Buffer.from(value, 'utf8')].map(byte => byte ^ 0x5a));
  return {
    isEncryptionAvailable: () => true,
    encryptString: value => crypt(value),
    decryptString: value => Buffer.from([...value].map(byte => byte ^ 0x5a)).toString('utf8'),
  };
}

async function makeClient(options = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-yout-test-'));
  const inspectVideo = options.inspectVideo || (async filePath => {
    const stat = await fs.stat(filePath);
    assert.ok(stat.isFile());
    assert.ok(stat.size >= 1024);
    return {
      path: filePath,
      name: path.basename(filePath),
      duration: 90,
      width: 1920,
      height: 1080,
    };
  });
  const client = new YoutApiClient({
    userData: root,
    safeStorage: fakeSafeStorage(),
    inspectVideo,
    fetchImpl: options.fetchImpl,
  });
  return { root, client };
}

function fakeMp4Response(bytes = Buffer.alloc(4096, 0x2a)) {
  return {
    ok: true,
    status: 200,
    headers: {
      get(name) {
        if (name.toLowerCase() === 'content-type') return 'video/mp4';
        if (name.toLowerCase() === 'content-length') return String(bytes.length);
        return null;
      },
    },
    body: Readable.toWeb(Readable.from([bytes])),
  };
}

test('Yout API key is encrypted on disk and status never returns the secret', async () => {
  const secret = 'yout-test-api-secret';
  const { root, client } = await makeClient();
  try {
    let status = await client.status();
    assert.equal(status.configured, false);
    assert.equal(status.enabled, false);

    status = await client.setApiKey(secret);
    assert.equal(status.configured, true);
    assert.equal(status.enabled, false);

    const stored = await fs.readFile(path.join(root, 'clip-studio', 'yout-api-key.bin'));
    assert.equal(stored.includes(Buffer.from(secret)), false);
    assert.equal(JSON.stringify(status).includes(secret), false);

    status = await client.setUsageConfirmed(true);
    assert.equal(status.usageConfirmed, true);
    assert.equal(status.enabled, true);

    status = await client.removeApiKey();
    assert.equal(status.configured, false);
    assert.equal(status.usageConfirmed, false);
    assert.equal(status.enabled, false);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('Yout MP4 endpoint streams a YouTube video to disk and emits a checked completion event', async () => {
  const secret = 'yout-test-api-secret';
  const bytes = Buffer.alloc(8192, 0x31);
  let requestUrl = '';
  let requestOptions;
  const { root, client } = await makeClient({
    fetchImpl: async (url, options) => {
      requestUrl = url;
      requestOptions = options;
      return fakeMp4Response(bytes);
    },
  });
  try {
    await client.setApiKey(secret);
    await client.setUsageConfirmed(true);

    const events = [];
    let resolveTerminal;
    let rejectTerminal;
    const terminal = new Promise((resolve, reject) => {
      resolveTerminal = resolve;
      rejectTerminal = reject;
    });
    const started = await client.startDownload({
      url: 'https://youtu.be/AbC123_defG',
      rightsConfirmed: true,
      quality: '720',
    }, event => {
      events.push(event);
      if (event.type === 'complete') resolveTerminal(event);
      if (event.type === 'error' || event.type === 'cancelled') rejectTerminal(new Error(event.message));
    });
    assert.ok(started.downloadId);
    assert.equal(started.provider, 'youtube');

    const completed = await terminal;
    assert.equal(requestUrl, YOUT_MP4_ENDPOINT);
    assert.equal(requestOptions.method, 'POST');
    assert.equal(requestOptions.headers.Authorization, secret);
    assert.equal(requestOptions.body.get('video_quality'), '720');
    assert.equal(requestOptions.body.get('format'), 'mp4');
    assert.equal(
      Buffer.from(requestOptions.body.get('video_url'), 'base64').toString('utf8'),
      'https://www.youtube.com/watch?v=AbC123_defG',
    );
    assert.equal(completed.percent, 100);
    assert.equal(completed.video.width, 1920);
    assert.equal((await fs.stat(completed.video.path)).size, bytes.length);
    assert.ok(events.some(event => event.type === 'download-progress'));
    assert.equal(JSON.stringify(events).includes(secret), false);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('Yout background downloader accepts supported Twitch VOD URLs after explicit authorization', async () => {
  const { root, client } = await makeClient({
    fetchImpl: async () => fakeMp4Response(),
  });
  try {
    await client.setApiKey('yout-test-api-secret');
    await client.setUsageConfirmed(true);

    const terminal = new Promise((resolve, reject) => {
      client.startDownload({
        url: 'https://www.twitch.tv/videos/1234567890',
        rightsConfirmed: true,
      }, event => {
        if (event.type === 'complete') resolve(event);
        if (event.type === 'error' || event.type === 'cancelled') reject(new Error(event.message));
      }).catch(reject);
    });
    const completed = await terminal;
    assert.equal(completed.provider, 'twitch');
    assert.match(completed.video.path, /\.mp4$/);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('Yout API refuses downloads without rights, terms confirmation, or a supported public-video URL', async () => {
  const { root, client } = await makeClient({
    fetchImpl: async () => fakeMp4Response(),
  });
  try {
    await client.setApiKey('yout-test-api-secret');
    await assert.rejects(
      client.startDownload({ url: 'https://youtu.be/AbC123_defG', rightsConfirmed: true }),
      /nicht-kommerziell bestätigt/i,
    );

    await client.setUsageConfirmed(true);
    await assert.rejects(
      client.startDownload({ url: 'https://youtu.be/AbC123_defG', rightsConfirmed: false }),
      /schriftliche Erlaubnis/i,
    );
    await assert.rejects(
      client.startDownload({ url: 'https://example.com/video', rightsConfirmed: true }),
      /Unterstützt werden/i,
    );
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('Yout API text/error responses are not saved as MP4 files', async () => {
  const { root, client } = await makeClient({
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      headers: { get: name => name.toLowerCase() === 'content-type' ? 'text/html' : null },
      text: async () => '<html>not a video</html>',
      body: Readable.toWeb(Readable.from(['<html>not a video</html>'])),
    }),
  });
  try {
    await client.setApiKey('yout-test-api-secret');
    await client.setUsageConfirmed(true);
    const terminal = new Promise((resolve, reject) => {
      client.startDownload({
        url: 'https://youtu.be/AbC123_defG',
        rightsConfirmed: true,
      }, event => {
        if (event.type === 'error') resolve(event);
        if (event.type === 'complete') reject(new Error('Unexpected successful download.'));
      }).catch(reject);
    });
    const failure = await terminal;
    assert.match(failure.message, /keine MP4-Datei/i);
    const sourceDir = path.join(root, 'clip-studio', 'sources');
    assert.deepEqual(await fs.readdir(sourceDir), []);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

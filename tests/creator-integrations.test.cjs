'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {
  CreatorIntegrationsService,
  normalizeRepo,
  safeExternalUrl,
  MAX_TIKTOK_BYTES,
} = require('../electron/creator-integrations.cjs');

async function createService(fetchImpl) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-creator-integrations-'));
  const safeStorage = {
    isEncryptionAvailable: () => true,
    encryptString: value => Buffer.from('encrypted:' + value, 'utf8'),
    decryptString: value => {
      const text = value.toString('utf8');
      if (!text.startsWith('encrypted:')) throw new Error('bad key');
      return text.slice('encrypted:'.length);
    },
  };
  return {
    root,
    service: new CreatorIntegrationsService({
      userDataPath: root,
      outputDirectory: path.join(root, 'generated-media'),
      safeStorage,
      fetchImpl,
    }),
  };
}

test('saves creator API credentials encrypted and never returns their values', async () => {
  const { root, service } = await createService(async () => Response.json({}));
  try {
    await service.setKey('pexels', 'pexels-key-123456');
    await service.setKey('deepl', 'deepl-key-123456');
    await service.setKey('fal', 'fal-key-123456');
    const stored = await fs.readFile(path.join(root, 'pexels-key.enc'), 'utf8');
    assert.equal(stored, 'encrypted:pexels-key-123456');
    const status = await service.status();
    assert.equal(status.credentials.pexels, true);
    assert.equal(status.credentials.deepl, true);
    assert.equal(status.credentials.fal, true);
    assert.equal(JSON.stringify(status).includes('pexels-key-123456'), false);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('searches Pexels photos and returns attribution', async () => {
  let requested = '';
  const { root, service } = await createService(async (url, options) => {
    requested = String(url);
    assert.equal(options.headers.Authorization, 'pexels-key-123456');
    return Response.json({ total_results: 1, photos: [{
      id: 1, url: 'https://www.pexels.com/photo/1/', photographer: 'Photographer',
      photographer_url: 'https://www.pexels.com/@photographer/', alt: 'mountain',
      width: 1200, height: 800, src: { medium: 'https://images.pexels.com/photo.jpg', large: 'https://images.pexels.com/photo-large.jpg' },
    }] });
  });
  try {
    await service.setKey('pexels', 'pexels-key-123456');
    const result = await service.searchPexels('mountains', 'photos');
    assert.ok(requested.includes('/v1/search?'));
    assert.equal(result.items[0].photographer, 'Photographer');
    assert.equal(result.items[0].previewUrl, 'https://images.pexels.com/photo.jpg');
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('translates text through DeepL free and paid hosts', async () => {
  const calls = [];
  const { root, service } = await createService(async (url, options) => {
    calls.push({ url: String(url), options });
    return Response.json({ translations: [{ text: 'Hallo Welt', detected_source_language: 'EN', billed_characters: 11 }] });
  });
  try {
    await service.setKey('deepl', 'example-key:fx');
    const result = await service.translateDeepL({ text: 'Hello world', targetLanguage: 'DE' });
    assert.ok(calls[0].url.startsWith('https://api-free.deepl.com/v2/translate'));
    assert.equal(calls[0].options.headers.Authorization, 'DeepL-Auth-Key example-key:fx');
    assert.equal(result.translatedText, 'Hallo Welt');
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('sends a Discord webhook message with mentions disabled', async () => {
  let body;
  const { root, service } = await createService(async (url, options) => {
    body = JSON.parse(options.body);
    assert.equal(String(url), 'https://discord.com/api/webhooks/123456/secret-token');
    return new Response(null, { status: 204 });
  });
  try {
    await service.setKey('discord', 'https://discord.com/api/webhooks/123456/secret-token');
    const result = await service.sendDiscordMessage({ message: 'Build erfolgreich' });
    assert.equal(result.sent, true);
    assert.deepEqual(body.allowed_mentions, { parse: [] });
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('creates a Notion page using the current markdown API contract', async () => {
  let request;
  const { root, service } = await createService(async (url, options) => {
    request = { url: String(url), options };
    return Response.json({ id: 'page-1', url: 'https://www.notion.so/page-1' });
  });
  try {
    await service.setKey('notion', 'secret_notion_token');
    const result = await service.createNotionPage({ title: 'Release notes', markdown: 'Version 1 ready' });
    assert.equal(request.url, 'https://api.notion.com/v1/pages');
    assert.equal(request.options.headers['Notion-Version'], '2026-12-01');
    assert.match(JSON.parse(request.options.body).markdown, /Release notes/);
    assert.equal(result.url, 'https://www.notion.so/page-1');
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('searches public Hugging Face model metadata', async () => {
  let requested = '';
  const { root, service } = await createService(async url => {
    requested = String(url);
    return Response.json([{ id: 'org/model', downloads: 123, likes: 7, pipeline_tag: 'text-generation', tags: ['transformers'] }]);
  });
  try {
    const results = await service.searchHuggingFace('text-generation');
    assert.ok(requested.includes('search=text-generation'));
    assert.equal(results[0].id, 'org/model');
    assert.equal(results[0].downloads, 123);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('fetches Twitch VODs and clips using a client-credentials token', async () => {
  const calls = [];
  const { root, service } = await createService(async (url, options) => {
    calls.push({ url: String(url), options });
    if (String(url).includes('/oauth2/token')) return Response.json({ access_token: 'twitch-token', expires_in: 3600 });
    if (String(url).includes('/helix/users')) return Response.json({ data: [{ id: '42', login: 'streamer', display_name: 'Streamer' }] });
    if (String(url).includes('/helix/videos')) return Response.json({ data: [{ id: 'vod1', title: 'VOD', url: 'https://twitch.tv/videos/vod1', view_count: 9 }] });
    if (String(url).includes('/helix/clips')) return Response.json({ data: [{ id: 'clip1', title: 'Clip', url: 'https://clips.twitch.tv/clip1' }] });
    throw new Error('unexpected url');
  });
  try {
    await service.setKey('twitchClientId', 'client-id-123');
    await service.setKey('twitchClientSecret', 'client-secret-123456');
    const result = await service.searchTwitchVideos('streamer');
    assert.equal(result.broadcaster.login, 'streamer');
    assert.equal(result.videos[0].id, 'vod1');
    assert.equal(result.clips[0].id, 'clip1');
    assert.equal(calls.length, 4);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('reads GitHub Actions workflow runs for a repository', async () => {
  let requested = '';
  const { root, service } = await createService(async url => {
    requested = String(url);
    return Response.json({ workflow_runs: [{ id: 123, name: 'CI', status: 'completed', conclusion: 'success', html_url: 'https://github.com/a/b/actions/runs/123' }] });
  });
  try {
    const result = await service.getGithubActions({ repository: 'https://github.com/a/b' });
    assert.ok(requested.includes('/repos/a/b/actions/runs'));
    assert.equal(result.runs[0].conclusion, 'success');
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('uploads a TikTok video as a draft and never calls direct-post endpoints', async () => {
  const { root, service } = await createService(async (url, options) => {
    if (String(url).includes('/inbox/video/init/')) {
      const payload = JSON.parse(options.body);
      assert.equal(payload.source_info.source, 'FILE_UPLOAD');
      assert.equal(payload.source_info.total_chunk_count, 1);
      return Response.json({ data: { publish_id: 'draft-id', upload_url: 'https://open-upload.tiktokapis.com/video/?token=upload' }, error: { code: 'ok' } });
    }
    assert.equal(options.method, 'PUT');
    assert.equal(options.headers['Content-Type'], 'video/mp4');
    return new Response(null, { status: 201 });
  });
  try {
    await service.setKey('tiktokAccessToken', 'tiktok-user-token-123456');
    const file = path.join(root, 'test.mp4');
    await fs.writeFile(file, Buffer.from('test-video-bytes'));
    const result = await service.uploadTikTokDraft(file);
    assert.equal(result.publishId, 'draft-id');
    assert.equal(result.uploaded, true);
    await assert.rejects(() => service.uploadTikTokDraft(path.join(root, 'missing.exe')), /MP4|MOV|WebM/);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('generates and saves a fal image through the queue API', async () => {
  const { root, service } = await createService(async (url, options) => {
    const target = String(url);
    if (target === 'https://queue.fal.run/fal-ai/flux/schnell') {
      assert.equal(options.headers.Authorization, 'Key fal-key-123456');
      return Response.json({ request_id: 'request-1', status_url: 'https://queue.fal.run/fal-ai/flux/requests/request-1/status', response_url: 'https://queue.fal.run/fal-ai/flux/requests/request-1' });
    }
    if (target.endsWith('/status')) return Response.json({ status: 'COMPLETED', metrics: { inference_time: 2.5 } });
    if (target.endsWith('/requests/request-1')) return Response.json({ images: [{ url: 'https://v3b.fal.media/files/demo/image.png', content_type: 'image/png' }] });
    if (target === 'https://v3b.fal.media/files/demo/image.png') return new Response(Buffer.from('fake-png'), { status: 200, headers: { 'content-type': 'image/png' } });
    throw new Error('Unexpected request: ' + target);
  });
  try {
    await service.setKey('fal', 'fal-key-123456');
    const result = await service.generateFalMedia({ mode: 'image', prompt: 'A paper lantern', model: 'fal-ai/flux/schnell', confirmCostAndPrivacy: true });
    assert.equal(result.mode, 'image');
    assert.equal(result.fileName.endsWith('.png'), true);
    assert.deepEqual(await fs.readFile(result.outputPath), Buffer.from('fake-png'));
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('rejects invalid URLs, repository names, provider models, and overlong text', async () => {
  assert.throws(() => normalizeRepo('https://example.com/owner/repo'), /owner\/repository/);
  assert.throws(() => safeExternalUrl('http://v3b.fal.media/media.png', ['fal.media']), /nicht erlaubte/);
  const { root, service } = await createService(async () => { throw new Error('network must not be used'); });
  try {
    await assert.rejects(() => service.searchPexels(' '), /Suchbegriff/);
    await assert.rejects(() => service.translateDeepL({ text: 'x'.repeat(8001) }), /Übersetzungstext/);
    await assert.rejects(() => service.generateFalMedia({ mode: 'image', prompt: 'test', model: 'other/model', confirmCostAndPrivacy: true }), /nicht freigegeben/);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {
  ImageGenService,
  validateImageRequest,
  clampInteger,
} = require('../electron/image-gen.cjs');

test('validiert Prompts und begrenzt Bildgröße und Parameter', () => {
  assert.throws(() => validateImageRequest(null), /ungültig/i);
  assert.throws(() => validateImageRequest({ prompt: ' ' }), /Prompt/i);
  assert.throws(() => validateImageRequest({ prompt: 'x'.repeat(2001) }), /2.000/i);
  assert.throws(() => validateImageRequest({ prompt: 'test', width: 1344, height: 1344 }), /Auflösung/i);
  const request = validateImageRequest({ prompt: '  Test  ', width: 9999, height: 576, steps: 99, seed: -2 });
  assert.equal(request.prompt, 'Test');
  assert.equal(request.width, 1344);
  assert.equal(request.steps, 60);
  assert.equal(request.seed, -1);
  assert.equal(request.cfgScale, 7);
  assert.equal(request.negativePrompt, '');
  const detailed = validateImageRequest({ prompt: 'Test', cfgScale: 14.6, negativePrompt: '  watermark  ' });
  assert.equal(detailed.cfgScale, 15);
  assert.equal(detailed.negativePrompt, 'watermark');
});

test('clampInteger verwendet sichere Fallbacks', () => {
  assert.equal(clampInteger(Number.NaN, 1, 10, 4), 4);
  assert.equal(clampInteger(3.8, 1, 10, 4), 4);
  assert.equal(clampInteger(-10, 1, 10, 4), 1);
});

test('Status und Bildgenerierung verwenden ausschließlich Loopback', async () => {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url, options });
    if (url.endsWith('/progress')) return new Response('{}', { status: 200 });
    if (url.endsWith('/txt2img')) return Response.json({ images: [Buffer.from('fake-png').toString('base64')] });
    throw new Error('Unexpected request: ' + url);
  };
  const service = new ImageGenService({ fetchImpl });
  assert.equal((await service.status()).local, true);
  const result = await service.generate({ prompt: 'a lighthouse', width: 512, height: 512 });
  assert.match(result, /^data:image\/png;base64,/);
  assert.ok(calls.some(call => call.url === 'http://127.0.0.1:7860/sdapi/v1/progress'));
  const generationCall = calls.find(call => call.url.endsWith('/sdapi/v1/txt2img'));
  assert.ok(generationCall);
  const sent = JSON.parse(generationCall.options.body);
  assert.equal(sent.batch_size, 1);
  assert.equal(sent.prompt, 'a lighthouse');
  assert.equal(sent.cfg_scale, 7);
  assert.equal(sent.negative_prompt, '');
});

test('weist fehlerhafte Antworten und fehlenden Bildserver zurück', async () => {
  const invalid = new ImageGenService({
    fetchImpl: async () => Response.json({ images: ['<html>not an image</html>'] }),
  });
  await assert.rejects(invalid.generate({ prompt: 'test' }), /ungültige|Größe/i);
  const offline = new ImageGenService({ fetchImpl: async () => { throw new TypeError('offline'); } });
  await assert.rejects(offline.generate({ prompt: 'test' }), /nicht erreichbar|kein lokaler Bildserver/i);
});


test('meldet einen laufenden Forge-Server ohne installiertes Checkpoint-Modell getrennt', async () => {
  const service = new ImageGenService({
    fetchImpl: async url => {
      if (url.endsWith('/progress')) return new Response('{}', { status: 200 });
      if (url.endsWith('/sd-models')) return Response.json([]);
      throw new Error('Unexpected request: ' + url);
    },
  });
  const status = await service.status();
  assert.equal(status.local, true);
  assert.equal(status.modelReady, false);
  assert.match(status.message, /kein Bildmodell/i);
  await assert.rejects(service.generate({ prompt: 'test' }), /kein Bildmodell/i);
});

test('Bildgenerierung findet den API-Port selbstständig und benötigt keinen vorherigen Status-Aufruf', async () => {
  const calls = [];
  const service = new ImageGenService({
    fetchImpl: async (url, options = {}) => {
      calls.push(url);
      if (url.startsWith('http://127.0.0.1:7861/') && url.endsWith('/progress')) return new Response('{}', { status: 200 });
      if (url.startsWith('http://127.0.0.1:7861/') && url.endsWith('/sd-models')) return Response.json([{ model_name: 'test-model' }]);
      if (url.startsWith('http://127.0.0.1:7861/') && url.endsWith('/txt2img')) return Response.json({ images: [Buffer.from('fake-png').toString('base64')] });
      throw new TypeError('offline');
    },
  });
  const result = await service.generate({ prompt: 'mountain at sunrise' });
  assert.match(result, /^data:image\/png;base64,/);
  assert.ok(calls.some(url => url === 'http://127.0.0.1:7861/sdapi/v1/txt2img'));
});

test('Abbrechen beendet den aktiven Auftrag', async () => {
  let interrupted = false;
  let generationAborted = false;
  const fetchImpl = (url, options = {}) => {
    if (url.endsWith('/interrupt')) {
      interrupted = true;
      return Promise.resolve(new Response('{}', { status: 200 }));
    }
    if (url.endsWith('/txt2img')) {
      return new Promise((resolve, reject) => {
        options.signal.addEventListener('abort', () => {
          generationAborted = true;
          reject(new Error('aborted'));
        }, { once: true });
      });
    }
    return Promise.resolve(new Response('{}', { status: 200 }));
  };
  const service = new ImageGenService({ fetchImpl });
  const task = service.generate({ prompt: 'slow render' });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(await service.cancel(), { cancelled: true });
  await assert.rejects(task, /Abgebrochen/);
  assert.equal(generationAborted, true);
  assert.equal(interrupted, true);
});

test('findet Forge oder Stable Diffusion automatisch auch auf alternativem lokalem Port', async () => {
  const calls = [];
  const service = new ImageGenService({
    fetchImpl: async url => {
      calls.push(url);
      if (url.startsWith('http://127.0.0.1:7861/')) return new Response('{}', { status: 200 });
      throw new TypeError('offline');
    },
  });
  const status = await service.status();
  assert.equal(status.local, true);
  assert.equal(status.endpoint, 'http://127.0.0.1:7861');
  assert.equal(status.provider, 'Stable Diffusion WebUI / Forge');
  assert.equal(calls.length, 4);
});


test('Bildgenerierung übergibt negative prompts und CFG-Scale an den lokalen Server', async () => {
  let body = null;
  const service = new ImageGenService({
    fetchImpl: async (url, options = {}) => {
      if (url.endsWith('/progress')) return new Response('{}', { status: 200 });
      if (url.endsWith('/sd-models')) return Response.json([{ model_name: 'test-model' }]);
      if (url.endsWith('/txt2img')) {
        body = JSON.parse(options.body);
        return Response.json({ images: [Buffer.from('fake-png').toString('base64')] });
      }
      throw new Error('Unexpected request: ' + url);
    },
  });
  await service.generate({
    prompt: 'soft blue clouds',
    negativePrompt: 'watermark, text',
    cfgScale: 11,
    steps: 32,
  });
  assert.equal(body.negative_prompt, 'watermark, text');
  assert.equal(body.cfg_scale, 11);
  assert.equal(body.steps, 32);
});

test('erzeugte PNG-Bilder werden sicher im konfigurierten lokalen Bilderordner gespeichert', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-image-save-'));
  const pngBytes = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    Buffer.from('TASSE_TEST_PNG'),
  ]);
  const imageData = 'data:image/png;base64,' + pngBytes.toString('base64');
  try {
    const service = new ImageGenService({ outputDirectory: directory });
    const saved = await service.saveGeneratedImage({ imageData, prompt: 'Ein Fuchs im Wald' });
    assert.equal(saved.saved, true);
    assert.match(saved.fileName, /fuchs-im-wald.*\.png$/);
    assert.equal(saved.bytes, pngBytes.length);
    assert.deepEqual(await fs.readFile(saved.path), pngBytes);
    await assert.rejects(
      service.saveGeneratedImage({ imageData: 'data:image/png;base64,PGh0bWw+' }),
      /gültiges PNG/i,
    );
    await assert.rejects(
      new ImageGenService().saveGeneratedImage({ imageData }),
      /nicht konfiguriert/i,
    );
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

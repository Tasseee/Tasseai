'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const LOCAL = 'http://127.0.0.1:7860';
const MAX_PROMPT = 2000;
const MAX_IMAGE_BYTES = 18 * 1024 * 1024;
const MAX_RESPONSE_BYTES = Math.ceil(MAX_IMAGE_BYTES * 4 / 3) + 2 * 1024 * 1024;

function clampInteger(value, minimum, maximum, fallback) {
  const number = Number(value);
  return Number.isFinite(number)
    ? Math.max(minimum, Math.min(maximum, Math.round(number)))
    : fallback;
}

function validateImageRequest(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Bildanfrage ist ungültig.');
  }
  if (typeof raw.prompt !== 'string' || !raw.prompt.trim() || raw.prompt.length > MAX_PROMPT) {
    throw new Error('Bitte gib einen Bildprompt mit maximal 2.000 Zeichen ein.');
  }
  const width = clampInteger(raw.width, 256, 1344, 768);
  const height = clampInteger(raw.height, 256, 1344, 768);
  if (width * height > 1700000) throw new Error('Die gewählte Bildauflösung ist zu groß.');
  return {
    prompt: raw.prompt.trim(),
    width,
    height,
    steps: clampInteger(raw.steps, 1, 60, 25),
    steps: clampInteger(raw.steps, 1, 60, 25),
    seed: clampInteger(raw.seed, -1, 2147483647, -1),
    cfgScale: clampInteger(raw.cfgScale, 1, 20, 7),
    negativePrompt: typeof raw.negativePrompt === 'string' ? raw.negativePrompt.trim().slice(0, 1000) : '',
  };
}

async function readBodyLimited(response, maximumBytes) {
  const declared = Number(response.headers && response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maximumBytes) {
    throw new Error('Die Antwort des Bildservers überschreitet das Größenlimit.');
  }
  if (!response.body || typeof response.body.getReader !== 'function') {
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > maximumBytes) throw new Error('Die Antwort des Bildservers überschreitet das Größenlimit.');
    return bytes;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const result = await reader.read();
      if (result.done) break;
      const chunk = Buffer.from(result.value);
      total += chunk.length;
      if (total > maximumBytes) {
        try { await reader.cancel(); } catch {}
        throw new Error('Die Antwort des Bildservers überschreitet das Größenlimit.');
      }
      chunks.push(chunk);
    }
  } finally {
    try { reader.releaseLock(); } catch {}
  }
  return Buffer.concat(chunks, total);
}

class ImageGenService {
  constructor(options = {}) {
    this.fetchImpl = options.fetchImpl || globalThis.fetch;
    this.localBase = options.localBase || LOCAL;
    this.localCandidates = [...new Set(options.localCandidates || [this.localBase, 'http://127.0.0.1:7861', 'http://127.0.0.1:7862'])];
    this.timeoutMs = clampInteger(options.timeoutMs, 1000, 600000, 300000);
    this.outputDirectory = typeof options.outputDirectory === 'string' && options.outputDirectory
      ? path.resolve(options.outputDirectory)
      : null;
    this.active = null;
  }

  async fetchWithTimeout(url, options, timeoutMs) {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const parentSignal = options && options.signal;
    const abortParent = () => controller.abort();
    if (parentSignal) {
      if (parentSignal.aborted) abortParent();
      else parentSignal.addEventListener('abort', abortParent, { once: true });
    }
    try {
      return await this.fetchImpl(url, { ...options, signal: controller.signal });
    } catch (error) {
      if (parentSignal && parentSignal.aborted) throw new Error('Abgebrochen');
      if (timedOut) throw new Error('Zeitüberschreitung beim Kontakt mit dem lokalen Bildserver.');
      throw error;
    } finally {
      clearTimeout(timer);
      if (parentSignal) parentSignal.removeEventListener('abort', abortParent);
    }
  }

  async status() {
    const checks = await Promise.allSettled(this.localCandidates.map(async endpoint => {
      const response = await this.fetchWithTimeout(endpoint + '/sdapi/v1/progress', { method: 'GET' }, 900);
      return response.ok ? endpoint : null;
    }));
    const available = checks.find(result => result.status === 'fulfilled' && result.value);
    if (available) {
      this.localBase = available.value;
      return { local: true, endpoint: this.localBase, provider: 'Stable Diffusion WebUI / Forge' };
    }
    return {
      local: false,
      endpoint: this.localCandidates[0] || LOCAL,
      provider: 'Stable Diffusion WebUI / Forge',
      message: 'Kein lokaler Bildserver gefunden. Starte Forge oder Stable Diffusion WebUI mit aktivierter --api auf Port 7860, 7861 oder 7862.',
    };
  }

  async generate(raw) {
    const request = validateImageRequest(raw);
    if (this.active) throw new Error('Es wird bereits ein Bild erzeugt. Warte oder brich den Auftrag ab.');
    const controller = new AbortController();
    const active = { controller, timedOut: false };
    this.active = active;
    const timer = setTimeout(() => {
      active.timedOut = true;
      controller.abort();
    }, this.timeoutMs);
    try {
      return await this.generateLocal(request, controller.signal);
    } catch (error) {
      if (controller.signal.aborted && active.timedOut) {
        throw new Error('Zeitüberschreitung beim Erzeugen des Bildes.');
      }
      if (controller.signal.aborted) throw new Error('Abgebrochen');
      if (error instanceof TypeError) {
        throw new Error('Lokaler Bildserver nicht erreichbar. Starte Stable Diffusion WebUI oder Forge mit --api.');
      }
      throw error;
    } finally {
      clearTimeout(timer);
      if (this.active === active) this.active = null;
    }
  }

  async generateLocal(request, signal) {
    const response = await this.fetchImpl(this.localBase + '/sdapi/v1/txt2img', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      signal,
      body: JSON.stringify({
        prompt: request.prompt,
        width: request.width,
        height: request.height,
        steps: request.steps,
        seed: request.seed,
        cfg_scale: request.cfgScale,
        negative_prompt: request.negativePrompt,
        batch_size: 1,
      }),
    });
    if (!response.ok) {
      throw new Error('Lokaler Bildserver antwortet mit Status ' + response.status + '. Prüfe, ob die WebUI-API aktiviert ist.');
    }
    const raw = await readBodyLimited(response, MAX_RESPONSE_BYTES);
    let data;
    try {
      data = JSON.parse(raw.toString('utf8'));
    } catch {
      throw new Error('Der lokale Bildserver hat eine ungültige JSON-Antwort geliefert.');
    }
    let encoded = data && Array.isArray(data.images) ? data.images[0] : null;
    if (typeof encoded !== 'string' || !encoded) {
      throw new Error('Der lokale Bildserver hat kein Bild geliefert.');
    }
    encoded = encoded.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '');
    if (encoded.length > Math.ceil(MAX_IMAGE_BYTES * 4 / 3) + 8 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
      throw new Error('Der lokale Bildserver hat ungültige oder zu große Bilddaten geliefert.');
    }
    const bytes = Buffer.from(encoded, 'base64');
    if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) {
      throw new Error('Das erzeugte Bild überschreitet das Größenlimit.');
    }
    return 'data:image/png;base64,' + bytes.toString('base64');
  }

  async saveGeneratedImage(raw) {
    if (!this.outputDirectory) throw new Error('Der lokale Bildordner ist nicht konfiguriert.');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Bildspeicher-Anfrage ist ungültig.');
    const dataUrl = raw.imageData;
    if (typeof dataUrl !== 'string' || dataUrl.length > Math.ceil(MAX_IMAGE_BYTES * 4 / 3) + 64
      || !dataUrl.startsWith('data:image/png;base64,')) {
      throw new Error('Es wurde kein gültiges PNG-Bild übergeben.');
    }
    const encoded = dataUrl.slice('data:image/png;base64,'.length);
    if (!encoded || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) throw new Error('Die Bilddaten sind ungültig.');
    const bytes = Buffer.from(encoded, 'base64');
    if (!bytes.length || bytes.length > MAX_IMAGE_BYTES
      || bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') {
      throw new Error('Die Bilddaten sind kein gültiges PNG oder überschreiten das Größenlimit.');
    }

    const prompt = typeof raw.prompt === 'string' ? raw.prompt.trim().slice(0, MAX_PROMPT) : '';
    const slug = prompt.toLocaleLowerCase('de')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 44) || 'tasse-ai-bild';
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = stamp + '-' + slug + '-' + randomUUID().slice(0, 8) + '.png';
    await fs.mkdir(this.outputDirectory, { recursive: true });
    const outputPath = path.join(this.outputDirectory, filename);
    await fs.writeFile(outputPath, bytes, { flag: 'wx' });
    return { saved: true, fileName: filename, path: outputPath, bytes: bytes.length };
  }

  async cancel() {
    const current = this.active;
    if (!current) return { cancelled: false };
    current.controller.abort();
    const interrupt = new AbortController();
    const timer = setTimeout(() => interrupt.abort(), 1500);
    try {
      await this.fetchImpl(this.localBase + '/sdapi/v1/interrupt', {
        method: 'POST',
        signal: interrupt.signal,
      });
    } catch {
      // The generation request has already been aborted.
    } finally {
      clearTimeout(timer);
    }
    return { cancelled: true };
  }

  dispose() {
    if (this.active) this.active.controller.abort();
  }
}

module.exports = {
  ImageGenService,
  clampInteger,
  validateImageRequest,
  readBodyLimited,
};

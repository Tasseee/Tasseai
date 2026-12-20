'use strict';

const fsSync = require('node:fs');
const fs = require('node:fs/promises');
const path = require('node:path');

const VIDEO_EXTENSIONS = new Set([".mp4",".mov",".mkv",".webm",".avi",".m4v",".mpg",".mpeg",".m2v",".ts",".m2ts",".mts",".wmv",".flv",".3gp",".ogv",".vob",".mxf",".asf",".f4v"]);
const TEMP_DOWNLOAD_SUFFIXES = ['.crdownload', '.part', '.download'];

class ClipDownloadWatcher {
  constructor(options = {}) {
    if (typeof options.inspectVideo !== 'function') throw new TypeError('inspectVideo muss eine Funktion sein.');
    this.directory = path.resolve(options.directory || path.join(require('node:os').homedir(), 'Downloads'));
    this.inspectVideo = options.inspectVideo;
    this.onEvent = typeof options.onEvent === 'function' ? options.onEvent : () => {};
    this.onScan = typeof options.onScan === 'function' ? options.onScan : () => {};
    this.onCandidateCheck = typeof options.onCandidateCheck === 'function' ? options.onCandidateCheck : () => {};
    this.watchFactory = options.watchFactory || fsSync.watch;
    this.stat = options.stat || fs.lstat;
    this.readDirectory = options.readDirectory || fs.readdir;
    this.wait = options.wait || (milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds)));
    this.now = options.now || Date.now;
    this.timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : 15 * 60 * 1000;
    this.stableIntervalMs = Number(options.stableIntervalMs) > 0 ? Number(options.stableIntervalMs) : 2000;
    this.stableChecks = Math.max(2, Number(options.stableChecks) || 4);
    this.minimumBytes = Math.max(0, Number(options.minimumBytes) || 64 * 1024);
    this.pollIntervalMs = Number(options.pollIntervalMs) > 0 ? Number(options.pollIntervalMs) : Math.min(1000, Math.max(100, this.stableIntervalMs));
    this.watcher = null;
    this.timeoutId = null;
    this.pollId = null;
    this.scanning = false;
    this.active = false;
    this.processing = false;
    this.queue = [];
    this.queued = new Set();
    this.startedAt = 0;
    this.provider = '';
  }

  emit(type, extra = {}) {
    try { this.onEvent({ type, provider: this.provider, directory: this.directory, ...extra }); } catch {}
  }

  start(provider) {
    this.stop();
    this.provider = String(provider || 'video');
    this.startedAt = this.now();
    this.queue = [];
    this.queued.clear();
    this.processing = false;
    fsSync.mkdirSync(this.directory, { recursive: true });
    this.active = true;
    try {
      this.watcher = this.watchFactory(this.directory, { persistent: false }, (_eventType, filename) => {
        if (filename === null || filename === undefined) return;
        this.queueCandidate(String(filename));
      });
      this.watcher.on?.('error', error => {
        if (!this.active) return;
        this.emit('error', { message: 'Der Download-Ordner konnte nicht weiter überwacht werden: ' + (error?.message || 'unbekannter Fehler') });
        this.stop();
      });
    } catch (error) {
      this.active = false;
      throw new Error('Der Windows-Downloads-Ordner konnte nicht überwacht werden: ' + (error?.message || 'unbekannter Fehler'));
    }
    this.timeoutId = setTimeout(() => {
      if (!this.active) return;
      this.emit('timeout', { message: 'Im Downloads-Ordner wurde innerhalb von 15 Minuten kein fertiges Video erkannt.' });
      this.stop();
    }, this.timeoutMs);
    this.pollId = setInterval(() => { void this.scanDirectory(); }, this.pollIntervalMs);
    this.emit('waiting', { message: 'Tasse AI wartet auf den fertigen Video-Download.' });
    void this.scanDirectory();
    return { directory: this.directory, startedAt: this.startedAt };
  }

  stop() {
    this.active = false;
    if (this.timeoutId) clearTimeout(this.timeoutId);
    this.timeoutId = null;
    if (this.pollId) clearInterval(this.pollId);
    this.pollId = null;
    try { this.watcher?.close(); } catch {}
    this.watcher = null;
    this.queue = [];
    this.queued.clear();
  }

  async scanDirectory() {
    if (!this.active || this.scanning) return;
    this.scanning = true;
    try {
      const entries = await this.readDirectory(this.directory);
      try { this.onScan(entries.map(entry => String(entry))); } catch {}
      for (const entry of entries) {
        if (!this.active) break;
        this.queueCandidate(String(entry));
      }
    } catch (error) {
      this.emit('scan-warning', { message: 'Der Downloads-Ordner konnte nicht eingelesen werden: ' + (error?.message || 'unbekannter Fehler') });
    } finally {
      this.scanning = false;
    }
  }

  queueCandidate(filename) {
    const safeName = path.basename(String(filename).replace(/\\/g, '/'));
    const filePath = path.resolve(this.directory, safeName);
    const reason = !this.active ? 'inactive'
      : (!safeName || safeName.startsWith('.') ? 'hidden-or-empty'
        : (!VIDEO_EXTENSIONS.has(path.extname(safeName).toLowerCase()) ? 'unsupported-extension'
          : (path.dirname(filePath).toLowerCase() !== this.directory.toLowerCase() ? 'outside-download-directory'
            : (this.queued.has(filePath) ? 'already-queued' : 'queued'))));
    try { this.onCandidateCheck({ filename: String(filename), safeName, filePath, directory: this.directory, reason, active: this.active, processing: this.processing }); } catch {}
    if (reason !== 'queued') return;
    this.queued.add(filePath);
    this.queue.push(filePath);
    if (!this.processing) void this.processQueue();
  }

  async hasTemporarySibling(filePath) {
    const stem = path.parse(filePath).name.toLowerCase();
    let names = [];
    try { names = await this.readDirectory(this.directory); } catch { return false; }
    return names.some(entry => {
      const name = String(entry).toLowerCase();
      return TEMP_DOWNLOAD_SUFFIXES.some(suffix => name.endsWith(suffix) && name.startsWith(stem));
    });
  }

  async waitUntilStable(filePath) {
    let previousSize = -1;
    let stableCount = 0;
    for (let attempt = 0; attempt < this.stableChecks * 4; attempt += 1) {
      if (!this.active) return false;
      let info;
      try { info = await this.stat(filePath); } catch (error) {
        this.emit('candidate-waiting', { fileName: path.basename(filePath), reason: 'stat failed: ' + (error?.message || 'unknown') });
        return false;
      }
      if (!info.isFile() || info.isSymbolicLink() || info.mtimeMs < this.startedAt - 10000) {
        this.emit('candidate-waiting', { fileName: path.basename(filePath), reason: 'not a recent regular file', size: info.size, modifiedAt: info.mtimeMs, startedAt: this.startedAt });
        return false;
      }
      const downloading = await this.hasTemporarySibling(filePath);
      if (downloading || info.size < this.minimumBytes || info.size !== previousSize) stableCount = 0;
      else stableCount += 1;
      if (stableCount >= this.stableChecks) return true;
      previousSize = info.size;
      await this.wait(this.stableIntervalMs);
    }
    return false;
  }

  async processQueue() {
    if (this.processing || !this.active) return;
    this.processing = true;
    try {
      while (this.active && this.queue.length) {
        const filePath = this.queue.shift();
        try {
          if (!await this.waitUntilStable(filePath)) {
            if (this.active) this.emit('candidate-waiting', { fileName: path.basename(filePath), reason: 'file did not reach stable size checks' });
            continue;
          }
          if (!this.active) break;
          const realPath = await fs.realpath(filePath);
          const realDirectory = await fs.realpath(this.directory);
          const normalisePath = value => process.platform === 'win32' ? path.resolve(value).toLowerCase() : path.resolve(value);
          if (normalisePath(path.dirname(realPath)) !== normalisePath(realDirectory)) continue;
          // Keep the original in-directory path for callers; realpath is only used for canonical containment validation.
          const video = await this.inspectVideo(filePath);
          if (!video || typeof video !== 'object' || !video.path) continue;
          if (!this.active) break;
          this.emit('complete', { video });
          this.stop();
          break;
        } catch (error) {
          if (this.active) this.emit('candidate-rejected', {
            fileName: path.basename(filePath),
            message: error?.message || 'Die Videodatei konnte nicht geprüft werden.',
          });
        } finally {
          this.queued.delete(filePath);
        }
      }
    } finally {
      this.processing = false;
    }
  }
}

module.exports = { ClipDownloadWatcher, VIDEO_EXTENSIONS };

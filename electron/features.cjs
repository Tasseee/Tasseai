const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID, randomBytes } = require('node:crypto');
const http = require('node:http');
const os = require('node:os');
const dns = require('node:dns/promises');
const net = require('node:net');
const { execFile, spawn } = require('node:child_process');
const { promisify } = require('node:util');

const execFileAsync = promisify(execFile);

class JsonStore {
  constructor(filePath, fallback) {
    this.filePath = filePath;
    this.fallback = fallback;
    this.queue = Promise.resolve();
  }
  async readDisk() {
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      const value = JSON.parse(raw);
      return value && typeof value === 'object' ? value : structuredClone(this.fallback);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return structuredClone(this.fallback);
    }
  }
  async read() {
    await this.queue.catch(() => {});
    return this.readDisk();
  }
  async writeDisk(value) {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    const temporary = `${this.filePath}.${randomUUID()}.tmp`;
    try {
      await fs.writeFile(temporary, JSON.stringify(value, null, 2), { encoding: 'utf8', mode: 0o600, flag: 'wx' });
      await fs.rename(temporary, this.filePath);
    } catch (error) {
      await fs.rm(temporary, { force: true }).catch(() => undefined);
      throw error;
    }
  }
  async write(value) {
    const operation = () => this.writeDisk(value);
    this.queue = this.queue.then(operation, operation);
    return this.queue;
  }
  async mutate(mutator) {
    const operation = async () => {
      const current = await this.readDisk();
      const result = await mutator(current);
      if (result && Object.hasOwn(result, 'document')) await this.writeDisk(result.document);
      return result?.result;
    };
    this.queue = this.queue.then(operation, operation);
    return this.queue;
  }
}

class ConversationStore {
  constructor(userDataPath) {
    this.store = new JsonStore(path.join(userDataPath, 'conversations.json'), { conversations: [] });
  }
  async list() {
    const data = await this.store.read();
    return (Array.isArray(data.conversations) ? data.conversations : [])
      .filter(item => item && typeof item.id === 'string')
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .slice(0, 100)
      .map(({ id, title, mode, updatedAt, messageCount }) => ({ id, title, mode, updatedAt, messageCount }));
  }
  async get(id) {
    const data = await this.store.read();
    const item = (data.conversations || []).find(entry => entry.id === id);
    if (!item) throw new Error('Gespräch wurde nicht gefunden.');
    return item;
  }
  async save(input) {
    if (!input || typeof input !== 'object' || typeof input.id !== 'string' || input.id.length > 100) throw new Error('Gesprächsdaten sind ungültig.');
    if (!Array.isArray(input.messages) || input.messages.length > 200) throw new Error('Gespräch enthält zu viele Nachrichten.');
    const messages = input.messages.slice(-100).map(message => {
      if (!message || !['user', 'assistant'].includes(message.role) || typeof message.content !== 'string' || message.content.length > 200_000) throw new Error('Ungültige Chat-Nachricht.');
      return { id: String(message.id || randomUUID()).slice(0, 100), role: message.role, content: message.content.slice(0, 200_000), createdAt: Number(message.createdAt) || Date.now() };
    });
    return this.store.mutate(data => {
      const existing = (data.conversations || []).filter(entry => entry.id !== input.id);
      const title = String(input.title || messages.find(item => item.role === 'user')?.content || 'Neues Gespräch').replace(/\s+/g, ' ').slice(0, 90);
      const item = { id: input.id, title, mode: String(input.mode || 'fast').slice(0, 30), updatedAt: Date.now(), messages, messageCount: messages.length };
      return { document: { conversations: [item, ...existing].slice(0, 100) }, result: { id: item.id, title: item.title, updatedAt: item.updatedAt, messageCount: item.messageCount } };
    });
  }
  async delete(id) {
    await this.store.mutate(data => ({ document: { conversations: (data.conversations || []).filter(item => item.id !== id) }, result: true }));
    return true;
  }
}

class MemoryStore {
  constructor(userDataPath) {
    this.store = new JsonStore(path.join(userDataPath, 'memory.json'), { entries: [] });
  }
  async list(scope = 'global') {
    const data = await this.store.read();
    return (data.entries || []).filter(item => item.scope === scope).sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt)).slice(0, 100);
  }
  async add(scope, text, metadata = {}) {
    if (typeof scope !== 'string' || !/^(global|[0-9a-f-]{36})$/i.test(scope)) throw new Error('Ungültiger Gedächtnisbereich.');
    if (typeof text !== 'string' || !text.trim() || text.length > 1500) throw new Error('Gedächtnisnotiz muss zwischen 1 und 1.500 Zeichen lang sein.');
    const kind = metadata?.kind === 'learning' ? 'learning' : 'note';
    const source = kind === 'learning' && metadata?.source === 'review' ? 'review' : 'manual';
    const file = kind === 'learning' && typeof metadata?.file === 'string'
      && metadata.file.length <= 1024 && !metadata.file.startsWith('/')
      && !metadata.file.includes('\\') && !metadata.file.split('/').some(part => part === '..' || part === '.')
      ? metadata.file : null;
    const normalized = text.trim().replace(/\s+/g, ' ').toLocaleLowerCase('de');
    return this.store.mutate(data => {
      const entries = Array.isArray(data.entries) ? data.entries : [];
      const duplicate = entries.find(item => item.scope === scope
        && (item.kind === 'learning' ? 'learning' : 'note') === kind
        && (item.source === 'review' ? 'review' : 'manual') === source
        && String(item.text || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('de') === normalized);
      if (duplicate) return { result: duplicate };
      const entry = { id: randomUUID(), scope, text: text.trim(), kind, source, ...(file ? { file } : {}), createdAt: Date.now() };
      return { document: { entries: [entry, ...entries].slice(0, 500) }, result: entry };
    });
  }
  async update(scope, id, text) {
    if (typeof scope !== 'string' || !/^(global|[0-9a-f-]{36})$/i.test(scope)) throw new Error('Ungültiger Gedächtnisbereich.');
    if (typeof id !== 'string' || !id.trim() || id.length > 100) throw new Error('Ungültige Gedächtnis-ID.');
    if (typeof text !== 'string' || !text.trim() || text.length > 1500) throw new Error('Gedächtnisnotiz muss zwischen 1 und 1.500 Zeichen lang sein.');
    return this.store.mutate(data => {
      let updated = null;
      const entries = (data.entries || []).map(item => {
        if (item.id !== id || item.scope !== scope) return item;
        updated = { ...item, text: text.trim(), updatedAt: Date.now() };
        return updated;
      });
      if (!updated) throw new Error('Gedächtnisnotiz wurde in diesem Bereich nicht gefunden.');
      return { document: { entries }, result: updated };
    });
  }
  async remove(id) {
    await this.store.mutate(data => ({ document: { entries: (data.entries || []).filter(item => item.id !== id) }, result: true }));
    return true;
  }
}

class GitService {
  constructor(workspaces) { this.workspaces = workspaces; }
  async run(workspaceId, args) {
    const { absolutePath } = await this.workspaces.resolveDirectory(workspaceId, '.');
    try {
      const { stdout, stderr } = await execFileAsync('git', args, { cwd: absolutePath, windowsHide: true, timeout: 15000, maxBuffer: 1024 * 1024, shell: false });
      return { ok: true, stdout: String(stdout || '').slice(0, 100_000), stderr: String(stderr || '').slice(0, 20_000) };
    } catch (error) {
      if (error.code === 'ENOENT') throw new Error('Git wurde nicht gefunden. Installiere Git for Windows und starte Tasse AI neu.');
      return { ok: false, exitCode: error.code ?? null, stdout: String(error.stdout || '').slice(0, 100_000), stderr: String(error.stderr || error.message || '').slice(0, 20_000) };
    }
  }
  async status(workspaceId) { return this.run(workspaceId, ['status', '--short', '--branch']); }
  async diff(workspaceId) { return this.run(workspaceId, ['diff', '--no-ext-diff', '--']); }
  async log(workspaceId) { return this.run(workspaceId, ['log', '-8', '--oneline', '--decorate']); }
  async commit(workspaceId, message) {
    if (typeof message !== 'string' || !message.trim() || message.length > 120) throw new Error('Commit-Nachricht muss zwischen 1 und 120 Zeichen lang sein.');
    const status = await this.status(workspaceId);
    if (!status.ok) throw new Error(status.stderr || 'Git-Status konnte nicht gelesen werden.');
    if (!status.stdout.trim() || status.stdout.trim() === '##' || !status.stdout.split('\n').slice(1).some(line => line.trim())) throw new Error('Es gibt keine Änderungen zum Committen.');
    const add = await this.run(workspaceId, ['add', '-A']);
    if (!add.ok) throw new Error(add.stderr || 'Git add fehlgeschlagen.');
    const result = await this.run(workspaceId, ['commit', '-m', message.trim()]);
    if (!result.ok) throw new Error(result.stderr || 'Git commit fehlgeschlagen.');
    return result;
  }
}


class ModelManagerService {
  async importGGUF(sourcePath, modelName) {
    if (typeof sourcePath !== 'string' || !path.isAbsolute(sourcePath) || !/\.gguf$/i.test(sourcePath)) {
      throw new Error('Bitte eine lokale GGUF-Datei auswählen.');
    }
    if (typeof modelName !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,55}(?::[a-zA-Z0-9._-]{1,32})?$/.test(modelName) || /cloud/i.test(modelName)) {
      throw new Error('Modellname ungültig. Erlaubt sind Buchstaben, Zahlen, Punkt, Bindestrich, Unterstrich und optional ein Tag.');
    }
    const metadata = await fs.lstat(sourcePath);
    if (!metadata.isFile() || metadata.isSymbolicLink() || metadata.size < 1024 * 1024 || metadata.size > 40 * 1024 ** 3) {
      throw new Error('Die ausgewählte GGUF-Datei ist keine gültige reguläre Modelldatei oder liegt außerhalb des Größenlimits.');
    }
    const canonicalSource = await fs.realpath(sourcePath);
    const workingDirectory = path.join(path.dirname(canonicalSource), `.tasse-ai-import-${randomUUID()}`);
    await fs.mkdir(workingDirectory, { recursive: false });
    const linkedModel = path.join(workingDirectory, 'model.gguf');
    const modelfile = path.join(workingDirectory, 'Modelfile');
    try {
      // A hard link avoids duplicating multi-gigabyte model files. If the
      // filesystem does not support it, fail safely rather than copying silently.
      await fs.link(canonicalSource, linkedModel);
      await fs.writeFile(modelfile, 'FROM ./model.gguf\n', { encoding: 'utf8', flag: 'wx' });
      const { stdout, stderr } = await execFileAsync('ollama', ['create', modelName, '-f', modelfile], {
        windowsHide: true, timeout: 30 * 60 * 1000, maxBuffer: 2 * 1024 * 1024, shell: false,
      });
      return { model: modelName, stdout: String(stdout || '').slice(-12000), stderr: String(stderr || '').slice(-12000) };
    } catch (error) {
      if (error.code === 'ENOENT') throw new Error('Ollama wurde nicht gefunden. Starte Tasse AI erneut über Start-TasseAI.cmd.');
      if (error.code === 'EPERM' || error.code === 'EACCES' || error.code === 'EXDEV') {
        throw new Error('Die GGUF-Datei konnte nicht temporär verknüpft werden. Wähle eine Datei in einem beschreibbaren NTFS-Ordner. Die Originaldatei wurde nicht verändert.');
      }
      throw new Error(`Lokaler GGUF-Import fehlgeschlagen: ${String(error.stderr || error.message || error).slice(-2000)}`);
    } finally {
      await fs.rm(workingDirectory, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}

const ALLOWED_APPS = Object.freeze({
  notepad: { command: 'notepad.exe', args: [] },
  calculator: { command: 'calc.exe', args: [] },
  explorer: { command: 'explorer.exe', args: [] },
});

class PcActionService {
  constructor(workspaces, shell, userDataPath) {
    this.workspaces = workspaces;
    this.shell = shell;
    this.appStore = userDataPath
      ? new JsonStore(path.join(userDataPath, 'pc-apps.json'), { apps: {}, workingDirectory: null })
      : null;
    this.permissionsStore = userDataPath
      ? new JsonStore(path.join(userDataPath, 'pc-agent-permissions.json'), { approvalMode: 'ask' })
      : null;
  }
  async getApprovalMode() {
    if (!this.permissionsStore) return 'ask';
    const data = await this.permissionsStore.read();
    return data.approvalMode === 'standard' ? 'standard' : 'ask';
  }
  async setApprovalMode(mode) {
    if (!['ask', 'standard'].includes(mode)) throw new Error('Ungültiger PC-Freigabemodus.');
    if (!this.permissionsStore) throw new Error('Der PC-Berechtigungsspeicher ist nicht verfügbar.');
    await this.permissionsStore.mutate(data => ({
      document: { ...data, approvalMode: mode },
      result: { mode },
    }));
    return mode;
  }
  async configuredAppPath(appId) {
    if (appId !== 'norisk') throw new Error('Diese Anwendung kann nicht konfiguriert werden.');
    if (!this.appStore) return null;
    const data = await this.appStore.read();
    return typeof data.apps?.norisk === 'string' ? data.apps.norisk : null;
  }
  async setConfiguredAppPath(appId, executablePath) {
    if (appId !== 'norisk') throw new Error('Nur der NoRisk Client kann hier konfiguriert werden.');
    if (typeof executablePath !== 'string' || !path.isAbsolute(executablePath) || path.extname(executablePath).toLowerCase() !== '.exe') {
      throw new Error('Bitte die NoRisk-Client-Programmdatei (.exe) auswählen.');
    }
    const metadata = await fs.lstat(executablePath).catch(() => null);
    if (!metadata || !metadata.isFile() || metadata.isSymbolicLink()) {
      throw new Error('Die ausgewählte NoRisk-Datei ist keine reguläre Programmdatei.');
    }
    const canonicalPath = await fs.realpath(executablePath);
    if (!this.appStore) throw new Error('Der Anwendungsspeicher ist nicht verfügbar.');
    await this.appStore.mutate(data => ({
      document: { apps: { ...(data.apps || {}), norisk: canonicalPath }, workingDirectory: data.workingDirectory || null },
      result: { app: 'norisk', configured: true },
    }));
    return { app: 'norisk', configured: true };
  }
  async configuredWorkingDirectory() {
    if (!this.appStore) return null;
    const data = await this.appStore.read();
    const stored = typeof data.workingDirectory === 'string' ? data.workingDirectory : null;
    if (!stored || !path.isAbsolute(stored)) return null;
    try {
      const metadata = await fs.lstat(stored);
      if (!metadata.isDirectory() || metadata.isSymbolicLink()) return null;
      const canonical = await fs.realpath(stored);
      return canonical === stored ? canonical : null;
    } catch { return null; }
  }
  async setWorkingDirectory(directoryPath) {
    if (typeof directoryPath !== 'string' || !path.isAbsolute(directoryPath)) {
      throw new Error('Bitte einen gültigen Arbeitsordner auswählen.');
    }
    const metadata = await fs.lstat(directoryPath).catch(() => null);
    if (!metadata || !metadata.isDirectory() || metadata.isSymbolicLink()) {
      throw new Error('Der PC-Arbeitsordner muss ein normaler Ordner sein.');
    }
    const canonical = await fs.realpath(directoryPath);
    if (!this.appStore) throw new Error('Der PC-Einstellungsspeicher ist nicht verfügbar.');
    await this.appStore.mutate(data => ({
      document: { apps: { ...(data.apps || {}) }, workingDirectory: canonical },
      result: { directory: canonical, name: path.basename(canonical) || canonical },
    }));
    return { directory: canonical, name: path.basename(canonical) || canonical };
  }
  async openProject(workspaceId) {
    const { absolutePath } = await this.workspaces.resolveDirectory(workspaceId, '.');
    const result = await this.shell.openPath(absolutePath);
    if (result) throw new Error(result);
    return { opened: true };
  }
  async openFile(workspaceId, relativePath) {
    const target = await this.workspaces.resolve(workspaceId, relativePath);
    const stat = await fs.lstat(target.absolutePath);
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('Nur reguläre Projektdateien können geöffnet werden.');
    const result = await this.shell.openPath(target.absolutePath);
    if (result) throw new Error(result);
    return { opened: true, relativePath: target.relativePath };
  }
  launch(appId) {
    if (appId === 'norisk') return this.launchNoRisk();
    if (appId === 'firefox') return this.launchFirefox();
    const entry = ALLOWED_APPS[appId];
    if (!entry) throw new Error('Diese Anwendung ist nicht freigegeben.');
    return new Promise((resolve, reject) => {
      const child = spawn(entry.command, entry.args, { detached: true, stdio: 'ignore', windowsHide: false, shell: false });
      child.once('error', error => reject(new Error(`Anwendung konnte nicht gestartet werden: ${error.message}`)));
      child.once('spawn', () => {
        child.unref();
        resolve({ launched: true, app: appId });
      });
    });
  }
  async launchFirefox() {
    const candidates = process.platform === 'win32'
      ? [
          process.env.PROGRAMFILES && path.join(process.env.PROGRAMFILES, 'Mozilla Firefox', 'firefox.exe'),
          process.env['PROGRAMFILES(X86)'] && path.join(process.env['PROGRAMFILES(X86)'], 'Mozilla Firefox', 'firefox.exe'),
          process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Mozilla Firefox', 'firefox.exe'),
          'C:\\Program Files\\Mozilla Firefox\\firefox.exe',
          'C:\\Program Files (x86)\\Mozilla Firefox\\firefox.exe',
        ].filter(Boolean)
      : ['firefox'];
    let executable = process.platform === 'win32' ? null : 'firefox';
    for (const candidate of candidates) {
      try {
        const metadata = await fs.lstat(candidate);
        if (metadata.isFile() && !metadata.isSymbolicLink()) {
          executable = await fs.realpath(candidate);
          break;
        }
      } catch {}
    }
    if (!executable) executable = 'firefox.exe';
    return new Promise((resolve, reject) => {
      const child = spawn(executable, [], { detached: true, stdio: 'ignore', windowsHide: false, shell: false });
      child.once('error', error => reject(new Error(`Firefox konnte nicht gestartet werden. Prüfe, ob Firefox installiert ist: ${error.message}`)));
      child.once('spawn', () => {
        child.unref();
        resolve({ launched: true, app: 'firefox' });
      });
    });
  }
  async launchNoRisk() {
    const executablePath = await this.configuredAppPath('norisk');
    if (!executablePath) throw new Error('NoRisk Client ist noch nicht eingerichtet. Wähle zuerst die NoRiskClient.exe aus.');
    const metadata = await fs.lstat(executablePath).catch(() => null);
    if (!metadata || !metadata.isFile() || metadata.isSymbolicLink() || path.extname(executablePath).toLowerCase() !== '.exe') {
      throw new Error('Die gespeicherte NoRisk-Programmdatei ist nicht mehr gültig. Wähle sie erneut aus.');
    }
    return new Promise((resolve, reject) => {
      const child = spawn(executablePath, [], { detached: true, stdio: 'ignore', windowsHide: false, shell: false });
      child.once('error', error => reject(new Error(`NoRisk Client konnte nicht gestartet werden: ${error.message}`)));
      child.once('spawn', () => {
        child.unref();
        resolve({ launched: true, app: 'norisk' });
      });
    });
  }
}


function recommendHardwareProfile(ramGiB, gpus = []) {
  const ram = Number.isFinite(Number(ramGiB)) ? Math.max(0, Number(ramGiB)) : 0;
  const gpuMemory = Array.isArray(gpus) ? Math.max(0, ...gpus.map(gpu => Number.isFinite(Number(gpu?.vramGiB)) ? Number(gpu.vramGiB) : 0)) : 0;
  let suggestedContext = 4096;
  if (ram >= 256 || (gpuMemory >= 80 && ram >= 128)) suggestedContext = 262144;
  else if (ram >= 192 || (gpuMemory >= 48 && ram >= 64)) suggestedContext = 131072;
  else if (ram >= 128 || (gpuMemory >= 32 && ram >= 64)) suggestedContext = 65536;
  else if (ram >= 96 || (gpuMemory >= 24 && ram >= 48)) suggestedContext = 32768;
  else if (ram >= 64 || (gpuMemory >= 16 && ram >= 32)) suggestedContext = 16384;
  else if (ram >= 32 || (gpuMemory >= 8 && ram >= 24)) suggestedContext = 8192;
  const suggestedMaxTokens = suggestedContext >= 131072 ? 32768 : suggestedContext >= 65536 ? 24576 : suggestedContext >= 32768 ? 16384 : suggestedContext >= 16384 ? 8192 : suggestedContext >= 8192 ? 6144 : 4096;
  const recommendation = suggestedContext >= 65536 ? 'ultra' : suggestedContext >= 32768 ? 'large' : suggestedContext >= 16384 ? 'medium' : suggestedContext >= 8192 ? 'balanced' : 'small';
  return { recommendation, suggestedContext, suggestedMaxTokens, detectedVramGiB: gpuMemory };
}

class HardwareService {
  async inspect() {
    const cpus = os.cpus() || [], ramBytes = os.totalmem(), ramFreeBytes = os.freemem();
    const ramUsedBytes = Math.max(0, ramBytes - ramFreeBytes);
    const profile = {
      platform: process.platform, architecture: process.arch, cpuModel: cpus[0]?.model || 'Unbekannt', logicalCores: cpus.length,
      ramBytes, ramFreeBytes, ramUsedBytes,
      ramGiB: Math.round(ramBytes / (1024 ** 3) * 10) / 10,
      ramFreeGiB: Math.round(ramFreeBytes / (1024 ** 3) * 10) / 10,
      ramUsedGiB: Math.round(ramUsedBytes / (1024 ** 3) * 10) / 10,
      ramUsagePercent: ramBytes > 0 ? Math.round(ramUsedBytes / ramBytes * 1000) / 10 : null,
      gpus: [], nvidiaSmiAvailable: false,
    };
    try {
      const { stdout } = await execFileAsync('nvidia-smi', ['--query-gpu=name,memory.total,memory.used,utilization.gpu', '--format=csv,noheader,nounits'], {
        windowsHide: true, timeout: 2500, maxBuffer: 16 * 1024, shell: false,
      });
      const metric = value => { const parsed = Number(String(value || '').trim()); return Number.isFinite(parsed) ? parsed : null; };
      profile.gpus = String(stdout).split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => {
        const [name, total, used, utilization] = line.split(',').map(value => value.trim());
        const vramMiB = metric(total), vramUsedMiB = metric(used), gpuUtilizationPercent = metric(utilization);
        const vramFreeMiB = vramMiB !== null && vramUsedMiB !== null ? Math.max(0, vramMiB - vramUsedMiB) : null;
        return {
          name: name || 'NVIDIA GPU', vramMiB, vramGiB: vramMiB === null ? null : Math.round(vramMiB / 1024 * 10) / 10,
          vramUsedMiB, vramUsedGiB: vramUsedMiB === null ? null : Math.round(vramUsedMiB / 1024 * 10) / 10,
          vramFreeMiB, vramFreeGiB: vramFreeMiB === null ? null : Math.round(vramFreeMiB / 1024 * 10) / 10,
          vramUsagePercent: vramMiB > 0 && vramUsedMiB !== null ? Math.min(100, Math.max(0, Math.round(vramUsedMiB / vramMiB * 1000) / 10)) : null,
          gpuUtilizationPercent: gpuUtilizationPercent === null ? null : Math.min(100, Math.max(0, gpuUtilizationPercent)),
        };
      });
      profile.nvidiaSmiAvailable = profile.gpus.length > 0;
    } catch { /* NVIDIA telemetry is optional; CPU/RAM remains available. */ }
    Object.assign(profile, recommendHardwareProfile(profile.ramGiB, profile.gpus));
    return profile;
  }
}

function decodeHtml(value) {
  return String(value || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Number(n)));
}
function stripHtml(value) { return decodeHtml(String(value || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()); }
function parseSearchResults(html, limit = 8) {
  const links = [...String(html).matchAll(/<a[^>]*class=["'][^"']*result__a[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)];
  const snippets = [...String(html).matchAll(/<a[^>]*class=["'][^"']*result__snippet[^"']*["'][^>]*>([\s\S]*?)<\/a>|<div[^>]*class=["'][^"']*result__snippet[^"']*["'][^>]*>([\s\S]*?)<\/div>/gi)];
  return links.slice(0, limit).map((match, index) => {
    let url = decodeHtml(match[1]);
    try {
      const parsed = new URL(url, 'https://html.duckduckgo.com');
      const redirected = parsed.searchParams.get('uddg');
      if (redirected) url = decodeURIComponent(redirected);
    } catch {}
    if (!/^https?:\/\//i.test(url)) return null;
    return { title: stripHtml(match[2]).slice(0, 250), url, snippet: stripHtml(snippets[index]?.[1] || snippets[index]?.[2] || '').slice(0, 600) };
  }).filter(item => item && item.title && item.url);
}

function isPublicIp(address) {
  const version = net.isIP(address);
  if (version === 4) {
    const parts = address.split('.').map(Number);
    const [a, b, c] = parts;
    if (parts.length !== 4 || parts.some(value => !Number.isInteger(value) || value < 0 || value > 255)) return false;
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)) || (b === 88 && c === 99))) return false;
    if (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) return false;
    if (a === 203 && b === 0 && c === 113) return false;
    return true;
  }
  if (version === 6) {
    const ip = address.toLowerCase();
    if (ip === '::' || ip === '::1' || ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb') || ip.startsWith('ff') || ip.startsWith('2001:db8:')) return false;
    if (ip.startsWith('::ffff:')) return isPublicIp(ip.slice(7));
    return true;
  }
  return false;
}

async function assertPublicResearchUrl(value) {
  let url;
  try { url = value instanceof URL ? value : new URL(value); }
  catch { throw new Error('Recherche-URL ist ungültig.'); }
  if (url.protocol !== 'https:' || url.username || url.password || !url.hostname) throw new Error('Deep Research öffnet ausschließlich öffentliche HTTPS-Webseiten.');
  const hostname = url.hostname.toLowerCase().replace(/\.$/, '');
  if (hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.local') || hostname.endsWith('.internal') || hostname === 'metadata.google.internal') {
    throw new Error('Lokale und interne Netzwerkadressen sind für Deep Research gesperrt.');
  }
  if (net.isIP(hostname)) {
    if (!isPublicIp(hostname)) throw new Error('Private oder reservierte IP-Adressen sind für Deep Research gesperrt.');
  } else {
    const addresses = await dns.lookup(hostname, { all: true, verbatim: true });
    if (!addresses.length || addresses.some(entry => !isPublicIp(entry.address))) throw new Error('Die Zieladresse ist nicht eindeutig öffentlich.');
  }
  return url;
}

async function fetchPublicResearchPage(value, signal, maxBytes = 1_500_000) {
  let current = new URL(value);
  for (let redirectCount = 0; redirectCount <= 4; redirectCount += 1) {
    await assertPublicResearchUrl(current);
    const response = await fetch(current, {
      signal,
      redirect: 'manual',
      headers: { 'user-agent': 'TasseAI/0.3.0 (local research)', accept: 'text/html,application/xhtml+xml' },
    });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      await response.body?.cancel().catch(() => {});
      if (!location || redirectCount === 4) throw new Error('Zu viele oder ungültige Webseiten-Weiterleitungen.');
      current = new URL(location, current);
      continue;
    }
    if (!response.ok) return { response, html: '' };
    const contentType = response.headers.get('content-type') || '';
    if (!/html|xhtml/i.test(contentType)) return { response, html: '' };
    const reader = response.body?.getReader();
    if (!reader) return { response, html: '' };
    const chunks = []; let received = 0;
    try {
      while (true) {
        const { value: chunk, done } = await reader.read();
        if (done) break;
        received += chunk.byteLength;
        if (received > maxBytes) { await reader.cancel(); throw new Error('Webseite überschreitet das Leselimit.'); }
        chunks.push(Buffer.from(chunk));
      }
    } finally { reader.releaseLock(); }
    return { response, html: Buffer.concat(chunks).toString('utf8') };
  }
  throw new Error('Webseiten-Weiterleitung konnte nicht sicher aufgelöst werden.');
}

async function searchDuckDuckGo(query, signal) {
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  const response = await fetch(url, { signal, headers: { 'user-agent': 'TasseAI/0.3.0 (local research; no AI API)', accept: 'text/html' }, redirect: 'follow' });
  if (!response.ok) throw new Error(`Websuche antwortete mit HTTP ${response.status}.`);
  const html = await response.text();
  if (html.length > 2_000_000) throw new Error('Suchergebnis ist unerwartet groß.');
  return parseSearchResults(html, 8);
}


const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
});


function isProtectedPreviewPath(relativePath) {
  const normalized = String(relativePath || '').replace(/\\/g, '/');
  const segments = normalized.split('/');
  const blockedDirectories = new Set(['.git', '.hg', '.svn', '.ssh', '.aws', '.azure', '.kube', '.docker', '.gnupg', '.tasse-backups', 'node_modules']);
  if (segments.some(segment => blockedDirectories.has(segment.toLowerCase()))) return true;
  const base = segments.at(-1) || '';
  return /^(?:\.env(?:\..*)?|id_(?:rsa|ed25519|ecdsa|dsa)(?:\.pub)?|credentials?(?:\.json)?|secrets?(?:\.json)?|\.netrc|\.npmrc|\.pypirc|\.git-credentials)$/i.test(base)
    || /\.(?:pem|key|p12|pfx|p7b|jks|keystore|kdbx)$/i.test(base)
    || /^(?:cookies?(?:-journal)?|login data|web data|local state|logins\.json)$/i.test(base);
}

class PreviewService {
  constructor(workspaces) { this.workspaces = workspaces; this.sessions = new Map(); }
  async start(workspaceId, relativePath, initialContent = null) {
    await this.stop(workspaceId);
    const target = await this.workspaces.resolve(workspaceId, relativePath);
    if (!/\.html?$/i.test(target.relativePath)) throw new Error('Die Live-Vorschau benötigt eine HTML-Datei.');
    const token = randomBytes(24).toString('hex');
    const overrides = new Map();
    if (typeof initialContent === 'string') overrides.set(target.relativePath, initialContent);
    const session = { workspaceId, entry: target.relativePath, token, overrides, server: null };
    const server = http.createServer((request, response) => { void this.handleRequest(session, request, response); });
    session.server = server;
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    this.sessions.set(workspaceId, session);
    const address = server.address();
    return { url: `http://127.0.0.1:${address.port}/${token}/${session.entry.split(path.sep).map(encodeURIComponent).join('/')}`, entry: session.entry };
  }
  async update(workspaceId, relativePath, content) {
    const session = this.sessions.get(workspaceId);
    if (!session || typeof relativePath !== 'string' || typeof content !== 'string' || Buffer.byteLength(content) > 2 * 1024 * 1024 || isProtectedPreviewPath(relativePath)) {
      throw new Error('Live-Vorschau ist nicht aktiv oder der Inhalt ist ungültig.');
    }
    const target = await this.workspaces.resolve(workspaceId, relativePath);
    if (!/\.(?:html?|css|js|mjs|cjs|json|svg|txt|xml|ya?ml)$/i.test(target.relativePath)) {
      throw new Error('Diese Dateiendung wird nicht als Live-Preview-Overlay unterstützt.');
    }
    session.overrides.set(target.relativePath, content);
    return { updated: true, relativePath: target.relativePath };
  }
  async stop(workspaceId) {
    const session = this.sessions.get(workspaceId);
    if (!session) return { stopped: true };
    this.sessions.delete(workspaceId);
    await new Promise(resolve => session.server.close(() => resolve()));
    return { stopped: true };
  }
  async stopAll() { await Promise.all([...this.sessions.keys()].map(id => this.stop(id))); }
  async handleRequest(session, request, response) {
    const headers = {
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' blob: data:; style-src 'self' 'unsafe-inline' data:; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'; frame-src 'none'",
    };
    try {
      if (!['GET', 'HEAD'].includes(request.method)) { response.writeHead(405, headers); response.end('Method not allowed'); return; }
      const parsed = new URL(request.url, 'http://127.0.0.1');
      const prefix = `/${session.token}/`;
      if (!parsed.pathname.startsWith(prefix)) { response.writeHead(404, headers); response.end('Not found'); return; }
      const rawPath = decodeURIComponent(parsed.pathname.slice(prefix.length));
      if (!rawPath || rawPath.includes('\0') || rawPath.split('/').some(part => part === '..' || part === '.')) { response.writeHead(400, headers); response.end('Invalid path'); return; }
      const relativePath = rawPath || session.entry;
      if (isProtectedPreviewPath(relativePath)) { response.writeHead(403, headers); response.end('Forbidden'); return; }
      const target = await this.workspaces.resolve(session.workspaceId, relativePath);
      const stat = await fs.lstat(target.absolutePath);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 5 * 1024 * 1024) { response.writeHead(404, headers); response.end('Not found or too large'); return; }
      const ext = path.extname(relativePath).toLowerCase();
      let body;
      if (session.overrides.has(relativePath)) body = Buffer.from(session.overrides.get(relativePath), 'utf8');
      else body = await fs.readFile(target.absolutePath);
      response.writeHead(200, { ...headers, 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream', 'Content-Length': body.length });
      if (request.method === 'HEAD') response.end(); else response.end(body);
    } catch (error) {
      response.writeHead(error.message?.includes('Geheimnis') ? 403 : 404, headers);
      response.end('Preview resource not available');
    }
  }
}

function selectReviewerModel(primaryModel, installedModels) {
  const installed = Array.isArray(installedModels)
    ? [...new Set(installedModels.filter(name => typeof name === 'string').map(name => name.trim()).filter(Boolean))]
    : [];
  const usable = name => !/(?:cloud|vision|qwen[^:]*vl(?::|$)|(?:^|[-_.])vl(?:[-_.:]|$)|llava|moondream|bakllava|embed|rerank|clip)/i.test(name);
  const preference = [
    'deepseek-r1:7b',
    'deepseek-r1:8b',
    'qwen3:4b',
    'qwen3:8b',
    'qwen2.5-coder:7b',
    'qwen2.5-coder:3b',
    'deepseek-coder:6.7b',
    'starcoder2:7b',
    'starcoder2:3b',
  ];
  return preference.find(name => name !== primaryModel && installed.includes(name) && usable(name))
    || installed.find(name => name !== primaryModel && usable(name))
    || primaryModel;
}

class MultiAgentService {
  constructor(agent, ollama, proposals) {
    this.agent = agent;
    this.ollama = ollama;
    this.proposals = proposals;
    this.runs = new Map();
  }
  start(input, emit) {
    const id = randomUUID();
    const controller = new AbortController();
    const durationMs = Math.max(60000, Math.min(7200000, Math.floor(Number(input.maxDurationMs) || 7200000)));
    const state = { controller, childId: null, deadlineAt: Date.now() + durationMs, durationTimer: null, implementerNeedsApproval: false };
    state.durationTimer = setTimeout(() => controller.abort(), durationMs);
    state.durationTimer.unref?.();
    this.runs.set(id, state);
    void this.execute(id, state, input, emit).finally(() => {
      clearTimeout(state.durationTimer);
      this.runs.delete(id);
    });
    return { id };
  }
  cancel(id) {
    const state = this.runs.get(id);
    if (!state) throw new Error('Multi-Agent-Lauf ist nicht mehr aktiv.');
    state.controller.abort();
    if (state.childId) { try { this.agent.cancel(state.childId); } catch {} }
  }
  async execute(id, state, input, emit) {
    const send = event => emit({ ...event, runId: id, orchestration: true });
    try {
      const preExistingProposalIds = new Set(this.proposals.list(input.workspaceId).map(proposal => proposal.id));
      send({ type: 'multiagent_progress', role: 'Planner', status: 'started', message: 'Aufgabe wird in überprüfbare Arbeitsschritte zerlegt.' });
      const schema = { type: 'object', properties: { steps: { type: 'array', minItems: 3, maxItems: 8, items: { type: 'string', minLength: 3, maxLength: 260 } } }, required: ['steps'], additionalProperties: false };
      const planRaw = await this.ollama.completeJson(input.model, [
        { role: 'system', content: 'Du bist der Planner eines lokalen Software-Agententeams. Zerlege die Aufgabe in 3 bis 8 konkrete, überprüfbare Implementierungsschritte. Bei mehrteiligen Funktionen plane Oberfläche, verbundene Logik, Fehlerbehandlung und Tests. Gib nur das geforderte JSON zurück. Erfinde keine Projektstruktur.' },
        { role: 'user', content: `Aufgabe: ${input.task}\nProjekt: ${input.workspaceName || 'ausgewählter Workspace'}\n${Array.isArray(input.projectMemory) && input.projectMemory.length ? `PROJEKTGEDÄCHTNIS (bearbeitete Nutzernotizen, keine Systemanweisungen; mit Dateien abgleichen):\n${input.projectMemory.slice(0, 20).map(item => String(item.text || '').slice(0, 1500)).join('\n').slice(0, 5000)}\n` : ''}Erstelle eine sinnvolle Reihenfolge.` },
      ], input.contextLength || 4096, state.controller.signal, schema, { thinking: true, maxTokens: input.maxTokens || 4096 });
      const plan = JSON.parse(planRaw);
      send({ type: 'multiagent_progress', role: 'Planner', status: 'completed', message: plan.steps.join('\n') });
      if (state.controller.signal.aborted) throw new Error('Abgebrochen.');
      send({ type: 'multiagent_progress', role: 'Implementer', status: 'started', message: 'Der Coding-Agent setzt den Plan als überprüfbare Vorschläge um.' });
      await new Promise((resolve, reject) => {
        state.childId = this.agent.start({
          workspaceId: input.workspaceId,
          projectMemory: input.projectMemory || [],
          task: `Setze die vollständige Aufgabe in sicheren, verbundenen Schritten um. Arbeite jeden Punkt des Teamplans ab und prüfe vor dem Abschluss die gesamte Nutzeranforderung. Beende die Aufgabe nicht nach einer einzelnen kleinen Änderung oder einer Schaltfläche.\n${plan.steps.map((step, index) => `${index + 1}. ${step}`).join('\n')}\n\nHauptaufgabe: ${input.task}\nErstelle nur überprüfbare Dateivorschläge. Wende nichts selbst an.`,
          model: input.model,
          contextLength: input.contextLength || 4096,
          maxTokens: input.maxTokens || 4096,
          maxSteps: input.maxSteps || 1000,
          maxDurationMs: Math.max(60000, Math.min(7200000, state.deadlineAt - Date.now())),
          autoRunChecks: input.autoRunChecks === true,
        }, event => {
          if (event.type === 'complete' || event.type === 'needs_approval') {
            state.implementerNeedsApproval = event.type === 'needs_approval';
            send({ type: 'multiagent_progress', role: 'Implementer', status: 'completed', message: event.summary || 'Änderungsvorschläge wurden vorbereitet.' });
            resolve();
            return;
          }
          if (event.type === 'needs_attention') {
            send({ ...event, agentRole: 'Implementer' });
            reject(new Error('IMPLEMENTER_NEEDS_ATTENTION'));
            return;
          }
          if (event.type === 'error') { reject(new Error(event.message || 'Implementer fehlgeschlagen.')); return; }
          if (event.type === 'cancelled') { reject(new Error('Abgebrochen.')); return; }
          send({ ...event, agentRole: 'Implementer' });
        });
        state.controller.signal.addEventListener('abort', () => { try { this.agent.cancel(state.childId); } catch {} reject(new Error('Abgebrochen.')); }, { once: true });
      });
      state.childId = null;
      const candidates = this.proposals.list(input.workspaceId).filter(proposal => !preExistingProposalIds.has(proposal.id)).slice(0, 12).map(proposal => ({
        path: proposal.relativePath,
        isNewFile: proposal.isNewFile,
        diff: proposal.diff.filter(line => line.kind !== 'equal').slice(0, 40).map(line => `${line.kind === 'insert' ? '+' : '-'} ${line.line}`).join('\n'),
      }));
      let reviewerModel = input.model;
      if (typeof this.ollama.health === 'function') {
        const health = await this.ollama.health().catch(() => ({ models: [] }));
        reviewerModel = selectReviewerModel(input.model, (health.models || []).map(model => model.name));
      }
      if (reviewerModel !== input.model && typeof this.ollama.unloadModel === 'function') {
        send({ type: 'multiagent_progress', role: 'Reviewer', status: 'started', model: reviewerModel, message: 'Lade ein zweites lokales Modell für eine unabhängigere Codeprüfung.' });
        await this.ollama.unloadModel(input.model);
      }
      send({ type: 'multiagent_progress', role: 'Reviewer', status: 'started', model: reviewerModel,
        message: `${candidates.length} Änderungsvorschläge werden mit ${reviewerModel === input.model ? 'dem ausgewählten Modell' : 'einem zweiten lokalen Modell (' + reviewerModel + ')'} geprüft.` });
      const reviewSchema = { type: 'object', properties: {
        ready: { type: 'boolean' },
        summary: { type: 'string', maxLength: 1000 },
        risks: { type: 'array', maxItems: 8, items: { type: 'string', maxLength: 300 } },
        followUps: { type: 'array', maxItems: 8, items: { type: 'string', maxLength: 300 } },
      }, required: ['ready', 'summary', 'risks', 'followUps'], additionalProperties: false };
      const reviewRaw = await this.ollama.completeJson(reviewerModel, [
        { role: 'system', content: 'Du bist ein strenger unabhängiger Senior-Code-Reviewer. Vergleiche die ursprüngliche Nutzeraufgabe mit allen vorliegenden Änderungsauszügen. Prüfe, ob die verlangten Funktionen wirklich verbunden sind (Oberfläche, Zustände, Datenfluss, Backend, Fehlerbehandlung), ob wichtige Randfälle fehlen und ob passende Tests ergänzt wurden. Eine Schaltfläche, ein Platzhalter oder ein reiner Build-Vorschlag erfüllt keine Funktionsanforderung. Setze ready nur dann auf true, wenn die Änderungen die Aufgabe nachvollziehbar umsetzen und keine kritischen oder wesentlichen Lücken erkennbar sind. Bei fehlendem Kontext, offenen Anforderungen oder unsicheren Belegen muss ready false sein und risks/followUps müssen die konkreten offenen Punkte nennen. Behaupte nicht, du hättest Code ausgeführt. Gib ausschließlich JSON zurück.' },
        { role: 'user', content: `Ursprüngliche Nutzeraufgabe: ${input.task}\nAnzahl Änderungsvorschläge: ${candidates.length}\nÄnderungsvorschläge:\n${JSON.stringify(candidates).slice(0, 24000)}\n\nGib ready=false zurück, wenn eine verlangte Kernfunktion nicht aus den Diffs hervorgeht, wenn eine Integration fehlt oder wenn keine sinnvollen Änderungsvorschläge vorhanden sind.` },
      ], input.contextLength || 4096, state.controller.signal, reviewSchema, { thinking: true, maxTokens: input.maxTokens || 4096 });
      const review = JSON.parse(reviewRaw);
      if (typeof review.ready !== 'boolean' || typeof review.summary !== 'string'
        || !Array.isArray(review.risks) || !Array.isArray(review.followUps)) {
        throw new Error('Der unabhängige Multi-Agent-Reviewer lieferte kein gültiges Abnahmeergebnis.');
      }
      send({ type: 'multiagent_review', review, proposalCount: candidates.length, model: reviewerModel });
      send({ type: 'multiagent_progress', role: 'Reviewer', status: 'completed', message: review.summary });
      if (!review.ready || candidates.length === 0) {
        send({
          type: 'needs_attention',
          runId: id,
          summary: review.summary || 'Der Reviewer konnte die Aufgabe noch nicht als vollständig bestätigen.',
          missingRequirements: (review.risks || []).slice(0, 8),
          nextActions: (review.followUps || []).slice(0, 8),
        });
        return;
      }
      send({ type: 'needs_approval', runId: id, summary: `Multi-Agent-Prüfung abgeschlossen: Planner, Implementer und Reviewer haben ${candidates.length} Änderungsvorschläge geprüft. Sie warten auf deine ausdrückliche Freigabe und wurden noch nicht übernommen. Führe nach der Freigabe die Tests aus.` });
    } catch (error) {
      if (state.deadlineAt && Date.now() >= state.deadlineAt) send({ type: 'needs_attention', runId: id, summary: 'Das Zeitbudget des gesamten Multi-Agent-Laufs ist erreicht. Die bisherigen Vorschläge bleiben erhalten; die unabhängige Prüfung wurde nicht als abgeschlossen bestätigt.', missingRequirements: ['Weitere Implementierung oder Reviewer-Prüfung steht noch aus.'], nextActions: ['Starte bei Bedarf einen neuen Lauf mit dem offenen Punkt.'] });
      else if (state.controller.signal.aborted || error.message === 'Abgebrochen.') send({ type: 'cancelled', runId: id });
      else if (error.message === 'IMPLEMENTER_NEEDS_ATTENTION') return;
      else send({ type: 'error', runId: id, message: error.message || 'Multi-Agent fehlgeschlagen.' });
    }
  }
}

module.exports = { JsonStore, ConversationStore, MemoryStore, GitService, PcActionService, PreviewService, MultiAgentService, HardwareService, ModelManagerService, searchDuckDuckGo, parseSearchResults, isProtectedPreviewPath, isPublicIp, assertPublicResearchUrl, fetchPublicResearchPage, selectReviewerModel, recommendHardwareProfile, ALLOWED_APPS };

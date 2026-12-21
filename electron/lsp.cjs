'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { pathToFileURL } = require('node:url');

const MAX_LSP_MESSAGE_BYTES = 4 * 1024 * 1024;
const MAX_LSP_BUFFER_BYTES = MAX_LSP_MESSAGE_BYTES + 64 * 1024;
const CLIENT_METHODS = new Set([
  'initialize', 'initialized', 'shutdown', 'exit',
  'textDocument/didOpen', 'textDocument/didChange', 'textDocument/didClose',
  'textDocument/completion', 'textDocument/definition', 'textDocument/hover',
]);

const LANGUAGE_SERVERS = Object.freeze({
  javascript: Object.freeze({ name: 'TypeScript Language Server', command: 'typescript-language-server', args: ['--stdio'] }),
  typescript: Object.freeze({ name: 'TypeScript Language Server', command: 'typescript-language-server', args: ['--stdio'] }),
  python: Object.freeze({ name: 'Pyright Language Server', command: 'pyright-langserver', args: ['--stdio'] }),
  rust: Object.freeze({ name: 'rust-analyzer', command: 'rust-analyzer', args: [] }),
  go: Object.freeze({ name: 'gopls', command: 'gopls', args: ['serve'] }),
  c: Object.freeze({ name: 'clangd', command: 'clangd', args: [] }),
  cpp: Object.freeze({ name: 'clangd', command: 'clangd', args: [] }),
  lua: Object.freeze({ name: 'Lua Language Server', command: 'lua-language-server', args: [] }),
});

class LspFrameParser {
  constructor() {
    this.buffer = Buffer.alloc(0);
  }

  push(chunk) {
    const incoming = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    if (this.buffer.length + incoming.length > MAX_LSP_BUFFER_BYTES) {
      this.buffer = Buffer.alloc(0);
      throw new Error('Language-Server-Ausgabe überschreitet das Pufferlimit.');
    }
    this.buffer = Buffer.concat([this.buffer, incoming]);
    const messages = [];

    while (this.buffer.length) {
      const headerEnd = this.buffer.indexOf('\r\n\r\n');
      if (headerEnd < 0) {
        if (this.buffer.length > 16 * 1024) throw new Error('Ungültiger LSP-Header: Header ist zu groß.');
        break;
      }
      const header = this.buffer.subarray(0, headerEnd).toString('ascii');
      const lengthMatch = header.match(/(?:^|\r\n)Content-Length:\s*(\d+)\s*(?:\r\n|$)/i);
      if (!lengthMatch) throw new Error('Ungültiger LSP-Header: Content-Length fehlt.');
      const length = Number(lengthMatch[1]);
      if (!Number.isSafeInteger(length) || length < 1 || length > MAX_LSP_MESSAGE_BYTES) {
        throw new Error('Ungültige LSP-Nachrichtengröße.');
      }
      const messageStart = headerEnd + 4;
      const messageEnd = messageStart + length;
      if (this.buffer.length < messageEnd) break;
      const body = this.buffer.subarray(messageStart, messageEnd).toString('utf8');
      let parsed;
      try {
        parsed = JSON.parse(body);
      } catch {
        throw new Error('Language-Server sendet ungültiges JSON.');
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Language-Server sendet eine ungültige JSON-RPC-Nachricht.');
      }
      messages.push(parsed);
      this.buffer = this.buffer.subarray(messageEnd);
    }
    return messages;
  }
}

function encodeLspFrame(message) {
  if (!message || typeof message !== 'object' || Array.isArray(message) || message.jsonrpc !== '2.0') {
    throw new Error('LSP-Frame benötigt ein gültiges JSON-RPC-2.0-Objekt.');
  }
  const body = Buffer.from(JSON.stringify(message), 'utf8');
  if (!body.length || body.length > MAX_LSP_MESSAGE_BYTES) throw new Error('LSP-Nachricht ist leer oder zu groß.');
  return Buffer.concat([Buffer.from('Content-Length: ' + body.length + '\r\n\r\n', 'ascii'), body]);
}

function normalizeLanguage(language) {
  const value = String(language || '').trim().toLowerCase();
  if (!Object.hasOwn(LANGUAGE_SERVERS, value)) throw new Error('Für diese Sprache ist kein LSP-Adapter konfiguriert.');
  return value;
}

function isSafeCommandPath(commandPath) {
  return typeof commandPath === 'string'
    && path.isAbsolute(commandPath)
    && !/[\r\n"<>|&^%!]/.test(commandPath);
}

function isInside(root, target) {
  const relative = path.relative(root, target);
  return relative === '' || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep));
}

class LspService {
  constructor(workspaces, onEvent = () => {}, spawnProcess = spawn) {
    this.workspaces = workspaces;
    this.onEvent = typeof onEvent === 'function' ? onEvent : () => {};
    this.spawnProcess = spawnProcess;
    this.servers = new Map();
  }

  async findExecutable(workspaceId, commandName) {
    const workspace = this.workspaces.get(workspaceId);
    const root = await this.workspaces.assertRoot(workspace);
    const isWindows = process.platform === 'win32';
    const localDirectory = path.join(root, 'node_modules', '.bin');
    const extensions = isWindows ? ['.cmd', '.exe', '.bat', ''] : [''];
    const candidates = [];

    for (const extension of extensions) candidates.push({ file: path.join(localDirectory, commandName + extension), local: true });
    for (const directory of String(process.env.PATH || '').split(path.delimiter).filter(Boolean)) {
      for (const extension of extensions) candidates.push({ file: path.join(directory, commandName + extension), local: false });
    }

    for (const candidate of candidates) {
      try {
        const metadata = await fs.lstat(candidate.file);
        if (!metadata.isFile() && !metadata.isSymbolicLink()) continue;
        const realPath = await fs.realpath(candidate.file);
        const resolved = await fs.stat(realPath);
        if (!resolved.isFile()) continue;
        if (candidate.local && !isInside(root, realPath)) continue;
        if (!isSafeCommandPath(candidate.file)) continue;
        if (isWindows && /[.]bat$/i.test(candidate.file)) continue;
        return { command: candidate.file, realPath, cwd: root, local: candidate.local, isCmd: /[.]cmd$/i.test(candidate.file) };
      } catch {
        // Keep searching only known executable locations.
      }
    }
    return null;
  }

  async resolveServer(workspaceId, language) {
    const normalized = normalizeLanguage(language);
    const definition = LANGUAGE_SERVERS[normalized];
    const executable = await this.findExecutable(workspaceId, definition.command);
    if (!executable) {
      const installHints = {
        javascript: 'Installiere typescript-language-server im Projekt (z. B. als Entwicklungsabhängigkeit).',
        typescript: 'Installiere typescript-language-server im Projekt (z. B. als Entwicklungsabhängigkeit).',
        python: 'Installiere pyright im Projekt oder pyright-langserver global.',
        rust: 'Installiere rust-analyzer und füge es zum PATH hinzu.',
        go: 'Installiere gopls und füge es zum PATH hinzu.',
        c: 'Installiere clangd und füge es zum PATH hinzu.',
        cpp: 'Installiere clangd und füge es zum PATH hinzu.',
        lua: 'Installiere lua-language-server und füge es zum PATH hinzu.',
      }[normalized];
      throw new Error(definition.name + ' wurde nicht gefunden. ' + installHints);
    }
    return {
      language: normalized,
      name: definition.name,
      command: executable.command,
      realPath: executable.realPath,
      cwd: executable.cwd,
      local: executable.local,
      isCmd: executable.isCmd,
      args: [...definition.args],
    };
  }

  async start(workspaceId, serverDefinition) {
    if (!serverDefinition || !Object.hasOwn(LANGUAGE_SERVERS, serverDefinition.language)) {
      throw new Error('Language-Server-Konfiguration ist ungültig.');
    }
    const workspace = this.workspaces.get(workspaceId);
    const root = await this.workspaces.assertRoot(workspace);
    const commandMetadata = await fs.lstat(serverDefinition.command);
    const realPath = await fs.realpath(serverDefinition.command);
    const realMetadata = await fs.stat(realPath);
    if (!realMetadata.isFile() || !isSafeCommandPath(serverDefinition.command)) {
      throw new Error('Language-Server-Programm ist nicht mehr verfügbar oder ungültig.');
    }
    if (serverDefinition.local && !isInside(root, realPath)) {
      throw new Error('Lokaler Language-Server liegt nicht mehr im ausgewählten Projekt.');
    }
    if (process.platform === 'win32' && serverDefinition.isCmd
      && !/^[a-z0-9._ \\/:-]+$/i.test(serverDefinition.command.replace(/\\/g, '/'))) {
      throw new Error('Der lokale .cmd-Language-Server hat einen nicht unterstützten Programmpfad.');
    }

    const id = randomUUID();
    let executable = serverDefinition.command;
    let args = [...serverDefinition.args];
    if (process.platform === 'win32' && serverDefinition.isCmd) {
      executable = process.env.ComSpec || 'cmd.exe';
      args = ['/d', '/s', '/c', '"' + serverDefinition.command + '" ' + serverDefinition.args.join(' ')];
    }
    const child = this.spawnProcess(executable, args, {
      cwd: root,
      windowsHide: true,
      shell: false,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const parser = new LspFrameParser();
    const entry = {
      id,
      workspaceId,
      language: serverDefinition.language,
      name: serverDefinition.name,
      command: serverDefinition.command,
      child,
      parser,
      stderr: '',
      stopped: false,
    };
    this.servers.set(id, entry);

    child.stdout?.on('data', chunk => {
      try {
        for (const message of parser.push(chunk)) this.onEvent({ type: 'message', serverId: id, message });
      } catch (error) {
        this.onEvent({ type: 'error', serverId: id, message: error.message });
        void this.stop(id);
      }
    });
    child.stderr?.on('data', chunk => {
      entry.stderr = (entry.stderr + String(chunk)).slice(-8000);
    });
    child.on('error', error => {
      this.onEvent({ type: 'error', serverId: id, message: 'Language-Server konnte nicht gestartet werden: ' + String(error.message || error).slice(0, 500) });
      this.servers.delete(id);
    });
    child.on('close', (code, signal) => {
      entry.stopped = true;
      this.servers.delete(id);
      this.onEvent({
        type: 'exit',
        serverId: id,
        exitCode: Number.isInteger(code) ? code : null,
        signal: String(signal || ''),
        stderr: entry.stderr.slice(-4000),
      });
    });

    return {
      id,
      language: entry.language,
      name: entry.name,
      rootUri: pathToFileURL(root + path.sep).href,
    };
  }

  async documentUri(workspaceId, relativePath) {
    const target = await this.workspaces.resolve(workspaceId, relativePath);
    if (target.exists !== true) throw new Error('LSP-Datei existiert nicht mehr im Projekt.');
    return pathToFileURL(target.absolutePath).href;
  }

  send(serverId, message) {
    const entry = this.servers.get(serverId);
    if (!entry || entry.stopped || !entry.child.stdin || entry.child.stdin.destroyed) {
      throw new Error('Language-Server ist nicht mehr aktiv.');
    }
    const isAllowedClientRequest = typeof message?.method === 'string' && CLIENT_METHODS.has(message.method);
    const isJsonRpcResponse = message && Object.hasOwn(message, 'id')
      && typeof message.method !== 'string'
      && (Object.hasOwn(message, 'result') || Object.hasOwn(message, 'error'));
    if (!message || typeof message !== 'object' || Array.isArray(message)
      || message.jsonrpc !== '2.0' || (!isAllowedClientRequest && !isJsonRpcResponse)) {
      throw new Error('LSP-Nachricht oder Methode ist nicht freigegeben.');
    }
    const frame = encodeLspFrame(message);
    entry.child.stdin.write(frame);
    return true;
  }

  async stop(serverId) {
    const entry = this.servers.get(serverId);
    if (!entry || entry.stopped) return false;
    entry.stopped = true;
    try { entry.child.kill(); } catch {}
    this.servers.delete(serverId);
    return true;
  }

  async stopWorkspace(workspaceId) {
    const ids = [...this.servers.values()].filter(item => item.workspaceId === workspaceId).map(item => item.id);
    await Promise.all(ids.map(id => this.stop(id)));
    return ids.length;
  }

  async stopAll() {
    const ids = [...this.servers.keys()];
    await Promise.all(ids.map(id => this.stop(id)));
    return ids.length;
  }
}

module.exports = {
  MAX_LSP_MESSAGE_BYTES,
  LANGUAGE_SERVERS,
  LspFrameParser,
  encodeLspFrame,
  normalizeLanguage,
  LspService,
};

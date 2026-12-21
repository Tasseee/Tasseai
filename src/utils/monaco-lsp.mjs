const COMPLETION_KIND_NAMES = [
  'Text', 'Method', 'Function', 'Constructor', 'Field', 'Variable', 'Class', 'Interface',
  'Module', 'Property', 'Unit', 'Value', 'Enum', 'Keyword', 'Snippet', 'Color', 'File',
  'Reference', 'Folder', 'EnumMember', 'Constant', 'Struct', 'Event', 'Operator', 'TypeParameter',
];

function toMonacoRange(range, monaco) {
  if (!range?.start || !range?.end) return undefined;
  return new monaco.Range(
    range.start.line + 1,
    range.start.character + 1,
    range.end.line + 1,
    range.end.character + 1,
  );
}

function languageForPath(relativePath) {
  const extension = String(relativePath || '').split('.').pop().toLowerCase();
  const languages = {
    js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript',
    ts: 'typescript', tsx: 'typescript', py: 'python', rs: 'rust', go: 'go',
    c: 'c', h: 'c', cc: 'cpp', cpp: 'cpp', cxx: 'cpp', hpp: 'cpp', lua: 'lua',
    luau: 'lua',
  };
  return languages[extension] || 'plaintext';
}

function uriForRelativePath(rootUri, relativePath) {
  const root = String(rootUri || '').endsWith('/') ? String(rootUri) : String(rootUri) + '/';
  const encoded = String(relativePath || '').replace(/\\/g, '/').split('/').map(part => encodeURIComponent(part)).join('/');
  return new URL(encoded, root).href;
}

export class MonacoLspClient {
  constructor(tasse, monaco, editor, callbacks = {}) {
    this.tasse = tasse;
    this.monaco = monaco;
    this.editor = editor;
    this.onStatus = typeof callbacks.onStatus === 'function' ? callbacks.onStatus : () => {};
    this.onError = typeof callbacks.onError === 'function' ? callbacks.onError : () => {};
    this.serverId = '';
    this.workspaceId = '';
    this.rootUri = '';
    this.language = '';
    this.document = null;
    this.version = 0;
    this.nextRequestId = 1;
    this.pending = new Map();
    this.providers = [];
    this.serverCapabilities = {};
    this.disposed = false;
    this.unsubscribe = this.tasse.onLanguageServerEvent(event => this.handleEvent(event));
  }

  async send(message) {
    if (!this.serverId) throw new Error('Language-Server ist noch nicht verbunden.');
    return this.tasse.sendLanguageServerMessage(this.serverId, message);
  }

  async notify(method, params = {}) {
    return this.send({ jsonrpc: '2.0', method, params });
  }

  request(method, params = {}, timeoutMs = 15000) {
    const id = this.nextRequestId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('Language-Server hat auf ' + method + ' nicht rechtzeitig geantwortet.'));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.send({ jsonrpc: '2.0', id, method, params }).catch(error => {
        const pending = this.pending.get(id);
        if (!pending) return;
        clearTimeout(pending.timer);
        this.pending.delete(id);
        pending.reject(error);
      });
    });
  }

  async start(workspaceId, language) {
    this.workspaceId = workspaceId;
    this.language = language;
    this.onStatus('Suche Language-Server …');
    try {
      const server = await this.tasse.startLanguageServer(workspaceId, language);
      if (server?.cancelled) {
        this.onStatus('Nicht verbunden');
        return null;
      }
      if (!server?.id || !server.rootUri) throw new Error('Language-Server wurde nicht korrekt gestartet.');
      this.serverId = server.id;
      this.rootUri = server.rootUri;
      this.onStatus(server.name + ' wird initialisiert …');
      const initialized = await this.request('initialize', {
        processId: null,
        clientInfo: { name: 'Tasse AI Coding Studio', version: '0.5.2' },
        rootUri: this.rootUri,
        workspaceFolders: [{ uri: this.rootUri, name: 'Projekt' }],
        capabilities: {
          workspace: {
            applyEdit: false,
            workspaceFolders: true,
            configuration: true,
            didChangeConfiguration: { dynamicRegistration: false },
          },
          textDocument: {
            synchronization: { dynamicRegistration: false, didSave: false },
            completion: { dynamicRegistration: false, completionItem: { snippetSupport: false, documentationFormat: ['markdown', 'plaintext'] } },
            definition: { dynamicRegistration: false, linkSupport: true },
            hover: { dynamicRegistration: false, contentFormat: ['markdown', 'plaintext'] },
            publishDiagnostics: { relatedInformation: true, tagSupport: { valueSet: [1, 2] } },
          },
        },
        initializationOptions: {},
      });
      this.serverCapabilities = initialized?.capabilities || {};
      await this.notify('initialized', {});
      this.registerProviders();
      this.onStatus(server.name + ' verbunden');
      return server;
    } catch (error) {
      this.onError(error.message || 'Language-Server konnte nicht initialisiert werden.');
      await this.stop();
      throw error;
    }
  }

  handleEvent(event) {
    if (!event || event.serverId !== this.serverId || this.disposed) return;
    if (event.type === 'error') {
      this.onError(event.message || 'Language-Server-Fehler.');
      this.onStatus('Verbindungsfehler');
      return;
    }
    if (event.type === 'exit') {
      this.serverId = '';
      this.onStatus('Language-Server beendet');
      this.clearMarkers();
      for (const [id, pending] of this.pending) {
        clearTimeout(pending.timer);
        pending.reject(new Error('Language-Server wurde beendet.'));
        this.pending.delete(id);
      }
      return;
    }
    if (event.type !== 'message' || !event.message) return;
    const message = event.message;
    if (Object.hasOwn(message, 'id') && !message.method) {
      const pending = this.pending.get(message.id);
      if (!pending) return;
      clearTimeout(pending.timer);
      this.pending.delete(message.id);
      if (message.error) pending.reject(new Error(message.error.message || 'LSP-Anfrage fehlgeschlagen.'));
      else pending.resolve(message.result);
      return;
    }
    if (message.method === 'textDocument/publishDiagnostics') {
      this.publishDiagnostics(message.params || {});
      return;
    }
    if (message.method && Object.hasOwn(message, 'id')) void this.handleServerRequest(message);
  }

  async handleServerRequest(message) {
    let result = null;
    if (message.method === 'workspace/workspaceFolders') {
      result = [{ uri: this.rootUri, name: 'Projekt' }];
    } else if (message.method === 'workspace/configuration') {
      result = (message.params?.items || []).map(() => ({}));
    } else if (message.method === 'workspace/applyEdit') {
      result = { applied: false, failureReason: 'Tasse AI übernimmt Language-Server-Änderungen niemals automatisch.' };
    }
    try {
      await this.send({ jsonrpc: '2.0', id: message.id, result });
    } catch (error) {
      this.onError(error.message || 'Antwort an Language-Server fehlgeschlagen.');
    }
  }

  publishDiagnostics(params) {
    if (!this.document || params.uri !== this.document.uri) return;
    const model = this.editor?.getModel?.();
    if (!model || model.isDisposed?.()) return;
    const severity = this.monaco.MarkerSeverity || {};
    const markers = (Array.isArray(params.diagnostics) ? params.diagnostics : []).map(item => ({
      severity: item.severity === 1 ? severity.Error : item.severity === 2 ? severity.Warning
        : item.severity === 3 ? severity.Info : severity.Hint,
      message: String(item.message || 'Language-Server-Diagnose'),
      source: String(item.source || 'LSP'),
      code: typeof item.code === 'string' || typeof item.code === 'number' ? String(item.code) : undefined,
      startLineNumber: Math.max(1, Number(item.range?.start?.line || 0) + 1),
      startColumn: Math.max(1, Number(item.range?.start?.character || 0) + 1),
      endLineNumber: Math.max(1, Number(item.range?.end?.line || item.range?.start?.line || 0) + 1),
      endColumn: Math.max(1, Number(item.range?.end?.character || item.range?.start?.character || 0) + 1),
    }));
    this.monaco.editor.setModelMarkers(model, 'tasse-lsp', markers);
  }

  clearMarkers() {
    const model = this.editor?.getModel?.();
    if (model && !model.isDisposed?.()) this.monaco.editor.setModelMarkers(model, 'tasse-lsp', []);
  }

  registerProviders() {
    const { monaco, language } = this;
    const completion = monaco.languages.registerCompletionItemProvider(language, {
      triggerCharacters: ['.', ':', '<', '"', "'"],
      provideCompletionItems: async (model, position) => {
        if (!this.document || model !== this.editor?.getModel?.()) return { suggestions: [] };
        try {
          const result = await this.request('textDocument/completion', {
            textDocument: { uri: this.document.uri },
            position: { line: position.lineNumber - 1, character: position.column - 1 },
          });
          const items = Array.isArray(result) ? result : result?.items || [];
          const word = model.getWordUntilPosition(position);
          const fallbackRange = new monaco.Range(position.lineNumber, word.startColumn, position.lineNumber, word.endColumn);
          const suggestions = items.slice(0, 120).map(item => {
            const kindName = COMPLETION_KIND_NAMES[Math.max(0, Math.min(COMPLETION_KIND_NAMES.length - 1, Number(item.kind || 1) - 1))];
            const kind = monaco.languages.CompletionItemKind[kindName] ?? monaco.languages.CompletionItemKind.Text;
            const textEdit = item.textEdit?.insert || item.textEdit?.range ? item.textEdit : null;
            return {
              label: typeof item.label === 'string' ? item.label : String(item.label?.label || ''),
              kind,
              detail: item.detail || item.label?.description || '',
              documentation: typeof item.documentation === 'string' ? item.documentation : item.documentation?.value,
              insertText: textEdit?.newText || item.insertText || String(item.label || ''),
              insertTextRules: item.insertTextFormat === 2
                ? monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet
                : monaco.languages.CompletionItemInsertTextRule.None,
              sortText: item.sortText,
              filterText: item.filterText,
              range: textEdit?.range ? toMonacoRange(textEdit.range, monaco) : fallbackRange,
            };
          }).filter(item => item.label && item.insertText);
          return { suggestions, incomplete: Boolean(result?.isIncomplete) };
        } catch {
          return { suggestions: [] };
        }
      },
    });
    const definition = monaco.languages.registerDefinitionProvider(language, {
      provideDefinition: async (model, position) => {
        if (!this.document || model !== this.editor?.getModel?.()) return [];
        try {
          const result = await this.request('textDocument/definition', {
            textDocument: { uri: this.document.uri },
            position: { line: position.lineNumber - 1, character: position.column - 1 },
          });
          const locations = Array.isArray(result) ? result : result ? [result] : [];
          const output = [];
          for (const location of locations.slice(0, 20)) {
            const uri = location.uri || location.targetUri;
            const range = location.range || location.targetSelectionRange || location.targetRange;
            if (!uri || !range) continue;
            const target = await this.ensureModel(uri);
            if (!target) continue;
            output.push({ uri: monaco.Uri.parse(uri), range: toMonacoRange(range, monaco) });
          }
          return output;
        } catch {
          return [];
        }
      },
    });
    const hover = monaco.languages.registerHoverProvider(language, {
      provideHover: async (model, position) => {
        if (!this.document || model !== this.editor?.getModel?.()) return null;
        try {
          const result = await this.request('textDocument/hover', {
            textDocument: { uri: this.document.uri },
            position: { line: position.lineNumber - 1, character: position.column - 1 },
          });
          if (!result?.contents) return null;
          const values = Array.isArray(result.contents) ? result.contents : [result.contents];
          const contents = values.map(item => typeof item === 'string' ? item
            : item?.language && typeof item.value === 'string' ? '```' + item.language + '\\n' + item.value + '\\n```'
              : typeof item?.value === 'string' ? item.value
                : '').filter(Boolean).map(value => ({ value }));
          return contents.length ? { contents, range: result.range ? toMonacoRange(result.range, monaco) : undefined } : null;
        } catch {
          return null;
        }
      },
    });
    this.providers.push(completion, definition, hover);
  }

  async ensureModel(uri) {
    const parsed = new URL(uri);
    const root = new URL(this.rootUri);
    if (parsed.protocol !== 'file:' || !parsed.pathname.startsWith(root.pathname)) return false;
    const relativePath = decodeURIComponent(parsed.pathname.slice(root.pathname.length)).replace(/\\/g, '/');
    if (!relativePath || relativePath.split('/').some(part => part === '..' || part === '.')) return false;
    let existing = this.monaco.editor.getModel(this.monaco.Uri.parse(uri));
    if (existing) return existing;
    try {
      const file = await this.tasse.readFile(this.workspaceId, relativePath);
      existing = this.monaco.editor.createModel(file.content, languageForPath(relativePath), this.monaco.Uri.parse(uri));
      return existing;
    } catch {
      return false;
    }
  }

  async openDocument(relativePath, text) {
    if (!this.serverId || !this.rootUri) throw new Error('Language-Server ist nicht verbunden.');
    const uri = uriForRelativePath(this.rootUri, relativePath);
    if (this.document?.uri === uri) {
      if (typeof text === 'string' && text !== this.document.text) await this.changeDocument(text);
      return uri;
    }
    if (this.document) {
      await this.notify('textDocument/didClose', { textDocument: { uri: this.document.uri } }).catch(() => {});
      this.clearMarkers();
    }
    this.version = 1;
    this.document = { uri, relativePath, text: String(text || '') };
    await this.notify('textDocument/didOpen', {
      textDocument: {
        uri,
        languageId: languageForPath(relativePath),
        version: this.version,
        text: this.document.text,
      },
    });
    return uri;
  }

  async changeDocument(text) {
    if (!this.serverId || !this.document || typeof text !== 'string' || text === this.document.text) return false;
    this.version += 1;
    this.document.text = text;
    await this.notify('textDocument/didChange', {
      textDocument: { uri: this.document.uri, version: this.version },
      contentChanges: [{ text }],
    });
    return true;
  }

  async stop() {
    const serverId = this.serverId;
    if (serverId) {
      try { await this.request('shutdown', {}, 2500); } catch {}
      try { await this.notify('exit', {}); } catch {}
      try { await this.tasse.stopLanguageServer(serverId); } catch {}
    }
    this.serverId = '';
    this.document = null;
    this.clearMarkers();
    this.providers.splice(0).forEach(provider => {
      try { provider.dispose(); } catch {}
    });
    this.pending.forEach(item => {
      clearTimeout(item.timer);
      item.reject(new Error('Language-Server wurde beendet.'));
    });
    this.pending.clear();
    if (typeof this.unsubscribe === 'function') this.unsubscribe();
    this.unsubscribe = null;
    this.disposed = true;
    this.onStatus('Nicht verbunden');
  }
}

export {
  COMPLETION_KIND_NAMES,
  languageForPath,
  uriForRelativePath,
  toMonacoRange,
};

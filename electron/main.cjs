const { app, BrowserWindow, clipboard, dialog, ipcMain, safeStorage, session, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const { WorkspaceService, ProposalService, OllamaService, SAFE_COMMANDS, validatePcCommand, requiresExplicitPcCommandApproval, validateDesktopAutomationRequest, requiresExplicitDesktopApproval, selectPcActionHandler, executeDesktopAutomation, executePcCommand, modelSupportsThinking } = require('./services.cjs');
const { AgentService } = require('./agent.cjs');
const { LspService } = require('./lsp.cjs');
const { ConversationStore, MemoryStore, GitService, PcActionService, PreviewService, MultiAgentService, HardwareService, ModelManagerService } = require('./features.cjs');
const { ClipStudioService, VIDEO_EXT } = require('./clip-studio.cjs');
const { ImageGenService } = require('./image-gen.cjs');
const { inspectJavaProject, validateMainClass, buildJavaJar } = require('./java-build.cjs');
const { ClipDownloadWatcher } = require('./download-watcher.cjs');
const { YoutApiClient } = require('./yout-download.cjs');
const { saveAssistantArtifact } = require('./artifacts.cjs');
const { saveArtifactExport } = require('./document-export.cjs');
const { readChatFile } = require('./file-import.cjs');
const { isAllowedAppNavigation } = require('./navigation-policy.cjs');
const { searchOllamaModelCatalog } = require('./model-catalog.cjs');
const { VirusTotalService } = require('./virustotal.cjs');
const { ThreatIntelService } = require('./threat-intel.cjs');
const { CreatorIntegrationsService } = require('./creator-integrations.cjs');

let mainWindow;
let disposeIpc = () => {};
const workspaces = new WorkspaceService();
const ollama = new OllamaService();
let proposals;
let agent;
let multiAgent;
let conversations;
let memories;
let gitService;
let pcActions;
let previewService;
let hardwareService;
let modelManager;
let languageServers;
let clipStudio;
let imageGen;
let clipDownloadWatcher;
let youtApi;
const activeChats = new Map();
const activeModelPulls = new Map();
const workspaceHistoryFile = () => path.join(app.getPath('userData'), 'workspace-history.json');
const logDirectory = () => path.join(app.getPath('userData'), 'logs');
const logFile = () => path.join(logDirectory(), 'electron-main.log');
let startupFailureShown = false;

// On Windows, use Chromium's software compositor by default. This avoids a
// blank/black window on machines with flaky driver/compositor combinations.
// Ollama's CUDA inference is a separate process and remains GPU accelerated.
if (process.platform === 'win32' && process.env.TASSE_ENABLE_UI_GPU !== '1') {
  app.disableHardwareAcceleration();
}

function writeAppLog(level, message, detail = '') {
  const line = `[${new Date().toISOString()}] [${level}] ${message}${detail ? ` | ${detail}` : ''}\n`;
  try { console.log(line.trimEnd()); } catch {}
  try {
    fsSync.mkdirSync(logDirectory(), { recursive: true });
    fsSync.appendFileSync(logFile(), line, 'utf8');
  } catch {}
}

function isTrustedAppMediaOrigin(webContents, candidateUrl) {
  if (!webContents || webContents !== mainWindow?.webContents) return false;
  try {
    const requested = new URL(String(candidateUrl || webContents.getURL()));
    if (process.env.TASSE_DEV_SERVER) {
      return requested.protocol === 'http:'
        && requested.hostname === '127.0.0.1'
        && requested.port === '5173';
    }
    const current = new URL(webContents.getURL());
    return requested.protocol === 'file:'
      && current.protocol === 'file:'
      && requested.pathname === current.pathname;
  } catch {
    return false;
  }
}

function configureAppPermissions() {
  const appSession = session.defaultSession;
  appSession.setPermissionCheckHandler((webContents, permission) => (
    permission === 'media' && isTrustedAppMediaOrigin(webContents, webContents?.getURL())
  ));
  appSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const mediaTypes = Array.isArray(details?.mediaTypes) ? details.mediaTypes : [];
    const audioOnly = mediaTypes.includes('audio') && !mediaTypes.includes('video');
    const allowed = permission === 'media'
      && audioOnly
      && details?.isMainFrame === true
      && isTrustedAppMediaOrigin(webContents, details?.requestingUrl || webContents?.getURL());
    callback(Boolean(allowed));
  });
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[character]));
}

async function showStartupError(title, message) {
  if (startupFailureShown) return;
  startupFailureShown = true;
  writeAppLog('ERROR', title, message);
  const html = `<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tasse AI – Startfehler</title><body style="margin:0;background:#101117;color:#eef0f6;font:15px Segoe UI,Arial,sans-serif;display:grid;min-height:100vh;place-items:center"><main style="max-width:760px;padding:36px"><div style="font-size:13px;letter-spacing:.18em;color:#a89cff">TASSE AI · STARTDIAGNOSE</div><h1 style="font-size:30px">${escapeHtml(title)}</h1><p style="line-height:1.6;color:#c5cada">${escapeHtml(message)}</p><p style="color:#a89cff">Protokoll: ${escapeHtml(logFile())}</p><p style="color:#9aa3b5">Bitte sende diese Protokolldatei, wenn du Hilfe benötigst. Deine Projekte wurden durch diesen Startfehler nicht verändert.</p></main></body></html>`;
  try {
    if (mainWindow && !mainWindow.isDestroyed()) {
      await mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
      mainWindow.show();
    } else {
      dialog.showErrorBox(title, `${message}\n\nProtokoll: ${logFile()}`);
    }
  } catch {
    try { dialog.showErrorBox(title, `${message}\n\nProtokoll: ${logFile()}`); } catch {}
  }
}

function send(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isDestroyed()) mainWindow.webContents.send(channel, payload);
}
function assertTrusted(event) {
  if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents || event.senderFrame !== mainWindow.webContents.mainFrame) {
    throw new Error('Nicht vertrauenswürdiger IPC-Aufrufer.');
  }
}
function handle(channel, fn) {
  ipcMain.handle(channel, async (event, ...args) => { assertTrusted(event); return fn(...args); });
}
function requireText(value, label, max = 12000) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new Error(`${label} ist ungültig.`);
  return value;
}

async function readHistory() {
  try { const data = JSON.parse(await fs.readFile(workspaceHistoryFile(), 'utf8')); return Array.isArray(data) ? data : []; }
  catch { return []; }
}
async function saveHistory(entry) {
  const history = await readHistory();
  const next = [entry, ...history.filter(x => x && x.path !== entry.path)].slice(0, 15);
  await fs.mkdir(app.getPath('userData'), { recursive: true });
  await fs.writeFile(workspaceHistoryFile(), JSON.stringify(next, null, 2), 'utf8');
}

function registerIpc() {
  const virusTotal = new VirusTotalService({ userDataPath: app.getPath('userData'), safeStorage });
  const threatIntel = new ThreatIntelService({ userDataPath: app.getPath('userData'), safeStorage });
  const creatorIntegrations = new CreatorIntegrationsService({
    userDataPath: app.getPath('userData'),
    outputDirectory: path.join(app.getPath('pictures'), 'Tasse AI', 'Cloud'),
    safeStorage,
  });
  proposals = new ProposalService(workspaces, app.getPath('userData'));
  agent = new AgentService(workspaces, proposals, ollama);
  languageServers = new LspService(workspaces, event => send('tasse:lsp:event', event));
  multiAgent = new MultiAgentService(agent, ollama, proposals);
  conversations = new ConversationStore(app.getPath('userData'));
  memories = new MemoryStore(app.getPath('userData'));
  gitService = new GitService(workspaces);
  pcActions = new PcActionService(workspaces, shell, app.getPath('userData'));
  previewService = new PreviewService(workspaces);
  hardwareService = new HardwareService();
  modelManager = new ModelManagerService();
  clipStudio = new ClipStudioService(app.getPath('userData'), ollama, hardwareService);
  imageGen = new ImageGenService({ outputDirectory: path.join(app.getPath('pictures'), 'Tasse AI') });
  youtApi = new YoutApiClient({
    userData: app.getPath('userData'),
    safeStorage,
    inspectVideo: filePath => clipStudio.inspectVideo(filePath),
  });
  clipDownloadWatcher = new ClipDownloadWatcher({
    directory: app.getPath('downloads'),
    inspectVideo: filePath => clipStudio.inspectVideo(filePath),
    onEvent: event => send('tasse:clip:download-event', event),
  });
  const choosePcWorkingFolder = async () => {
    const selection = await dialog.showOpenDialog(mainWindow, {
      title: 'Arbeitsordner für den PC-Agenten auswählen',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (selection.canceled || !selection.filePaths[0]) return null;
    return pcActions.setWorkingDirectory(selection.filePaths[0]);
  };

  const launchNoRiskWithPicker = async () => {
    let executablePath = await pcActions.configuredAppPath('norisk');
    let validPath = false;
    if (executablePath) {
      try {
        const metadata = await fs.lstat(executablePath);
        validPath = metadata.isFile() && !metadata.isSymbolicLink() && path.extname(executablePath).toLowerCase() === '.exe';
      } catch { validPath = false; }
    }
    if (!validPath) {
      const selection = await dialog.showOpenDialog(mainWindow, {
        title: 'NoRisk Client – Programmdatei auswählen',
        properties: ['openFile'],
        filters: [{ name: 'NoRisk Client (EXE)', extensions: ['exe'] }],
      });
      if (selection.canceled || !selection.filePaths[0]) throw new Error('NoRisk-Auswahl wurde abgebrochen.');
      await pcActions.setConfiguredAppPath('norisk', selection.filePaths[0]);
    }
    return pcActions.launch('norisk');
  };

  const executeDesktopTool = async (name, args = {}) => {
    if (name === 'pc_desktop_list_windows') {
      return executeDesktopAutomation('list_windows', {});
    }
    if (name === 'pc_desktop_inspect_window') {
      return executeDesktopAutomation('inspect_window', args);
    }
    if (name === 'pc_desktop_click' || name === 'pc_desktop_type_text') {
      const operation = name === 'pc_desktop_click' ? 'click' : 'type_text';
      const request = validateDesktopAutomationRequest(operation, args);
      const approvalMode = await pcActions.getApprovalMode();
      const needsApproval = approvalMode !== 'standard'
        || requiresExplicitDesktopApproval(operation, request.element_name || request.automation_id, request.text || '');
      if (needsApproval) {
        const target = request.element_name || request.automation_id;
        const description = operation === 'click'
          ? 'Das Element „' + target + '“ betätigen.'
          : 'Text in „' + target + '“ eingeben:\n' + request.text;
        const approval = await dialog.showMessageBox(mainWindow, {
          type: 'warning',
          title: 'Windows-Oberflächenaktion bestätigen',
          message: 'Tasse AI möchte im Fenster „' + request.window_title + '“ folgende Aktion ausführen:',
          detail: description + (approvalMode === 'standard' ? '\n\nDiese Aktion wird trotz der allgemeinen Freigabe zusätzlich bestätigt.' : ''),
          buttons: ['Aktion ausführen', 'Abbrechen'],
          defaultId: 1,
          cancelId: 1,
          noLink: true,
        });
        if (approval.response !== 0) throw new Error('Die Windows-Oberflächenaktion wurde abgebrochen.');
      }
      return {
        ...(await executeDesktopAutomation(operation, request)),
        approved: true,
        approvalMode,
      };
    }
    if (name === 'pc_get_system_info') {
      return {
        ...(await hardwareService.inspect()),
        workingDirectory: await pcActions.configuredWorkingDirectory(),
      };
    }
    if (name === 'pc_select_working_folder') {
      const folder = await choosePcWorkingFolder();
      return folder
        ? { selected: true, ...folder, message: 'Der PC-Arbeitsordner wurde gespeichert.' }
        : { selected: false, cancelled: true, message: 'Die Ordnerauswahl wurde abgebrochen.' };
    }
    if (name === 'pc_run_command') {
      const command = requireText(args.command, 'PC-Befehl', 2500);
      validatePcCommand(command);
      const timeoutSeconds = Number.isInteger(args.timeout_seconds)
        ? Math.max(5, Math.min(300, args.timeout_seconds))
        : 120;
      let workingDirectory = await pcActions.configuredWorkingDirectory();
      if (!workingDirectory) {
        const folder = await choosePcWorkingFolder();
        workingDirectory = folder?.directory || null;
      }
      if (!workingDirectory) throw new Error('Es wurde kein PC-Arbeitsordner ausgewählt. Bitte versuche es erneut.');
      const approvalMode = await pcActions.getApprovalMode();
      const needsExplicitApproval = approvalMode !== 'standard' || requiresExplicitPcCommandApproval(command);
      if (needsExplicitApproval) {
        const approval = await dialog.showMessageBox(mainWindow, {
          type: 'warning',
          title: 'PC-Befehl ausführen?',
          message: 'Tasse AI möchte diesen Befehl auf deinem PC ausführen:',
          detail: command + '\n\nArbeitsordner: ' + workingDirectory
            + '\n\nAusführung mit den normalen Rechten deines Windows-Benutzerkontos. Der Befehl kann Dateien ändern, Programme starten oder Software installieren. Prüfe ihn vor der Freigabe. Tasse AI fordert keine Administratorrechte automatisch an.'
            + (approvalMode === 'standard' ? '\n\nDieser Befehl benötigt trotz der allgemeinen Freigabe eine zusätzliche Bestätigung.' : ''),
          buttons: ['Befehl ausführen', 'Abbrechen'],
          defaultId: 1,
          cancelId: 1,
          noLink: true,
        });
        if (approval.response !== 0) throw new Error('Der PC-Befehl wurde vom Nutzer abgebrochen.');
      }
      const result = await executePcCommand(command, workingDirectory, timeoutSeconds * 1000);
      return { ...result, command, workingDirectory, approved: true, approvalMode };
    }

    const isMinecraftSetup = name === 'minecraft_prepare_join';
    if (!isMinecraftSetup && name !== 'desktop_launch_app') throw new Error('Desktop-Aktion ist nicht freigegeben.');
    const appId = isMinecraftSetup ? 'norisk' : args.app_id;
    const labels = {
      notepad: 'Editor',
      calculator: 'Rechner',
      explorer: 'Datei-Explorer',
      firefox: 'Firefox',
      norisk: 'NoRisk Client',
    };
    if (!Object.hasOwn(labels, appId)) throw new Error('Diese Anwendung ist nicht freigegeben.');
    const message = isMinecraftSetup
      ? 'Tasse AI möchte den NoRisk Client starten und HugoSMP.net in die Zwischenablage kopieren.'
      : `Tasse AI möchte ${labels[appId]} starten.`;
    const detail = isMinecraftSetup
      ? 'Das startet noch nicht Minecraft selbst und tritt nicht automatisch dem Server bei. Du entscheidest im NoRisk Launcher, welches Profil gestartet wird.'
      : 'Es wird nur die freigegebene Anwendung gestartet. Es werden keine Shell-Befehle ausgeführt.';
    if (await pcActions.getApprovalMode() !== 'standard') {
      const approval = await dialog.showMessageBox(mainWindow, {
        type: 'question',
        title: 'Desktop-Aktion bestätigen',
        message,
        detail,
        buttons: ['Ausführen', 'Abbrechen'],
        defaultId: 1,
        cancelId: 1,
        noLink: true,
      });
      if (approval.response !== 0) throw new Error('Die Desktop-Aktion wurde abgebrochen.');
    }

    if (appId === 'norisk') {
      const launched = await launchNoRiskWithPicker();
      if (isMinecraftSetup) {
        clipboard.writeText('HugoSMP.net');
        return {
          ...launched,
          serverAddress: 'HugoSMP.net',
          copiedToClipboard: true,
          joined: false,
          message: 'NoRisk Client geöffnet. HugoSMP.net wurde in die Zwischenablage kopiert. Starte dein Minecraft-Profil im Launcher und verbinde dich anschließend über Multiplayer → Direct Connect (oder Server hinzufügen).',
        };
      }
      return launched;
    }
    return pcActions.launch(appId);
  };

  const confirmMainProcessAction = async ({ title, message, detail, confirmLabel = 'Fortfahren' }) => {
    const approval = await dialog.showMessageBox(mainWindow, {
      type: 'warning',
      title,
      message,
      detail: String(detail || '').slice(0, 7000),
      buttons: [confirmLabel, 'Abbrechen'],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
    });
    return approval.response === 0;
  };

  // Events are pushed only to the single trusted main window.
  const channels = [
    'tasse:ollama:health', 'tasse:ollama:models', 'tasse:ollama:runtime', 'tasse:ollama:benchmark', 'tasse:chat:start', 'tasse:chat:cancel',
    'tasse:workspace:pick', 'tasse:workspace:create-default', 'tasse:workspace:recent', 'tasse:workspace:tree', 'tasse:workspace:read', 'tasse:workspace:inspect', 'tasse:workspace:search', 'tasse:java:build-jar',
    'tasse:lsp:start', 'tasse:lsp:message', 'tasse:lsp:stop',
    'tasse:proposal:list', 'tasse:proposal:create', 'tasse:proposal:apply', 'tasse:proposal:apply-many', 'tasse:proposal:discard', 'tasse:proposal:undo',
    'tasse:agent:start', 'tasse:agent:cancel', 'tasse:terminal:run', 'tasse:terminal:discard', 'tasse:open:ollama',
    'tasse:history:list', 'tasse:history:get', 'tasse:history:save', 'tasse:history:delete',
    'tasse:memory:list', 'tasse:memory:add', 'tasse:memory:update', 'tasse:memory:delete',
    'tasse:git:status', 'tasse:git:diff', 'tasse:git:log', 'tasse:git:commit',
    'tasse:pc:open-project', 'tasse:pc:open-file', 'tasse:pc:launch-app',
    'tasse:multiagent:start', 'tasse:multiagent:cancel',
    'tasse:model:pull', 'tasse:model:cancel-pull', 'tasse:model:delete', 'tasse:model:upgrade-default', 'tasse:model:import-gguf',
    'tasse:preview:start', 'tasse:preview:update', 'tasse:preview:stop', 'tasse:system:hardware',
    'tasse:clip:status', 'tasse:clip:set-tool', 'tasse:clip:pick-video', 'tasse:clip:pick-output', 'tasse:clip:download-event', 'tasse:clip:stop-download-watch',
    'tasse:clip:open-source-page', 'tasse:clip:analyze', 'tasse:clip:feedback', 'tasse:clip:cancel',
    'tasse:clip:yout-key:set', 'tasse:clip:yout-key:remove', 'tasse:clip:yout-usage-confirm', 'tasse:clip:yout-cancel',
    'tasse:clip:export', 'tasse:clip:auto-export', 'tasse:clip:open-output', 'tasse:clip:open-tiktok-upload',
    'tasse:file:save', 'tasse:artifact:export', 'tasse:file:pick-import', 'tasse:pc:permission-status', 'tasse:pc:set-approval-mode',
    'tasse:image:status', 'tasse:image:generate', 'tasse:image:save', 'tasse:image:open-folder', 'tasse:image:cancel', 'tasse:voice:transcribe',
  ];
  for (const channel of channels) ipcMain.removeHandler(channel);

  handle('tasse:ollama:health', async () => ollama.health());
  handle('tasse:ollama:models', async () => ollama.health());
  handle('tasse:ollama:runtime', async () => ollama.runtimeStatus());
  handle('tasse:ollama:benchmark', async model => ollama.benchmarkModel(requireText(model, 'Benchmark-Modell', 120)));
  handle('tasse:system:hardware', async () => hardwareService.inspect());
  handle('tasse:pc:permission-status', async () => ({ mode: await pcActions.getApprovalMode() }));
  handle('tasse:pc:set-approval-mode', async mode => {
    if (!['ask', 'standard'].includes(mode)) throw new Error('Ungültiger PC-Freigabemodus.');
    const current = await pcActions.getApprovalMode();
    if (mode === 'standard' && current !== 'standard') {
      const approval = await dialog.showMessageBox(mainWindow, {
        type: 'warning',
        title: 'Allgemeine PC-Freigabe aktivieren?',
        message: 'Tasse AI darf gewöhnliche PC-Aktionen ohne wiederholte Rückfragen ausführen.',
        detail: 'Dazu gehören unter anderem Programme starten, normale Entwicklungsbefehle und übliche Installationen. Tasse AI arbeitet mit den normalen Rechten deines Windows-Benutzerkontos. Das ist keine Sandbox. Dateien löschen, Prozesse/Systemeinstellungen ändern, direkte Netzwerk-Downloads und andere riskante Aktionen benötigen weiterhin eine gesonderte Bestätigung oder bleiben blockiert. Administratorrechte werden nicht automatisch angefordert.',
        buttons: ['Allgemeine Freigabe aktivieren', 'Abbrechen'],
        defaultId: 1,
        cancelId: 1,
        noLink: true,
      });
      if (approval.response !== 0) return { mode: current, cancelled: true };
    }
    return { mode: await pcActions.setApprovalMode(mode), cancelled: false };
  });
  handle('tasse:chat:start', async (input) => {
    if (!input || typeof input !== 'object' || !Array.isArray(input.messages) || input.messages.length < 1 || input.messages.length > 100) throw new Error('Chat-Anfrage ist ungültig.');
    const model = requireText(input.model || 'qwen3:4b', 'Modell', 120);
    let totalImageBytes = 0;
    const messages = input.messages.map(m => {
      if (!m || !['system','user','assistant'].includes(m.role) || typeof m.content !== 'string' || m.content.length > 100000) throw new Error('Ungültige Chat-Nachricht.');
      const message = { role:m.role, content:m.content };
      if (m.images !== undefined) {
        if (m.role !== 'user' || !Array.isArray(m.images) || m.images.length > 4) throw new Error('Bildanhänge in der Chat-Nachricht sind ungültig.');
        const images = m.images.map(encoded => {
          if (typeof encoded !== 'string' || encoded.length > 11200000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) throw new Error('Ein Bildanhang enthält ungültige Daten oder überschreitet 8 MB.');
          const bytes = Buffer.from(encoded, 'base64');
          if (!bytes.length || bytes.length > 8 * 1024 * 1024) throw new Error('Ein Bildanhang überschreitet 8 MB.');
          totalImageBytes += bytes.length;
          if (totalImageBytes > 16 * 1024 * 1024) throw new Error('Bildanhänge überschreiten zusammen 16 MB.');
          return encoded;
        });
        if (images.length) message.images = images;
      }
      return message;
    });
    const mode = ['fast', 'work', 'think', 'research', 'coding', 'security'].includes(input.mode) ? input.mode : 'fast';
    const pcActionsRequested = input.pcActionsRequested === true;
    const autoResearch = !pcActionsRequested && mode !== 'research' && input.autoResearch === true;
    const id = cryptoId(); const controller = new AbortController(); activeChats.set(id, controller);
    const opts = { model, mode, contextLength: Number(input.contextLength) || 4096, thinking: mode !== 'fast' || input.thinking === true, maxTokens: Math.max(256, Math.min(65536, Number(input.maxTokens) || (mode === 'research' || mode === 'security' ? 6144 : mode === 'think' ? 4096 : mode === 'coding' ? 8192 : 1536))), systemPrompt: messages.find(message => message.role === 'system')?.content || '' };
    const onDelta = delta => send('tasse:chat:event', { type: 'delta', id, delta });
    const usesNativeThinking = opts.thinking && modelSupportsThinking(model);
    if (mode !== 'research' && !autoResearch) {
      send('tasse:chat:event', {
        type: 'progress',
        id,
        progress: {
          stage: usesNativeThinking ? 'thinking' : 'preparing',
          message: usesNativeThinking
            ? 'Tasse AI denkt die Antwort im Hintergrund durch …'
            : 'Tasse AI bereitet die Antwort vor …',
        },
      });
    }
    const onProgress = progress => send('tasse:chat:event', { type: 'progress', id, progress });
    const desktopActionHandler = selectPcActionHandler(pcActionsRequested, executeDesktopTool);
    const operation = pcActionsRequested
      ? ollama.chatWithTools(messages, opts, onDelta, onProgress, controller.signal, desktopActionHandler)
      : mode === 'research'
        ? ollama.deepResearch(messages, opts, onProgress, onDelta, controller.signal)
        : autoResearch
          ? ollama.quickResearch(messages, opts, onProgress, onDelta, controller.signal)
          : ollama.chat(messages, opts, onDelta, controller.signal);
    void operation
      .then(result => send('tasse:chat:event', { type: 'complete', id, result: mode === 'research' || autoResearch || result?.usage || (Array.isArray(result?.sources) && result.sources.length > 0) || (Array.isArray(result?.actions) && result.actions.length > 0) ? result : undefined }))
      .catch(error => send('tasse:chat:event', { type: controller.signal.aborted ? 'cancelled' : 'error', id, message: error.message || 'Chat fehlgeschlagen.' }))
      .finally(() => activeChats.delete(id));
    return { id, mode };
  });
  handle('tasse:chat:cancel', async (id) => { const c=activeChats.get(requireText(id,'Stream-ID',100)); if(!c) throw new Error('Chat läuft nicht mehr.'); c.abort(); });
  handle('tasse:workspace:pick', async () => {
    const result = await dialog.showOpenDialog(mainWindow,{ title:'Projektordner für Tasse AI auswählen', properties:['openDirectory','createDirectory'] });
    if(result.canceled || !result.filePaths[0]) return null;
    const chosen = await workspaces.register(result.filePaths[0]);
    await saveHistory({ path:result.filePaths[0], id:chosen.id, displayName:chosen.displayName, openedAt:Date.now() });
    return chosen;
  });
  handle('tasse:workspace:create-default', async rawName => {
    const requested = typeof rawName === 'string' ? rawName : '';
    const safeName = requested.normalize('NFKD').replace(/[\\u0300-\\u036f]/g, '')
      .replace(/[^a-zA-Z0-9 _-]/g, '').trim().replace(/[\\s_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64)
      || 'TasseAI-Projekt';
    const baseDirectory = path.join(app.getPath('documents'), 'Tasse AI Projekte');
    await fs.mkdir(baseDirectory, { recursive: true });
    const baseRealPath = await fs.realpath(baseDirectory);
    let projectPath = '';
    for (let index = 1; index <= 100; index += 1) {
      const suffix = index === 1 ? '' : '-' + index;
      const candidate = path.join(baseRealPath, safeName + suffix);
      try { await fs.mkdir(candidate, { recursive: false }); projectPath = candidate; break; }
      catch (error) { if (error.code !== 'EEXIST') throw error; }
    }
    if (!projectPath) throw new Error('Es konnte kein freier Projektordner angelegt werden.');
    const chosen = await workspaces.register(projectPath);
    await saveHistory({ path:projectPath, id:chosen.id, displayName:chosen.displayName, openedAt:Date.now() });
    return chosen;
  });
  handle('tasse:workspace:recent', async () => (await readHistory()).map(({displayName,openedAt})=>({displayName,openedAt})));
  handle('tasse:workspace:tree', async id => workspaces.tree(requireText(id,'Workspace-ID',100)));
  handle('tasse:workspace:read', async (id, rel) => workspaces.read(requireText(id,'Workspace-ID',100),requireText(rel,'Dateipfad',1024)));
  handle('tasse:workspace:inspect', async id => workspaces.inspect(requireText(id, 'Workspace-ID', 100)));
  handle('tasse:java:build-jar', async (rawWorkspaceId, options) => {
    const workspaceId = requireText(rawWorkspaceId, 'Workspace-ID', 100);
    const mainClass = validateMainClass(typeof options?.mainClass === 'string' ? options.mainClass : '');
    const { absolutePath: projectRoot } = await workspaces.resolveDirectory(workspaceId, '.');
    const inspection = await inspectJavaProject(projectRoot);
    if (!inspection.sourceCount) throw new Error('In diesem Projekt wurden keine Java-Dateien gefunden.');
    const toolLabel = inspection.buildTool === 'maven'
      ? 'Maven: clean package (führt auch vorhandene Tests aus)'
      : inspection.buildTool === 'gradle'
        ? 'Gradle: clean build (führt vorhandene Tests aus)'
        : 'JDK: javac + jar (kompiliert Java-Quelldateien)';
    const approved = await confirmMainProcessAction({
      title: 'Java-JAR erstellen?',
      message: 'Ein JAR für „' + workspaces.get(workspaceId).displayName + '“ erstellen?',
      detail: 'Erkannte Java-Dateien: ' + inspection.sourceCount
        + '\nBuild-Verfahren: ' + toolLabel
        + '\nAusgabe: dist/TasseAI.jar'
        + '\nHauptklasse: ' + (mainClass || inspection.suggestedMainClass || 'keine · Bibliotheks-JAR')
        + '\n\nBei Maven/Gradle werden Projekt-Build-Skripte und Tests mit deinen normalen Benutzerrechten ausgeführt. Das ist keine Sandbox. Prüfe nur Projekte, denen du vertraust. Vorhandene dist/TasseAI.jar wird nach erfolgreichem Build ersetzt.',
      confirmLabel: 'JAR erstellen',
    });
    if (!approved) return { cancelled: true };
    return buildJavaJar({ projectRoot, mainClass });
  });
  handle('tasse:workspace:search', async (id, query, options) => ollama.searchWorkspace(
    workspaces,
    requireText(id, 'Workspace-ID', 100),
    requireText(query, 'Suchbegriff', 240),
    options && typeof options === 'object' ? options : {},
  ));
  handle('tasse:lsp:start', async (rawWorkspaceId, rawLanguage) => {
    const workspaceId = requireText(rawWorkspaceId, 'Workspace-ID', 100);
    const language = requireText(rawLanguage, 'Programmiersprache', 24).toLowerCase();
    const server = await languageServers.resolveServer(workspaceId, language);
    const approved = await confirmMainProcessAction({
      title: 'Language-Server starten?',
      message: server.name + ' für ' + language + ' starten?',
      detail: 'Programm: ' + server.command + '\nArbeitsordner: ' + server.cwd
        + '\n\nEin Language-Server erhält Zugriff auf die Quelldateien des ausgewählten Projekts und läuft mit den normalen Rechten deines Benutzerkontos. Er kann abhängig von seiner Implementierung weitere Projektwerkzeuge aufrufen. Tasse AI übernimmt niemals automatisch Dateiänderungen des Servers. Starte nur Server, denen du vertraust.',
      confirmLabel: 'Language-Server starten',
    });
    if (!approved) return { cancelled: true };
    return languageServers.start(workspaceId, server);
  });
  handle('tasse:lsp:message', async (rawId, message) => {
    const id = requireText(rawId, 'Language-Server-ID', 100);
    return languageServers.send(id, message);
  });
  handle('tasse:lsp:stop', async rawId => languageServers.stop(requireText(rawId, 'Language-Server-ID', 100)));
  handle('tasse:proposal:list', async id => proposals.list(id));
  handle('tasse:proposal:create', async (id, rel, content, revision) => proposals.propose(requireText(id,'Workspace-ID',100),requireText(rel,'Dateipfad',1024),content,revision));
  handle('tasse:proposal:apply', async rawId => {
    const id = requireText(rawId, 'Vorschlags-ID', 100);
    const proposal = proposals.describeProposal(id);
    const approved = await confirmMainProcessAction({
      title: proposal.isNewFile ? 'Neue Projektdatei erstellen?' : 'Projektdatei ändern?',
      message: `${proposal.relativePath} wirklich übernehmen?`,
      detail: `Geänderte Zeilen: ${proposal.changedLines}\n\nDie Änderung wird im ausgewählten Projektordner geschrieben. Vorhandene Dateien werden vorher außerhalb des Projektordners gesichert; Undo bleibt verfügbar.`,
      confirmLabel: proposal.isNewFile ? 'Datei erstellen' : 'Änderung übernehmen',
    });
    if (!approved) return { cancelled: true };
    return proposals.apply(id);
  });
  handle('tasse:proposal:apply-many', async rawIds => {
    if (!Array.isArray(rawIds) || rawIds.length < 1 || rawIds.length > 50) throw new Error('Bitte wähle zwischen 1 und 50 Änderungsvorschlägen aus.');
    const ids = rawIds.map(id => requireText(id, 'Vorschlags-ID', 100));
    if (new Set(ids).size !== ids.length) throw new Error('Doppelte Änderungsvorschläge können nicht gesammelt übernommen werden.');
    const descriptions = ids.map(id => proposals.describeProposal(id));
    const workspaceId = descriptions[0].workspaceId;
    if (descriptions.some(item => item.workspaceId !== workspaceId)) throw new Error('Sammel-Freigaben sind nur innerhalb eines Projekts möglich.');
    const workspace = workspaces.get(workspaceId);
    const preview = descriptions.slice(0, 20).map(item => `${item.isNewFile ? 'NEU' : 'ÄNDERN'} · ${item.relativePath} · ${item.changedLines} Diff-Zeilen`).join('\\n');
    const approved = await confirmMainProcessAction({
      title: 'Mehrere Projektdateien übernehmen?',
      message: `${descriptions.length} Änderungsvorschläge für „${workspace.displayName}“ gemeinsam übernehmen?`,
      detail: `${preview}${descriptions.length > 20 ? `\\n… und ${descriptions.length - 20} weitere Dateien` : ''}\\n\\nAlle Dateien werden zuerst geprüft und gesichert. Schlägt das Schreiben fehl, versucht Tasse AI bereits begonnene Änderungen zurückzusetzen. Für jede Datei bleibt ein eigener Undo-Eintrag verfügbar.`,
      confirmLabel: 'Alle Änderungen übernehmen',
    });
    if (!approved) return { cancelled: true };
    return proposals.applyMany(ids);
  });
  handle('tasse:proposal:discard', async id => proposals.discard(requireText(id,'Vorschlags-ID',100)));
  handle('tasse:proposal:undo', async rawId => {
    const id = requireText(rawId, 'Undo-ID', 100);
    const undo = proposals.describeUndo(id);
    const approved = await confirmMainProcessAction({
      title: 'Projektänderung rückgängig machen?',
      message: `${undo.relativePath} auf den gesicherten Stand zurücksetzen?`,
      detail: undo.restoresExistingFile ? 'Die Datei wird aus dem Backup wiederhergestellt. Neuere manuelle Änderungen verhindern Undo.' : 'Die von Tasse AI neu erstellte Datei wird entfernt.',
      confirmLabel: 'Rückgängig machen',
    });
    if (!approved) return { cancelled: true };
    return proposals.undo(id);
  });
  handle('tasse:agent:start', async input => {
    if(!input || typeof input!=='object') throw new Error('Agent-Anfrage ist ungültig.');
    const model=requireText(input.model||'qwen3:4b','Coding-Modell',120);
    const workspaceId = requireText(input.workspaceId,'Workspace-ID',100);
    const savedMemory = await memories.list(workspaceId);
    return { id: agent.start({
      workspaceId,
      task: requireText(input.task, 'Aufgabe', 20000),
      projectMemory: savedMemory,
      model,
      contextLength: Number(input.contextLength) || 8192,
      maxTokens: Number(input.maxTokens) || 8192,
      maxSteps: Number(input.maxSteps) || 1000,
      maxDurationMs: Number(input.maxDurationMs) || 7200000,
      autoRunChecks: input.autoRunChecks === true,
    }, event => send('tasse:agent:event', event)) };
  });
  handle('tasse:agent:cancel', async id => agent.cancel(requireText(id,'Agent-Lauf-ID',100)));
  handle('tasse:terminal:run', async rawId => {
    const id = requireText(rawId, 'Terminal-Vorschlags-ID', 100);
    const proposal = agent.getTerminalProposal(id);
    const approved = await confirmMainProcessAction({
      title: 'Projektbefehl ausführen?',
      message: proposal.command,
      detail: proposal.usesSandbox
        ? `Temporäre Prüfkopie außerhalb des Originalprojekts. ${proposal.sandboxFileCount} Dateien kopiert.\nArbeitsordner in der Kopie: ${proposal.cwdRelativePath}\n${proposal.sandboxDependenciesExcluded ? 'node_modules wurde bewusst nicht kopiert; installierte Pakete können im Test fehlen.\n' : ''}\nDas ist keine vollständige Betriebssystem-Sandbox. Der Befehl startet Projektcode mit deinen normalen Benutzerrechten und kann prinzipiell auch andere Dateien ändern, auf die dein Konto Zugriff hat. Die Agenten-Änderungsvorschläge werden jedoch nur in die temporäre Kopie geschrieben.`
        : `Arbeitsordner: ${proposal.cwdRelativePath}\n\nProjekt-Testbefehle können Code aus dem geöffneten Projekt starten und auf Dateien zugreifen, die deinem Windows-Benutzerkonto zugänglich sind. Starte den Befehl nur, wenn du dem Projekt und dem Befehl vertraust.`,
      confirmLabel: 'Befehl ausführen',
    });
    if (!approved) return { cancelled: true };
    return agent.runTerminal(id);
  });
  handle('tasse:terminal:discard', async id => agent.discardTerminal(requireText(id,'Terminal-Vorschlags-ID',100)));
  handle('tasse:history:list', async () => conversations.list());
  handle('tasse:history:get', async id => conversations.get(requireText(id, 'Gesprächs-ID', 100)));
  handle('tasse:history:save', async input => conversations.save(input));
  handle('tasse:history:delete', async id => conversations.delete(requireText(id, 'Gesprächs-ID', 100)));
  handle('tasse:memory:list', async scope => memories.list(typeof scope === 'string' ? scope : 'global'));
  handle('tasse:memory:add', async (scope, text, metadata = {}) => {
    if (scope !== 'global') workspaces.get(requireText(scope, 'Workspace-ID', 100));
    const safeMetadata = metadata && typeof metadata === 'object'
      ? { kind: metadata.kind === 'learning' ? 'learning' : 'note',
          source: metadata.source === 'review' ? 'review' : 'manual',
          file: typeof metadata.file === 'string' ? metadata.file.slice(0, 1024) : '' }
      : {};
    return memories.add(scope || 'global', requireText(text, 'Gedächtnisnotiz', 1500), safeMetadata);
  });
  handle('tasse:memory:update', async (scope, id, text) => {
    const safeScope = scope || 'global';
    if (safeScope !== 'global') workspaces.get(requireText(safeScope, 'Workspace-ID', 100));
    return memories.update(safeScope, requireText(id, 'Gedächtnis-ID', 100), requireText(text, 'Gedächtnisnotiz', 1500));
  });
  handle('tasse:memory:delete', async id => memories.remove(requireText(id, 'Gedächtnis-ID', 100)));
  handle('tasse:git:status', async id => gitService.status(requireText(id, 'Workspace-ID', 100)));
  handle('tasse:git:diff', async id => gitService.diff(requireText(id, 'Workspace-ID', 100)));
  handle('tasse:git:log', async id => gitService.log(requireText(id, 'Workspace-ID', 100)));
  handle('tasse:git:commit', async (rawId, rawMessage) => {
    const id = requireText(rawId, 'Workspace-ID', 100);
    const message = requireText(rawMessage, 'Commit-Nachricht', 120);
    const workspace = workspaces.get(id);
    const status = await gitService.status(id);
    if (!status.ok) throw new Error(status.stderr || 'Git-Status konnte nicht gelesen werden.');
    const approved = await confirmMainProcessAction({
      title: 'Git-Commit erstellen?',
      message,
      detail: `Projekt: ${workspace.displayName}\n\nGit-Status:\n${String(status.stdout || 'Keine Statusdaten.').slice(0, 4500)}\n\nAlle aktuellen Projektänderungen werden gestaged und mit dieser Nachricht committed.`,
      confirmLabel: 'Commit erstellen',
    });
    if (!approved) return { cancelled: true };
    return gitService.commit(id, message);
  });
  handle('tasse:pc:open-project', async rawId => {
    const id = requireText(rawId, 'Workspace-ID', 100);
    const workspace = workspaces.get(id);
    const approved = await confirmMainProcessAction({
      title: 'Projektordner öffnen?',
      message: `„${workspace.displayName}“ im Windows-Explorer öffnen?`,
      detail: 'Dadurch wird nur der ausgewählte Projektordner geöffnet.',
      confirmLabel: 'Explorer öffnen',
    });
    if (!approved) return { cancelled: true };
    return pcActions.openProject(id);
  });
  handle('tasse:pc:open-file', async (rawId, rawPath) => {
    const id = requireText(rawId, 'Workspace-ID', 100);
    const relativePath = requireText(rawPath, 'Dateipfad', 1024);
    const workspace = workspaces.get(id);
    const approved = await confirmMainProcessAction({
      title: 'Projektdatei in Windows öffnen?',
      message: relativePath,
      detail: `Projekt: ${workspace.displayName}\nDie Datei wird mit der unter Windows zugeordneten Standardanwendung geöffnet.`,
      confirmLabel: 'Datei öffnen',
    });
    if (!approved) return { cancelled: true };
    return pcActions.openFile(id, relativePath);
  });
  handle('tasse:pc:launch-app', async rawAppId => {
    const appId = requireText(rawAppId, 'Programmkennung', 40);
    const labels = { notepad: 'Editor', calculator: 'Rechner', explorer: 'Explorer', firefox: 'Firefox', norisk: 'NoRisk Client' };
    const approved = await confirmMainProcessAction({
      title: 'Windows-Anwendung starten?',
      message: `${labels[appId] || appId} starten?`,
      detail: 'Tasse AI startet nur eine Anwendung aus der festgelegten Programmliste.',
      confirmLabel: 'Anwendung starten',
    });
    if (!approved) return { cancelled: true };
    return pcActions.launch(appId);
  });
  handle('tasse:multiagent:start', async input => {
    if (!input || typeof input !== 'object') throw new Error('Multi-Agent-Aufgabe ist ungültig.');
    const workspaceId = requireText(input.workspaceId, 'Workspace-ID', 100);
    workspaces.get(workspaceId);
    const model = requireText(input.model || 'qwen3:4b', 'Modell', 120);
    const savedMemory = await memories.list(workspaceId);
    return multiAgent.start({
      workspaceId, task: requireText(input.task, 'Aufgabe', 20000), projectMemory: savedMemory,
      model, contextLength: Number(input.contextLength) || 4096,
      maxTokens: Number(input.maxTokens) || 4096,
      maxSteps: Number(input.maxSteps) || 1000,
      maxDurationMs: Number(input.maxDurationMs) || 7200000,
      autoRunChecks: input.autoRunChecks === true,
    }, event => send('tasse:agent:event', event));
  });
  handle('tasse:multiagent:cancel', async id => multiAgent.cancel(requireText(id, 'Multi-Agent-ID', 100)));
  handle('tasse:model:search-catalog', async query => searchOllamaModelCatalog(query));
  handle('tasse:virustotal:status', async () => virusTotal.status());
  handle('tasse:virustotal:set-key', async key => virusTotal.setApiKey(requireText(key, 'VirusTotal-API-Schlüssel', 256)));
  handle('tasse:virustotal:remove-key', async () => virusTotal.removeApiKey());
  handle('tasse:virustotal:lookup', async hash => virusTotal.lookupHash(requireText(hash, 'SHA-256-Hash', 64)));
  handle('tasse:virustotal:upload', async input => {
    if (!input || typeof input !== 'object') throw new Error('Datei-Upload ist ungültig.');
    if (typeof input.fileName !== 'string' || input.fileName.length > 180) throw new Error('Dateiname ist ungültig.');
    if (!(input.bytes instanceof Uint8Array) && !Buffer.isBuffer(input.bytes)) throw new Error('Dateiinhalt wurde nicht als Binärdaten übergeben.');
    return virusTotal.uploadFile({ fileName: input.fileName, mimeType: input.mimeType, bytes: input.bytes });
  });
  handle('tasse:virustotal:analysis', async id => virusTotal.getAnalysis(requireText(id, 'VirusTotal-Analyse-ID', 180)));
  handle('tasse:threat-intel:status', async () => threatIntel.status());
  handle('tasse:threat-intel:set-key', async (provider, key) => threatIntel.setKey(requireText(provider, 'Anbieter', 40), requireText(key, 'API-Schlüssel', 256)));
  handle('tasse:threat-intel:remove-key', async provider => threatIntel.removeKey(requireText(provider, 'Anbieter', 40)));
  handle('tasse:threat-intel:hash', async hash => threatIntel.lookupHash(requireText(hash, 'SHA-256-Hash', 64)));
  handle('tasse:threat-intel:url', async url => threatIntel.checkUrl(requireText(url, 'URL', 2048)));
  handle('tasse:threat-intel:urlscan', async input => {
    if (!input || typeof input !== 'object') throw new Error('urlscan-Anfrage ist ungültig.');
    return threatIntel.submitUrlscan(requireText(input.url, 'URL', 2048), input.visibility || 'private');
  });
  handle('tasse:threat-intel:osv', async input => {
    if (!input || typeof input !== 'object') throw new Error('Paketabfrage ist ungültig.');
    return threatIntel.queryOsvPackage(input);
  });
  handle('tasse:threat-intel:scorecard', async repository => threatIntel.queryScorecard(requireText(repository, 'GitHub-Repository', 300)));
  handle('tasse:integrations:status', async () => creatorIntegrations.status());
  handle('tasse:integrations:set-key', async (provider, key) => creatorIntegrations.setKey(requireText(provider, 'Anbieter', 40), requireText(key, 'API-Schlüssel', 2000)));
  handle('tasse:integrations:remove-key', async provider => creatorIntegrations.removeKey(requireText(provider, 'Anbieter', 40)));
  handle('tasse:integrations:pexels-search', async input => {
    if (!input || typeof input !== 'object') throw new Error('Pexels-Suche ist ungültig.');
    return creatorIntegrations.searchPexels(requireText(input.query, 'Suchbegriff', 160), input.type || 'photos');
  });
  handle('tasse:integrations:deepl-translate', async input => {
    if (!input || typeof input !== 'object') throw new Error('Übersetzungsanfrage ist ungültig.');
    return creatorIntegrations.translateDeepL(input);
  });
  handle('tasse:integrations:discord-send', async input => {
    if (!input || typeof input !== 'object') throw new Error('Discord-Nachricht ist ungültig.');
    return creatorIntegrations.sendDiscordMessage(input);
  });
  handle('tasse:integrations:notion-create', async input => {
    if (!input || typeof input !== 'object') throw new Error('Notion-Seite ist ungültig.');
    return creatorIntegrations.createNotionPage(input);
  });
  handle('tasse:integrations:huggingface-search', async query => creatorIntegrations.searchHuggingFace(requireText(query, 'Suchbegriff', 120)));
  handle('tasse:integrations:twitch-search', async login => creatorIntegrations.searchTwitchVideos(requireText(login, 'Twitch-Kanalname', 60)));
  handle('tasse:integrations:github-actions', async input => {
    if (!input || typeof input !== 'object') throw new Error('GitHub-Abfrage ist ungültig.');
    return creatorIntegrations.getGithubActions(input);
  });
  handle('tasse:integrations:tiktok-upload-draft', async () => {
    const selection = await dialog.showOpenDialog(mainWindow, {
      title: 'TikTok-Video als Entwurf auswählen',
      properties: ['openFile'],
      filters: [{ name: 'Videos', extensions: ['mp4', 'mov', 'webm'] }],
    });
    if (selection.canceled || !selection.filePaths[0]) return { cancelled: true };
    return creatorIntegrations.uploadTikTokDraft(selection.filePaths[0]);
  });
  handle('tasse:integrations:fal-generate', async input => {
    if (!input || typeof input !== 'object') throw new Error('Cloud-Medienauftrag ist ungültig.');
    return creatorIntegrations.generateFalMedia(input);
  });
  handle('tasse:integrations:open-output-folder', async () => {
    const result = await creatorIntegrations.openOutputFolder();
    const error = await shell.openPath(result.path);
    if (error) throw new Error('Der Medienordner konnte nicht geöffnet werden: ' + error);
    return { opened: true };
  });
  handle('tasse:model:pull', async model => {
    const safeModel = requireText(model, 'Modellname', 120);
    const id = cryptoId(); const controller = new AbortController(); activeModelPulls.set(id, controller);
    void ollama.pullModel(safeModel, progress => send('tasse:model:event', { id, type: 'progress', progress }), controller.signal)
      .then(result => send('tasse:model:event', { id, type: 'complete', result }))
      .catch(error => send('tasse:model:event', { id, type: controller.signal.aborted ? 'cancelled' : 'error', message: error.message }))
      .finally(() => activeModelPulls.delete(id));
    return { id };
  });
  handle('tasse:model:cancel-pull', async id => { const controller = activeModelPulls.get(requireText(id, 'Download-ID', 100)); if (!controller) throw new Error('Modell-Download läuft nicht mehr.'); controller.abort(); });
  handle('tasse:model:delete', async rawModel => {
    const model = requireText(rawModel, 'Modellname', 120);
    const current = await ollama.health();
    if ((current.models || []).length <= 1) throw new Error('Das letzte lokale Modell kann nicht gelöscht werden.');
    if (!(current.models || []).some(item => item.name === model)) throw new Error('Dieses Modell ist nicht mehr installiert.');
    const approved = await confirmMainProcessAction({
      title: 'Lokales KI-Modell löschen?',
      message: `Das Modell „${model}“ von diesem PC entfernen?`,
      detail: 'Der Modell-Download kann später erneut gestartet werden. Deine Projektdateien werden dadurch nicht verändert.',
      confirmLabel: 'Modell löschen',
    });
    if (!approved) return { cancelled: true };
    return ollama.deleteModel(model);
  });
  handle('tasse:model:upgrade-default', async () => {
    const target = 'qwen3.8:27b-q8_0';
    const legacy = 'qwen3:4b';
    const current = await ollama.health();
    if (!current.ok || !(current.models || []).some(item => item.name === target)) {
      throw new Error('Qwen3.8 Q8 muss zuerst vollständig heruntergeladen werden.');
    }
    const removesLegacy = (current.models || []).some(item => item.name === legacy);
    const approved = await confirmMainProcessAction({
      title: 'Tasse AI auf Qwen3.8 Q8 umstellen?',
      message: 'Tasse AI prüft nur die lokalen Modellinformationen und setzt Qwen3.8 Q8 als Chat-Standard.',
      detail: 'Dabei wird das 30-GB-Modell nicht für einen Antwort- oder Geschwindigkeitstest in RAM/VRAM geladen. Das bisherige Modell und alle anderen Modelle bleiben installiert.',
      confirmLabel: 'Als Standard übernehmen',
    });
    if (!approved) return { cancelled: true };
    return ollama.upgradeDefaultModel();
  });
  handle('tasse:model:import-gguf', async modelName => {
    const name = requireText(modelName, 'Modellname', 100);
    const result = await dialog.showOpenDialog(mainWindow, { title: 'Lokale GGUF-Datei für Tasse AI auswählen', properties: ['openFile'], filters: [{ name: 'GGUF-Modell', extensions: ['gguf'] }] });
    if (result.canceled || !result.filePaths[0]) return null;
    return modelManager.importGGUF(result.filePaths[0], name);
  });
  handle('tasse:preview:start', async (workspaceId, relativePath, content) => previewService.start(requireText(workspaceId, 'Workspace-ID', 100), requireText(relativePath, 'HTML-Dateipfad', 1024), typeof content === 'string' ? content : null));
  handle('tasse:preview:update', async (workspaceId, relativePath, content) => previewService.update(requireText(workspaceId, 'Workspace-ID', 100), requireText(relativePath, 'HTML-Dateipfad', 1024), content));
  handle('tasse:preview:stop', async workspaceId => previewService.stop(requireText(workspaceId, 'Workspace-ID', 100)));
  handle('tasse:file:save', async input => saveAssistantArtifact(input, dialog, mainWindow, app.getPath('downloads')));
  handle('tasse:artifact:export', async input => saveArtifactExport(input, dialog, mainWindow, app.getPath('downloads')));
  handle('tasse:file:pick-import', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Dateien an den Chat anhängen',
      defaultPath: app.getPath('documents'),
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Alle Dateien', extensions: ['*'] }],
    });
    if (result.canceled || !result.filePaths.length) return [];
    if (result.filePaths.length > 8) throw new Error('Bitte maximal 8 Dateien gleichzeitig auswählen.');
    const attachments = [];
    for (const filePath of result.filePaths) {
      const imported = await readChatFile(filePath);
      if (imported.kind === 'video') {
        try {
          const video = await clipStudio.inspectVideo(filePath);
          attachments.push({ ...imported, duration: Number(video.duration) || 0 });
        } catch { attachments.push(imported); }
      } else attachments.push(imported);
    }
    const totalImageBytes = attachments.filter(item => item.kind === 'image')
      .reduce((sum, item) => sum + Math.floor((item.base64 || '').length * 3 / 4), 0);
    if (totalImageBytes > 16 * 1024 * 1024) throw new Error('Die ausgewählten Bilder sind zusammen größer als 16 MB. Bitte wähle weniger oder kleinere Bilder.');
    return attachments;
  });
  handle('tasse:image:status', async () => imageGen.status());
  handle('tasse:image:generate', async request => imageGen.generate(request));
  handle('tasse:image:save', async input => imageGen.saveGeneratedImage(input));
  handle('tasse:image:open-folder', async () => {
    const folder = path.join(app.getPath('pictures'), 'Tasse AI');
    await fs.mkdir(folder, { recursive: true });
    const error = await shell.openPath(folder);
    if (error) throw new Error('Der Bilderordner konnte nicht geöffnet werden: ' + error);
    return { opened: true };
  });
  handle('tasse:image:cancel', async () => imageGen.cancel());
  handle('tasse:clip:search-broll', async query => clipStudio.searchBroll(requireText(query, 'B-Roll-Suchbegriff', 120)));
  handle('tasse:clip:search-music', async query => clipStudio.searchMusic(requireText(query, 'Musik-Suchbegriff', 120)));
  handle('tasse:clip:status', async () => ({
    ...await clipStudio.status(),
    youtApi: await youtApi.status(),
  }));
  handle('tasse:voice:transcribe', async input => clipStudio.transcribeVoiceAudio(input));
  handle('tasse:clip:yout-key:set', async key => youtApi.setApiKey(requireText(key, 'Yout-API-Schlüssel', 1024)));
  handle('tasse:clip:yout-key:remove', async () => youtApi.removeApiKey());
  handle('tasse:clip:yout-usage-confirm', async confirmed => youtApi.setUsageConfirmed(confirmed));
  handle('tasse:clip:yout-cancel', async downloadId => youtApi.cancel(requireText(downloadId, 'Yout-Download-ID', 100)));
  handle('tasse:clip:open-source-page', async input => {
    if (!input || typeof input !== 'object') throw new Error('Video-Link-Anfrage ist ungültig.');
    const prepared = clipStudio.prepareSourceLink(input);
    const useYoutApi = input.useYoutApi === true && ['youtube', 'twitch'].includes(prepared.provider);
    if (useYoutApi) {
      clipDownloadWatcher.stop();
      const started = await youtApi.startDownload({
        url: prepared.sourceUrl,
        rightsConfirmed: input.rightsConfirmed === true,
        quality: input.quality || '720',
      }, event => send('tasse:clip:download-event', event));
      return {
        provider: prepared.provider,
        kind: prepared.kind,
        message: started.message,
        downloadDirectory: path.join(youtApi.root, 'sources'),
        downloadId: started.downloadId,
        mode: 'yout-api-background',
      };
    }

    let monitorWarning = '';
    try {
      clipDownloadWatcher.start(prepared.provider);
    } catch (error) {
      monitorWarning = error?.message || 'Der Download-Ordner konnte nicht überwacht werden.';
    }
    if (prepared.provider === 'twitch' && prepared.sourceUrl) {
      clipboard.writeText(prepared.sourceUrl);
    }
    try {
      await shell.openExternal(prepared.officialPage);
    } catch (error) {
      clipDownloadWatcher.stop();
      throw error;
    }
    return {
      provider: prepared.provider,
      kind: prepared.kind,
      message: prepared.message,
      downloadDirectory: clipDownloadWatcher.directory,
      monitorWarning,
      mode: 'browser-assisted',
    };
  });
  handle('tasse:clip:set-tool', async key => {
    const allowed = ['ffmpeg', 'ffprobe', 'whisperCli', 'whisperModel'];
    if (!allowed.includes(key)) throw new Error('Unbekanntes Clip-Werkzeug.');
    const model = key === 'whisperModel';
    const result = await dialog.showOpenDialog(mainWindow, {
      title: model ? 'Whisper-Modell auswählen' : 'Programmdatei auswählen',
      properties: ['openFile'],
      filters: [{ name: model ? 'Whisper GGML-Modell' : 'Windows-Programm', extensions: model ? ['bin'] : ['exe'] }],
    });
    if (result.canceled || !result.filePaths[0]) return null;
    return clipStudio.setToolPath(key, result.filePaths[0]);
  });
  handle('tasse:clip:pick-video', async () => {
    clipDownloadWatcher.stop();
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Video für Clip Studio auswählen',
      defaultPath: app.getPath('videos'),
      properties: ['openFile'],
      filters: [
        { name: 'Videodateien', extensions: [...VIDEO_EXT].map(extension => extension.slice(1)) },
        { name: 'Alle Dateien', extensions: ['*'] },
      ],
    });
    if (result.canceled || !result.filePaths[0]) return null;
    return clipStudio.inspectVideo(result.filePaths[0]);
  });
  handle('tasse:clip:pick-output', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Exportordner für Clips auswählen',
      properties: ['openDirectory', 'createDirectory'],
    });
    return result.canceled || !result.filePaths[0] ? null : result.filePaths[0];
  });
  handle('tasse:clip:analyze', async input => { clipDownloadWatcher.stop(); return clipStudio.startAnalysis(input, event => send('tasse:clip:event', event)); });
  handle('tasse:clip:stop-download-watch', async () => { clipDownloadWatcher.stop(); youtApi.cancelAll(); return { stopped: true }; });
  handle('tasse:clip:feedback', async input => clipStudio.recordFeedback(input));
  handle('tasse:clip:cancel', async id => clipStudio.cancel(requireText(id, 'Clip-Auftrags-ID', 100)));
  handle('tasse:clip:export', async input => {
    if (!input || typeof input !== 'object') throw new Error('Clip-Export-Anfrage ungültig.');
    const folder = await dialog.showOpenDialog(mainWindow, {
      title: 'Zielordner für fertige Clips auswählen',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (folder.canceled || !folder.filePaths[0]) return null;
    return clipStudio.exportClips({ ...input, outputDirectory: folder.filePaths[0] }, event => send('tasse:clip:event', event));
  });
  handle('tasse:clip:auto-export', async input => {
    if (!input || typeof input !== 'object') throw new Error('Automatischer Clip-Export ist ungültig.');
    const outputDirectory = clipStudio.defaultOutputDirectory();
    const clipCount = Array.isArray(input.clipIds) ? input.clipIds.length : 0;
    const approved = await confirmMainProcessAction({
      title: 'Clips automatisch exportieren?',
      message: `${clipCount || 'Die ausgewählten'} Clips in den Standard-Exportordner schreiben?`,
      detail: `Zielordner: ${outputDirectory}\nFormat: ${String(input.format || 'mp4').slice(0, 20)}\n\nEs werden neue Videodateien im Exportordner erstellt. Bereits vorhandene Dateien werden nicht ungefragt überschrieben.`,
      confirmLabel: 'Clips exportieren',
    });
    if (!approved) return { cancelled: true };
    return clipStudio.exportClips(
      { ...input, outputDirectory },
      event => send('tasse:clip:event', event),
    );
  });
  handle('tasse:clip:open-output', async directory => {
    requireText(directory, 'Exportordner', 2048);
    if (!path.isAbsolute(directory)) throw new Error('Exportordner muss ein absoluter Pfad sein.');
    const stat = await fs.lstat(directory);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Exportordner ist ungültig.');
    const error = await shell.openPath(directory);
    if (error) throw new Error(error);
    return { opened: true };
  });
  handle('tasse:clip:open-tiktok-upload', async () => {
    await shell.openExternal('https://www.tiktok.com/upload');
    return { opened: true, mode: 'manual-user-confirmation' };
  });
  handle('tasse:open:ollama', async () => shell.openExternal('https://ollama.com/download/windows'));
  return () => {
    for (const id of activeChats.keys()) activeChats.get(id)?.abort();
    for (const controller of activeModelPulls.values()) controller.abort();
    clipDownloadWatcher?.stop();
    imageGen?.dispose();
    youtApi?.cancelAll();
    for (const id of clipStudio.active.keys()) { try { void clipStudio.cancel(id); } catch {} }
    for (const id of agent.runs.keys()) { try { agent.cancel(id); } catch {} }
    for (const id of multiAgent.runs.keys()) { try { multiAgent.cancel(id); } catch {} }
    void previewService.stopAll();
    for (const c of channels) ipcMain.removeHandler(c);
  };
}
function cryptoId(){ return require('node:crypto').randomUUID(); }

async function createWindow() {
  startupFailureShown = false;
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 980,
    minHeight: 680,
    show: false,
    backgroundColor: '#101117',
    title: 'Tasse AI',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  const guardAppNavigation = (event, url) => {
    const allowed = isAllowedAppNavigation(url, {
      devServerUrl: process.env.TASSE_DEV_SERVER || '',
      appFilePath: path.join(__dirname, '..', 'dist', 'index.html'),
    });
    if (!allowed) event.preventDefault();
  };
  mainWindow.webContents.on('will-navigate', guardAppNavigation);
  mainWindow.webContents.on('will-redirect', guardAppNavigation);
  mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return;
    void showStartupError(
      'Die Tasse-AI-Oberfläche konnte nicht geladen werden.',
      `${errorDescription} (Code ${errorCode})\nAdresse: ${validatedURL}`,
    );
  });
  mainWindow.webContents.on('console-message', (_event, details, legacyMessage) => {
    if (details && typeof details === 'object') {
      if ((details.level ?? 0) >= 2) writeAppLog('RENDERER', details.message || 'Renderer-Konsole', `${details.sourceId || ''}:${details.lineNumber || ''}`);
    } else if (Number(details) >= 2) {
      writeAppLog('RENDERER', String(legacyMessage || 'Renderer-Konsole'));
    }
  });
  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    const reason = details?.reason || 'unbekannt';
    const exitCode = details?.exitCode ?? 'unbekannt';
    void showStartupError('Die Tasse-AI-Oberfläche wurde beendet.', `Renderer-Grund: ${reason}; Exit-Code: ${exitCode}. Protokoll: ${logFile()}`);
  });
  mainWindow.webContents.on('unresponsive', () => writeAppLog('WARN', 'Renderer reagiert nicht mehr.'));
  mainWindow.once('ready-to-show', () => {
    if (!startupFailureShown && mainWindow && !mainWindow.isDestroyed()) mainWindow.show();
  });
  mainWindow.on('closed', () => { mainWindow = null; });

  try {
    if (process.env.TASSE_DEV_SERVER) {
      await mainWindow.loadURL(process.env.TASSE_DEV_SERVER);
    } else {
      const builtPage = path.join(__dirname, '..', 'dist', 'index.html');
      try { await fs.access(builtPage); }
      catch { throw new Error(`Build-Datei fehlt: ${builtPage}. Bitte zuerst npm run build ausführen.`); }
      await mainWindow.loadFile(builtPage);
    }
    writeAppLog('INFO', 'Fensterinhalt erfolgreich geladen.');
    // Detect a failed React boot instead of leaving a permanently black window.
    // Monaco and the bundled renderer may need a few seconds on a cold first start.
    let rootState = null;
    for (let attempt = 0; attempt < 48; attempt += 1) {
      if (!mainWindow || mainWindow.isDestroyed() || startupFailureShown) break;
      try {
        rootState = await mainWindow.webContents.executeJavaScript(
          '(() => { const root = document.getElementById("root"); return { exists: !!root, children: root ? root.childElementCount : 0, title: document.title }; })()',
        );
      } catch { rootState = null; }
      if (rootState?.exists && rootState.children > 0) break;
      await new Promise(resolve => setTimeout(resolve, 250));
    }
    if (mainWindow && !mainWindow.isDestroyed() && !startupFailureShown) {
      if (!rootState?.exists || rootState.children === 0) {
        await showStartupError(
          'Die Oberfläche blieb leer.',
          'Die HTML-Datei wurde geladen, aber React hat innerhalb von 12 Sekunden keine Oberfläche aufgebaut. Prüfe die Renderer-Fehler im Protokoll.',
        );
      } else {
        mainWindow.show();
      }
    }
  } catch (error) {
    await showStartupError('Tasse AI konnte nicht geöffnet werden.', error?.stack || error?.message || String(error));
  }
}

app.whenReady().then(async () => {
  configureAppPermissions();
  writeAppLog('INFO', `Start Tasse AI ${app.getVersion()} · ${process.platform} · UI-GPU=${process.env.TASSE_ENABLE_UI_GPU === '1' ? 'aktiviert' : 'Softwaremodus'}`);
  disposeIpc = registerIpc();
  await createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) void createWindow();
  });
}).catch(error => {
  writeAppLog('FATAL', 'Tasse AI konnte nicht starten.', error?.stack || error?.message || String(error));
  try { dialog.showErrorBox('Tasse AI konnte nicht starten', `${error?.message || String(error)}\n\nProtokoll: ${logFile()}`); } catch {}
  app.quit();
});
app.on('before-quit',()=>{try{disposeIpc();}catch{};try{void languageServers?.stopAll();}catch{}});
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit();});

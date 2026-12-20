const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { WorkspaceService, validatePcCommand, requiresExplicitPcCommandApproval, executePcCommand } = require('../electron/services.cjs');
const {
  ConversationStore,
  MemoryStore,
  PcActionService,
  MultiAgentService,
  selectReviewerModel,
  PreviewService,
  isPublicIp,
  assertPublicResearchUrl,
  isProtectedPreviewPath,
} = require('../electron/features.cjs');

async function temporaryDirectory(prefix = 'tasse-0.3-') {
  return fs.mkdtemp(path.join(os.tmpdir(), prefix));
}

test('memory writes are serialized and concurrent additions are not lost', async () => {
  const base = await temporaryDirectory();
  try {
    const memory = new MemoryStore(base);
    const entries = await Promise.all(Array.from({ length: 24 }, (_, index) => memory.add('global', `Notiz ${index}`)));
    const saved = await memory.list('global');
    assert.equal(entries.length, 24);
    assert.equal(saved.length, 24);
    assert.equal(new Set(saved.map(item => item.id)).size, 24);
  } finally { await fs.rm(base, { recursive: true, force: true }); }
});

test('conversation saves remain atomic when several chats are saved concurrently', async () => {
  const base = await temporaryDirectory();
  try {
    const conversations = new ConversationStore(base);
    await Promise.all(Array.from({ length: 15 }, (_, index) => conversations.save({
      id: randomUUID(), mode: 'fast', messages: [{ role: 'user', content: `Chat ${index}` }],
    })));
    assert.equal((await conversations.list()).length, 15);
  } finally { await fs.rm(base, { recursive: true, force: true }); }
});

test('NoRisk launcher path is selected explicitly and persisted without arbitrary app paths', async () => {
  const base = await temporaryDirectory('tasse-pc-actions-');
  const executable = path.join(base, 'NoRiskClient.exe');
  const wrongExtension = path.join(base, 'launcher.txt');
  await fs.writeFile(executable, 'test executable');
  await fs.writeFile(wrongExtension, 'not an executable');
  try {
    const service = new PcActionService({}, {}, base);
    assert.equal(await service.configuredAppPath('norisk'), null);
    await assert.rejects(service.setConfiguredAppPath('powershell', executable), /NoRisk Client|konfiguriert/i);
    await assert.rejects(service.setConfiguredAppPath('norisk', wrongExtension), /\.exe/i);
    await assert.rejects(service.setConfiguredAppPath('norisk', path.join(base, 'missing.exe')), /reguläre Programmdatei/i);
    await service.setConfiguredAppPath('norisk', executable);
    await service.setWorkingDirectory(base);
    const reloaded = new PcActionService({}, {}, base);
    assert.equal(await reloaded.configuredAppPath('norisk'), await fs.realpath(executable));
    assert.equal(await reloaded.configuredWorkingDirectory(), await fs.realpath(base));
  } finally {
    await fs.rm(base, { recursive: true, force: true });
  }
});

test('PC command runner permits ordinary user commands but blocks destructive system operations', async () => {
  assert.equal(validatePcCommand('npm install'), 'npm install');
  assert.equal(requiresExplicitPcCommandApproval('npm install'), false);
  assert.equal(requiresExplicitPcCommandApproval('Start-Process discord.exe'), false);
  assert.equal(requiresExplicitPcCommandApproval('Remove-Item .\\temp.txt'), true);
  assert.equal(requiresExplicitPcCommandApproval('Stop-Process -Name notepad'), true);
  assert.equal(requiresExplicitPcCommandApproval('winget uninstall 7zip'), true);
  assert.equal(requiresExplicitPcCommandApproval('Invoke-WebRequest https://example.com'), true);
  assert.equal(validatePcCommand('Start-Process notepad'), 'Start-Process notepad');
  assert.throws(() => validatePcCommand('Remove-Item C:\\ -Recurse -Force'), /Sicherheitsgründen blockiert/i);
  assert.throws(() => validatePcCommand('git reset --hard'), /Sicherheitsgründen blockiert/i);
  assert.throws(() => validatePcCommand('Start-Process cmd -Verb RunAs'), /Sicherheitsgründen blockiert/i);
  assert.throws(() => validatePcCommand('Start-Process powershell.exe -Verb RunAs'), /Sicherheitsgründen blockiert/i);
  assert.throws(() => validatePcCommand('runas.exe notepad.exe'), /Sicherheitsgründen blockiert/i);
  assert.throws(() => validatePcCommand('sudo powershell'), /Sicherheitsgründen blockiert/i);
  await assert.rejects(Promise.resolve().then(() => validatePcCommand('Write-Output ok\nRemove-Item C:\\')), /einzelne Zeile/i);

  const command = process.platform === 'win32'
    ? 'Write-Output pc-agent-test-ok'
    : '"' + process.execPath + '" -e "process.stdout.write(\'pc-agent-test-ok\')"';
  const result = await executePcCommand(command, os.tmpdir(), 15000);
  assert.equal(result.exitCode, 0);
  assert.match(result.stdout, /pc-agent-test-ok/);
  assert.equal(result.timedOut, false);
});

test('PC agent permission preference defaults to ask and persists the one-time standard approval', async () => {
  const base = await temporaryDirectory('tasse-pc-permissions-');
  try {
    const service = new PcActionService({}, {}, base);
    assert.equal(await service.getApprovalMode(), 'ask');
    assert.equal(await service.setApprovalMode('standard'), 'standard');
    const reloaded = new PcActionService({}, {}, base);
    assert.equal(await reloaded.getApprovalMode(), 'standard');
    await reloaded.setApprovalMode('ask');
    assert.equal(await service.getApprovalMode(), 'ask');
    await assert.rejects(reloaded.setApprovalMode('unrestricted'), /ungültig/i);
  } finally {
    await fs.rm(base, { recursive: true, force: true });
  }
});

test('research URL guard blocks private, loopback and non-HTTPS targets', async () => {
  assert.equal(isPublicIp('8.8.8.8'), true);
  assert.equal(isPublicIp('192.168.1.1'), false);
  assert.equal(isPublicIp('127.0.0.1'), false);
  assert.equal(isPublicIp('169.254.169.254'), false);
  assert.equal(isPublicIp('::1'), false);
  await assert.rejects(assertPublicResearchUrl('https://127.0.0.1/admin'), /gesperrt/i);
  await assert.rejects(assertPublicResearchUrl('https://localhost/'), /gesperrt/i);
  await assert.rejects(assertPublicResearchUrl('http://example.com/'), /HTTPS/i);
});

test('preview serves only workspace files and refuses protected credentials', async () => {
  const base = await temporaryDirectory();
  const root = path.join(base, 'project');
  await fs.mkdir(root);
  await fs.writeFile(path.join(root, 'index.html'), '<h1>Original</h1>');
  await fs.writeFile(path.join(root, 'styles.css'), 'body{color:red}');
  await fs.writeFile(path.join(root, '.env'), 'TOKEN=private');
  const workspaces = new WorkspaceService();
  const workspace = await workspaces.register(root);
  const preview = new PreviewService(workspaces);
  try {
    const started = await preview.start(workspace.id, 'index.html', '<h1>Live</h1>');
    const first = await fetch(started.url);
    assert.equal(first.status, 200);
    assert.match(await first.text(), /Live/);
    await preview.update(workspace.id, 'styles.css', 'body{color:blue}');
    const cssUrl = new URL(started.url);
    cssUrl.pathname = cssUrl.pathname.replace('/index.html', '/styles.css');
    const css = await fetch(cssUrl);
    assert.match(await css.text(), /blue/);
    await assert.rejects(preview.update(workspace.id, '.env', 'TOKEN=exposed'));
    assert.equal(isProtectedPreviewPath('.env'), true);
  } finally {
    await preview.stopAll();
    await fs.rm(base, { recursive: true, force: true });
  }
});

test('multi-agent selects a different installed local reviewer model and excludes vision-only models', () => {
  assert.equal(selectReviewerModel('qwen2.5-coder:3b', ['qwen2.5-coder:3b', 'deepseek-r1:7b', 'llava:7b']), 'deepseek-r1:7b');
  assert.equal(selectReviewerModel('qwen3:4b', ['qwen3:4b', 'llava:7b']), 'qwen3:4b');
  assert.equal(selectReviewerModel('qwen3:4b', ['qwen3:4b', 'qwen2.5vl:3b']), 'qwen3:4b');
  assert.equal(selectReviewerModel('qwen2.5-coder:3b', ['qwen2.5-coder:3b', 'qwen2.5vl:3b']), 'qwen2.5-coder:3b');
  assert.equal(selectReviewerModel('qwen2.5vl:3b', ['qwen2.5vl:3b', 'deepseek-r1:7b']), 'deepseek-r1:7b');
});

test('multi-agent approval is emitted only after the reviewer finishes the child approval workflow', async () => {
  const proposals = { items: [], list() { return this.items; } };
  const fakeAgent = {
    start(_request, emit) {
      const id = randomUUID();
      proposals.items.push({ id: randomUUID(), relativePath: 'src/app.js', isNewFile: false, diff: [{ kind: 'insert', line: 'const ready = true;' }] });
      queueMicrotask(() => emit({ type: 'needs_approval', runId: id, summary: 'Dateiänderungsvorschläge warten auf Freigabe.' }));
      return id;
    },
    cancel() {},
  };
  let reviewerModelUsed = '';
  let unloadedModel = '';
  const fakeOllama = {
    async health() { return { ok: true, models: [{ name: 'qwen3:4b' }, { name: 'deepseek-r1:7b' }] }; },
    async unloadModel(model) { unloadedModel = model; },
    async completeJson(model, messages) {
      if (messages[0].role === 'system' && messages[0].content.includes('Planner')) return JSON.stringify({ steps: ['Datei untersuchen', 'Änderung vorschlagen', 'Änderung überprüfen'] });
      reviewerModelUsed = model;
      return JSON.stringify({ ready: true, summary: 'Vorschlag sieht plausibel aus.', risks: [], followUps: ['npm test ausführen'] });
    },
  };
  const service = new MultiAgentService(fakeAgent, fakeOllama, proposals);
  const events = [];
  const result = service.start({ workspaceId: randomUUID(), task: 'Baue Funktion', model: 'qwen3:4b', contextLength: 4096 }, event => events.push(event));
  await new Promise((resolve, reject) => {
    const started = Date.now();
    const poll = () => {
      if (events.some(event => event.type === 'needs_approval')) return resolve();
      if (events.some(event => event.type === 'error')) return reject(new Error(events.find(event => event.type === 'error').message));
      if (Date.now() - started > 2000) return reject(new Error('Multi-Agent-Test lief in ein Zeitlimit.'));
      setTimeout(poll, 5);
    };
    poll();
  });
  const reviewerDone = events.findIndex(event => event.type === 'multiagent_progress' && event.role === 'Reviewer' && event.status === 'completed');
  const approvalRequired = events.findIndex(event => event.type === 'needs_approval');
  assert.ok(reviewerDone >= 0);
  assert.ok(approvalRequired > reviewerDone);
  assert.equal(events[approvalRequired].runId, result.id);
  assert.equal(events.some(event => event.type === 'complete'), false);
  assert.match(events[approvalRequired].summary, /warten auf deine ausdrückliche Freigabe/);
  assert.equal(reviewerModelUsed, 'deepseek-r1:7b');
  assert.equal(unloadedModel, 'qwen3:4b', 'the implementer model is unloaded before the second local model is reviewed');
  assert.ok(events.some(event => event.type === 'multiagent_progress' && event.role === 'Reviewer' && event.model === 'deepseek-r1:7b'));
});


test('multi-agent never reports completion when the coding agent still has open requirements', async () => {
  const fakeAgent = {
    start(_request, emit) {
      const id = randomUUID();
      queueMicrotask(() => emit({
        type: 'needs_attention',
        runId: id,
        summary: 'Die unabhängige Abschlussprüfung hat offene Anforderungen gefunden.',
        missingRequirements: ['Backend-Integration ist noch nicht belegt.'],
      }));
      return id;
    },
    cancel() {},
  };
  const fakeOllama = {
    async completeJson(_model, messages) {
      assert.match(messages[0].content, /Planner/);
      return JSON.stringify({ steps: ['Projektstruktur untersuchen', 'Funktion implementieren', 'Integration überprüfen'] });
    },
  };
  const service = new MultiAgentService(fakeAgent, fakeOllama, { list: () => [] });
  const events = [];
  const result = service.start({ workspaceId: randomUUID(), task: 'Baue Funktion mit Backend', model: 'qwen3:4b', contextLength: 4096, maxSteps: 48 }, event => events.push(event));
  await new Promise((resolve, reject) => {
    const started = Date.now();
    const poll = () => {
      if (events.some(event => event.type === 'needs_attention')) return resolve();
      if (events.some(event => event.type === 'complete')) return reject(new Error('Multi-Agent meldete fälschlich Abschluss.'));
      if (events.some(event => event.type === 'error')) return reject(new Error(events.find(event => event.type === 'error').message));
      if (Date.now() - started > 2000) return reject(new Error('Multi-Agent-Test lief in ein Zeitlimit.'));
      setTimeout(poll, 5);
    };
    poll();
  });
  const open = events.find(event => event.type === 'needs_attention');
  assert.equal(open.runId, result.id);
  assert.match(open.summary, /offene Anforderungen/);
  assert.equal(events.some(event => event.type === 'complete'), false);
});


test('multi-agent reviewer blocks completion when important requirements are still missing', async () => {
  const proposals = { items: [], list() { return this.items; } };
  const fakeAgent = {
    start(_request, emit) {
      const id = randomUUID();
      proposals.items.push({ id: randomUUID(), relativePath: 'src/app.js', isNewFile: false, diff: [{ kind: 'insert', line: 'const ready = true;' }] });
      queueMicrotask(() => emit({ type: 'complete', runId: id, summary: 'Änderungsvorschlag vorbereitet.' }));
      return id;
    },
    cancel() {},
  };
  const fakeOllama = {
    async completeJson(_model, messages) {
      if (messages[0].content.includes('Planner')) {
        return JSON.stringify({ steps: ['Projekt untersuchen', 'Funktion umsetzen', 'Integration testen'] });
      }
      return JSON.stringify({
        ready: false,
        summary: 'Die Backend-Verbindung ist im Diff nicht erkennbar.',
        risks: ['Die Oberfläche ruft die neue Funktion noch nicht auf.'],
        followUps: ['UI-Ereignis mit dem Backend verbinden.', 'Einen Integrationstest ergänzen.'],
      });
    },
  };
  const service = new MultiAgentService(fakeAgent, fakeOllama, proposals);
  const events = [];
  const result = service.start({ workspaceId: randomUUID(), task: 'Baue eine durchgehende App-Funktion', model: 'qwen3:4b', contextLength: 4096 }, event => events.push(event));
  await new Promise((resolve, reject) => {
    const started = Date.now();
    const poll = () => {
      if (events.some(event => event.type === 'needs_attention')) return resolve();
      if (events.some(event => event.type === 'complete')) return reject(new Error('Reviewer hat trotz offener Integrationslücke abgeschlossen.'));
      if (events.some(event => event.type === 'error')) return reject(new Error(events.find(event => event.type === 'error').message));
      if (Date.now() - started > 2000) return reject(new Error('Reviewer-Test lief in ein Zeitlimit.'));
      setTimeout(poll, 5);
    };
    poll();
  });
  const open = events.find(event => event.type === 'needs_attention');
  assert.equal(open.runId, result.id);
  assert.match(open.summary, /Backend-Verbindung/);
  assert.ok(open.missingRequirements.length > 0);
  assert.equal(events.some(event => event.type === 'complete'), false);
});

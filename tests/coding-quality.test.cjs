'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  validateCompletionReview,
  AgentService,
  parseAction,
  ACTION_SCHEMA,
  MAX_STEPS,
  MAX_DURATION_MS,
  MAX_BATCH_PROPOSALS,
  selectProjectContextFiles,
  hasReadContentInContext,
  taskNeedsImplementation,
  PLAN_SCHEMA,
  COMPLETION_SCHEMA,
  buildReviewDiff,
  projectContextLimits,
  fitMessages,
  extractChangedSymbols,
} = require('../electron/agent.cjs');

const plan = ['Projekt untersuchen', 'Funktionen implementieren', 'Integration und Tests prüfen'];
const readPaths = ['src/App.jsx', 'package.json'];
const proposedPaths = ['src/App.jsx'];
function review(overrides = {}) {
  return {
    ready: true,
    planChecks: plan.map((_, step) => ({
      step,
      status: 'complete',
      evidence: 'Der Planpunkt ist durch die gelesenen Änderungen nachvollziehbar belegt.',
      files: ['src/App.jsx'],
    })),
    missingRequirements: [],
    nextActions: [],
    verificationPending: ['npm test wurde nur vorgeschlagen und noch nicht ausgeführt.'],
    summary: 'Alle geforderten Änderungen sind anhand der Diffs abgedeckt.',
    ...overrides,
  };
}

test('coding plan contains multiple concrete steps and completion schema checks every step', () => {
  assert.equal(PLAN_SCHEMA.properties.steps.minItems, 3);
  assert.equal(PLAN_SCHEMA.properties.steps.maxItems, 12);
  assert.equal(COMPLETION_SCHEMA.properties.planChecks.minItems, 3);
});

test('independent completion review accepts complete evidence but preserves unrun test warnings', () => {
  const result = validateCompletionReview(review(), plan, readPaths, proposedPaths, true, ['pass']);
  assert.equal(result.ready, true);
  assert.match(result.verificationPending[0], /noch nicht ausgeführt/);
});

test('completion is blocked when any plan point is partial or requirements remain', () => {
  const partialChecks = review().planChecks.map(item => ({ ...item }));
  partialChecks[1].status = 'partial';
  assert.equal(validateCompletionReview(review({ planChecks: partialChecks }), plan, readPaths, proposedPaths, true, ['pass']).ready, false);
  assert.equal(validateCompletionReview(review({ missingRequirements: ['Formular-Validierung fehlt.'] }), plan, readPaths, proposedPaths, true, ['pass']).ready, false);
  assert.equal(validateCompletionReview(review({ nextActions: ['Fehlerbehandlung ergänzen.'] }), plan, readPaths, proposedPaths, true, ['pass']).ready, false);
});

test('implementation tasks cannot finish without a real proposal and passed independent reviews', () => {
  assert.equal(validateCompletionReview(review(), plan, readPaths, [], true, []).ready, false);
  assert.equal(validateCompletionReview(review(), plan, readPaths, proposedPaths, true, ['uncertain']).ready, false);
  assert.equal(validateCompletionReview(review(), plan, readPaths, proposedPaths, true, ['pass']).ready, true);
});

test('completion evidence must point to files that the agent actually read or changed', () => {
  const bad = review();
  bad.planChecks[0] = { ...bad.planChecks[0], files: ['src/not-real.jsx'] };
  assert.throws(() => validateCompletionReview(bad, plan, readPaths, proposedPaths, true, ['pass']), /dateibasierten Nachweis/);
});


test('independent code review receives surrounding unchanged context around changed lines', () => {
  const diff = [
    { kind: 'equal', line: 'import { saveData } from "./data.js";' },
    { kind: 'equal', line: 'function submit(form) {' },
    { kind: 'insert', line: '  if (!form.name.trim()) return false;' },
    { kind: 'equal', line: '  return saveData(form);' },
    { kind: 'equal', line: '}' },
    { kind: 'equal', line: 'export default submit;' },
  ];
  const context = buildReviewDiff(diff);
  assert.match(context, /  import \{ saveData \}/);
  assert.match(context, /\+   if \(!form\.name/);
  assert.match(context, /  return saveData\(form\)/);
  assert.match(context, /  export default submit/);
});

test('agent recognizes implementation requests but not general questions', () => {
  assert.equal(taskNeedsImplementation('Füge einen Button hinzu und verbinde ihn mit dem Backend.'), true);
  assert.equal(taskNeedsImplementation('Entwickle eine kleine Website.'), true);
  assert.equal(taskNeedsImplementation('Add a button and connect it to the backend.'), true);
  assert.equal(taskNeedsImplementation('Was ist ein Minecraft-Server?'), false);
});


test('coding agent prioritizes project manifests and framework configuration for its initial context', () => {
  const selected = selectProjectContextFiles([
    'src/App.jsx',
    'package-lock.json',
    'README.md',
    'frontend/package.json',
    'package.json',
    'tsconfig.json',
    'vite.config.ts',
    'pyproject.toml',
    '.env',
    'node_modules/pkg/package.json',
    'Cargo.toml',
    'src/components/Button.jsx',
  ]);
  assert.deepEqual(selected, [
    'package.json',
    'frontend/package.json',
    'Cargo.toml',
    'pyproject.toml',
    'tsconfig.json',
    'vite.config.ts',
  ]);
});

test('project context selection recognizes .NET project files and tool configuration', () => {
  assert.deepEqual(selectProjectContextFiles([
    'src/Program.cs',
    'Demo.csproj',
    'Directory.Build.props',
    'eslint.config.js',
    'README.md',
  ]), ['Demo.csproj', 'Directory.Build.props', 'eslint.config.js', 'README.md']);
});

test('project context selection is bounded, deterministic and ignores ordinary source and lock files', () => {
  assert.deepEqual(selectProjectContextFiles([
    'README.md',
    'src/index.js',
    'yarn.lock',
    'package-lock.json',
    'vite.config.ts',
    'next.config.js',
    'tsconfig.json',
    'package.json',
  ], 3), ['package.json', 'tsconfig.json', 'next.config.js']);
  assert.deepEqual(selectProjectContextFiles(null), []);
  assert.deepEqual(selectProjectContextFiles(['src/index.js']), []);
});

test('automatically loaded project configuration is recognized as actual read context', () => {
  const context = [{
    role: 'user',
    content: 'AUTOMATISCH GELESENER PROJEKTKONTEXT\nTOOL-ERGEBNIS read_file package.json\n<file-content>\n{"scripts":{"test":"node --test"}}\n</file-content>',
  }];
  assert.equal(hasReadContentInContext(context, 'package.json'), true);
  assert.equal(hasReadContentInContext(context, 'src/App.jsx'), false);
});


test('coding agent supports bounded multi-file proposal batches', () => {
  const batchSchema = ACTION_SCHEMA.oneOf.find(item => item.properties?.tool?.const === 'propose_batch');
  assert.ok(batchSchema);
  assert.equal(batchSchema.properties.actions.minItems, 2);
  assert.equal(batchSchema.properties.actions.maxItems, MAX_BATCH_PROPOSALS);
  assert.equal(MAX_BATCH_PROPOSALS, 4);
  assert.equal(MAX_STEPS, 1000);
  assert.equal(MAX_DURATION_MS, 7200000);
  const parsed = parseAction(JSON.stringify({
    tool: 'propose_batch',
    actions: [
      { tool: 'propose_write', path: 'src/ui.js', content: 'export const ui = true;' },
      { tool: 'propose_patch', path: 'src/logic.js', edits: [{ find: 'oldValue', replace: 'newValue' }] },
    ],
  }));
  assert.equal(parsed.tool, 'propose_batch');
  assert.deepEqual(parsed.actions.map(item => item.path), ['src/ui.js', 'src/logic.js']);
});

test('coding agent clamps long-run limits, context and token budgets', async () => {
  const workspaces = { get: () => ({}) };
  const agent = new AgentService(workspaces, {}, {});
  agent.execute = async (runId, request, emit) => emit({ type: 'captured', runId, request });
  const captured = new Promise(resolve => {
    agent.start({
      workspaceId: 'workspace-test', task: 'Prüfe das Projekt', maxSteps: 9000,
      maxDurationMs: 99999999, contextLength: 999999, maxTokens: 999999,
    }, resolve);
  });
  const event = await captured;
  assert.equal(event.type, 'captured');
  assert.equal(event.request.maxSteps, 1000);
  assert.equal(event.request.maxDurationMs, 7200000);
  assert.equal(event.request.contextLength, 262144);
  assert.equal(event.request.maxTokens, 65536);
});

test('multi-file batches reject duplicate paths, unsupported actions and oversized groups', () => {
  assert.throws(() => parseAction(JSON.stringify({
    tool: 'propose_batch',
    actions: [
      { tool: 'propose_write', path: 'src/App.jsx', content: 'one' },
      { tool: 'propose_write', path: 'src/app.jsx', content: 'two' },
    ],
  })), /nicht zweimal enthalten/);
  assert.throws(() => parseAction(JSON.stringify({
    tool: 'propose_batch',
    actions: [
      { tool: 'finish', summary: 'zu früh' },
      { tool: 'propose_write', path: 'src/App.jsx', content: 'one' },
    ],
  })), /nicht erlaubten Tool-Aufruf/);
  assert.throws(() => parseAction(JSON.stringify({
    tool: 'propose_batch',
    actions: Array.from({ length: 5 }, (_, index) => ({
      tool: 'propose_write', path: 'src/file' + index + '.js', content: 'value',
    })),
  })), /nicht erlaubten Tool-Aufruf/);
});

test('one multi-file response creates separately reviewed proposals for every related file', async () => {
  const planSteps = ['Projektstruktur untersuchen', 'Zusammenhängende Dateien erstellen', 'Integration und Tests prüfen'];
  const outputs = [
    { kind: 'plan', steps: planSteps },
    { tool: 'propose_batch', actions: [
      { tool: 'propose_write', path: 'src/ui.js', content: 'export const buttonLabel = "Start";' },
      { tool: 'propose_write', path: 'src/logic.js', content: 'export function start() { return true; }' },
    ] },
    { decision: 'pass', summary: 'Die UI-Datei ist stimmig.', issues: [] },
    { decision: 'pass', summary: 'Die Logik-Datei ist stimmig.', issues: [] },
    { tool: 'propose_terminal', command: 'npm test', cwd: '.' },
    { tool: 'finish', summary: 'Zwei verbundene Dateivorschläge wurden vorbereitet.' },
    {
      ready: true,
      planChecks: planSteps.map((_, step) => ({
        step,
        status: 'complete',
        evidence: 'Der Punkt wird durch die vorbereiteten Dateivorschläge belegt.',
        files: [step === 0 ? 'package.json' : step === 1 ? 'src/ui.js' : 'src/logic.js'],
      })),
      missingRequirements: [],
      nextActions: [],
      verificationPending: ['npm test wurde nur vorgeschlagen und nicht ausgeführt.'],
      summary: 'Alle drei Planpunkte sind durch die gelesenen oder vorgeschlagenen Dateien abgedeckt.',
    },
  ];
  const created = [];
  const emitted = [];
  const workspaces = {
    tree: async () => [{ kind: 'file', relativePath: 'package.json', size: 33 }],
    read: async () => ({
      relativePath: 'package.json',
      content: '{"scripts":{"test":"node --test"}}',
      size: 33,
      revision: 'package-revision',
    }),
    assertWritable: async (_id, relativePath) => ({ relativePath, exists: false }),
    resolveDirectory: async () => ({ relativePath: '.' }),
  };
  const proposals = {
    propose: async (_id, relativePath, content) => {
      const proposal = {
        id: 'proposal-' + created.length,
        relativePath,
        isNewFile: true,
        diff: [{ kind: 'insert', line: content }],
      };
      created.push(proposal);
      return proposal;
    },
    createSandbox: async (_workspaceId, proposalIds) => ({ id: 'sandbox-batch', fileCount: proposalIds.length, dependenciesExcluded: false }),
    resolveSandboxDirectory: async () => ({ relativePath: '.', absolutePath: '/tmp/tasse-ai-test-snapshot' }),
    cleanupSandbox: async () => true,
  };
  const ollama = {
    completeJson: async () => {
      const next = outputs.shift();
      if (!next) throw new Error('Unerwarteter zusätzlicher Modellaufruf.');
      return JSON.stringify(next);
    },
  };
  const agent = new AgentService(workspaces, proposals, ollama);
  await agent.execute('batch-test', {
    workspaceId: 'workspace-test',
    task: 'Erstelle eine verbundene Funktion mit Oberfläche und Logik.',
    model: 'test-model',
    contextLength: 4096,
    maxSteps: 12,
  }, event => emitted.push(event), new AbortController().signal);

  assert.deepEqual(created.map(item => item.relativePath), ['src/ui.js', 'src/logic.js']);
  assert.equal(emitted.filter(event => event.type === 'proposal').length, 2);
  assert.equal(emitted.filter(event => event.type === 'self_review' && event.status === 'pass').length, 2);
  assert.ok(emitted.some(event => event.type === 'step' && /2 zusammenhängende Dateiänderungen/.test(event.label)));
  assert.ok(emitted.some(event => event.type === 'needs_approval'));
  assert.ok(!emitted.some(event => event.type === 'complete'));
  const approvalEvent = emitted.find(event => event.type === 'needs_approval');
  assert.match(approvalEvent.summary, /Dateiänderungsvorschläge warten/i);
  assert.match(approvalEvent.summary, /nicht übernommen/i);
  assert.equal(outputs.length, 0);
});


test('explicit auto-check mode runs only allow-listed tests and feeds real results back into the agent', async () => {
  const planSteps = ['Projektkonfiguration prüfen', 'Tests ausführen', 'Testergebnis bewerten'];
  const outputs = [
    { kind: 'plan', steps: planSteps },
    { tool: 'propose_terminal', command: 'npm test', cwd: '.' },
    { tool: 'finish', summary: 'Die vorhandenen Projekttests wurden erfolgreich ausgeführt.' },
    {
      ready: true,
      planChecks: planSteps.map((_, step) => ({
        step,
        status: 'complete',
        evidence: 'Die Projekttests wurden ausgeführt und ihr Exit-Code wurde geprüft.',
        files: ['package.json'],
      })),
      missingRequirements: [],
      nextActions: [],
      verificationPending: [],
      summary: 'Die Tests wurden erfolgreich ausgeführt und ausgewertet.',
    },
  ];
  const calls = [];
  const executions = [];
  const emitted = [];
  const workspaces = {
    get: () => ({ id: 'workspace-test' }),
    tree: async () => [{ kind: 'file', relativePath: 'package.json', size: 38 }],
    read: async () => ({
      relativePath: 'package.json',
      content: '{"scripts":{"test":"node --test"}}',
      size: 38,
      revision: 'package-revision',
    }),
    resolveDirectory: async () => ({ relativePath: '.', absolutePath: '/workspace-test' }),
  };
  const ollama = {
    completeJson: async (_model, messages) => {
      calls.push(messages);
      const next = outputs.shift();
      if (!next) throw new Error('Unerwarteter zusätzlicher Modellaufruf.');
      return JSON.stringify(next);
    },
  };
  const runner = async (command, cwd, timeout) => {
    executions.push({ command, cwd, timeout });
    return { exitCode: 0, stdout: '237 Tests bestanden.', stderr: '', timedOut: false };
  };
  const agent = new AgentService(workspaces, {}, ollama, runner);
  await agent.execute('auto-test-run', {
    workspaceId: 'workspace-test',
    task: 'Prüfe die vorhandenen Tests im Projekt und berichte den Status.',
    model: 'test-model',
    contextLength: 4096,
    maxTokens: 4096,
    maxSteps: 12,
    autoRunChecks: true,
  }, event => emitted.push(event), new AbortController().signal);

  assert.deepEqual(executions, [{ command: 'npm test', cwd: '/workspace-test', timeout: 300000 }]);
  assert.ok(emitted.some(event => event.type === 'terminal_started' && event.automatic));
  assert.ok(emitted.some(event => event.type === 'terminal_result' && event.exitCode === 0 && event.automatic));
  const reviewMessages = calls.at(-1);
  assert.ok(reviewMessages.some(message => String(message.content).includes('"passed":true')));
  assert.ok(emitted.some(event => event.type === 'complete'));
  assert.equal(outputs.length, 0);
});

test('automatic checks run proposed code in a temporary snapshot and then clean it up', async () => {
  const calls = [];
  const outputs = [
    { kind: 'plan', steps: ['Projektstruktur prüfen', 'Änderung vorbereiten', 'Änderung in der Prüfkopie testen'] },
    { tool: 'propose_write', path: 'src/new.js', content: 'export const ready = true;' },
    { decision: 'pass', summary: 'Der Vorschlag enthält keinen erkennbaren blocker/major-Fehler.', issues: [] },
    { tool: 'propose_terminal', command: 'npm test', cwd: '.' },
    { tool: 'finish', summary: 'Die Änderung wurde vorgeschlagen und geprüft.' },
    {
      ready: true,
      planChecks: [0, 1, 2].map(step => ({
        step, status: 'complete',
        evidence: 'Die konkrete Änderung wurde gelesen und geprüft.',
        files: ['src/new.js'],
      })),
      missingRequirements: [], nextActions: [], verificationPending: [],
      summary: 'Alle Planpunkte wurden anhand der Änderung geprüft.',
    },
  ];
  const sandboxCalls = [];
  let cleaned = false;
  const workspaces = {
    get: () => ({ id: 'workspace-test' }),
    tree: async () => [{ kind: 'file', relativePath: 'package.json', size: 38 }],
    read: async () => ({
      relativePath: 'package.json',
      content: '{"scripts":{"test":"node --test"}}',
      size: 38, revision: 'package-revision',
    }),
    resolveDirectory: async () => ({ relativePath: '.', absolutePath: '/original-project' }),
    assertWritable: async (_id, relativePath) => ({
      relativePath, exists: false, absolutePath: '/original-project/' + relativePath,
    }),
    searchSymbols: async () => ({ matches: [], scannedFiles: 1, truncated: false }),
  };
  const proposals = {
    propose: async (_id, relativePath, content) => ({
      id: 'proposal-snapshot-test',
      relativePath, isNewFile: true, newContent: content,
      diff: [{ kind: 'insert', line: content }],
    }),
    createSandbox: async (_workspaceId, ids) => {
      sandboxCalls.push({ type: 'create', ids });
      return { id: 'sandbox-test', fileCount: 2, dependenciesExcluded: true };
    },
    resolveSandboxDirectory: async (id, cwd) => {
      sandboxCalls.push({ type: 'resolve', id, cwd });
      return { relativePath: '.', absolutePath: '/temporary-sandbox/project' };
    },
    cleanupSandbox: async id => { sandboxCalls.push({ type: 'cleanup', id }); cleaned = true; },
    discard: () => {},
  };
  const ollama = {
    completeJson: async (_model, messages, _context, _signal, schema) => {
      calls.push({ messages, schema });
      return JSON.stringify(outputs.shift());
    },
  };
  const executions = [];
  const runner = async (command, cwd) => {
    executions.push({ command, cwd });
    return { exitCode: 0, stdout: 'Alle Tests bestanden.', stderr: '', timedOut: false };
  };
  const agent = new AgentService(workspaces, proposals, ollama, runner);
  const events = [];
  await agent.execute('sandbox-auto-check', {
    workspaceId: 'workspace-test',
    task: 'Erstelle eine kleine Funktion und teste sie.',
    model: 'test-model', contextLength: 4096, maxTokens: 4096,
    maxSteps: 12, autoRunChecks: true,
  }, event => events.push(event), new AbortController().signal);

  assert.deepEqual(sandboxCalls.map(item => item.type), ['create', 'resolve', 'cleanup']);
  assert.deepEqual(sandboxCalls[0].ids, ['proposal-snapshot-test']);
  assert.deepEqual(executions, [{ command: 'npm test', cwd: '/temporary-sandbox/project' }]);
  assert.equal(cleaned, true);
  assert.ok(events.some(event => event.type === 'terminal_result' && event.usesSandbox === true && event.exitCode === 0));
  const completion = calls.at(-1).messages;
  assert.ok(completion.some(message => String(message.content).includes('"sandbox":true')));
  assert.ok(completion.some(message => String(message.content).includes('temporäre Kopie')));
  assert.equal(outputs.length, 0);
});

test('auto-check mode does not execute commands outside the fixed npm test/build allow-list', async () => {
  const emitted = [];
  const executions = [];
  const outputs = [
    { kind: 'plan', steps: ['Projekt prüfen', 'Erlaubte Befehle prüfen', 'Status berichten'] },
    { tool: 'propose_terminal', command: 'node --version', cwd: '.' },
    { tool: 'finish', summary: 'Der erlaubte Vorschlag wurde vorbereitet.' },
    {
      ready: true,
      planChecks: [
        { step: 0, status: 'complete', evidence: 'Projektkonfiguration wurde gelesen.', files: ['package.json'] },
        { step: 1, status: 'complete', evidence: 'Nur freigegebene Befehle wurden geprüft.', files: ['package.json'] },
        { step: 2, status: 'complete', evidence: 'Der Vorschlag blieb bis zur Nutzerfreigabe offen.', files: ['package.json'] },
      ],
      missingRequirements: [], nextActions: [],
      verificationPending: ['node --version ist nur vorgeschlagen und wurde nicht ausgeführt.'],
      summary: 'Der nicht freigegebene automatische Befehl wurde als Vorschlag belassen.',
    },
  ];
  const agent = new AgentService({
    get: () => ({ id: 'workspace-test' }),
    tree: async () => [{ kind: 'file', relativePath: 'package.json', size: 38 }],
    read: async () => ({ relativePath: 'package.json', content: '{"scripts":{"test":"node --test"}}', size: 38, revision: 'package-revision' }),
    resolveDirectory: async () => ({ relativePath: '.', absolutePath: '/workspace-test' }),
  }, {}, {
    completeJson: async () => JSON.stringify(outputs.shift()),
  }, async (...args) => { executions.push(args); return { exitCode: 0 }; });

  await agent.execute('auto-test-allow-list', {
    workspaceId: 'workspace-test',
    task: 'Prüfe die erlaubten Projektbefehle und berichte den Status.',
    model: 'test-model', contextLength: 4096, maxTokens: 4096, maxSteps: 12, autoRunChecks: true,
  }, event => emitted.push(event), new AbortController().signal);

  assert.equal(executions.length, 0);
  assert.ok(emitted.some(event => event.type === 'terminal_proposal' && event.proposal.command === 'node --version'));
  assert.ok(!emitted.some(event => event.type === 'terminal_result'));
});


test('a failed automatic test blocks finish until the same command passes on a later run', async () => {
  const planSteps = ['Projektkonfiguration prüfen', 'Tests ausführen', 'Fehler auswerten und wiederholen'];
  const outputs = [
    { kind: 'plan', steps: planSteps },
    { tool: 'propose_terminal', command: 'npm test', cwd: '.' },
    { tool: 'finish', summary: 'Vorläufiger Abschluss nach fehlgeschlagenem Test.' },
    { tool: 'propose_terminal', command: 'npm test', cwd: '.' },
    { tool: 'finish', summary: 'Der Testlauf wurde nach der Korrektur wiederholt.' },
    {
      ready: true,
      planChecks: planSteps.map((_, step) => ({
        step,
        status: 'complete',
        evidence: 'Die Testausgabe wurde analysiert und der letzte Lauf hatte Exit-Code 0.',
        files: ['package.json'],
      })),
      missingRequirements: [],
      nextActions: [],
      verificationPending: [],
      summary: 'Der letzte automatische Testlauf war erfolgreich.',
    },
  ];
  const executions = [];
  const emitted = [];
  const runner = async (command, cwd, timeout) => {
    executions.push({ command, cwd, timeout });
    return executions.length === 1
      ? { exitCode: 1, stdout: '1 Test fehlgeschlagen.', stderr: 'AssertionError', timedOut: false }
      : { exitCode: 0, stdout: '237 Tests bestanden.', stderr: '', timedOut: false };
  };
  const agent = new AgentService({
    get: () => ({ id: 'workspace-test' }),
    tree: async () => [{ kind: 'file', relativePath: 'package.json', size: 38 }],
    read: async () => ({ relativePath: 'package.json', content: '{"scripts":{"test":"node --test"}}', size: 38, revision: 'package-revision' }),
    resolveDirectory: async () => ({ relativePath: '.', absolutePath: '/workspace-test' }),
  }, {}, {
    completeJson: async () => JSON.stringify(outputs.shift()),
  }, runner);

  await agent.execute('auto-test-retry', {
    workspaceId: 'workspace-test',
    task: 'Prüfe die vorhandenen Tests im Projekt und berichte den Status.',
    model: 'test-model', contextLength: 4096, maxTokens: 4096, maxSteps: 16, autoRunChecks: true,
  }, event => emitted.push(event), new AbortController().signal);

  assert.equal(executions.length, 2);
  assert.ok(emitted.some(event => event.type === 'step' && /fehlgeschlagene Tests/.test(event.label)));
  assert.equal(emitted.filter(event => event.type === 'terminal_result').length, 2);
  assert.ok(emitted.some(event => event.type === 'complete'));
  assert.equal(outputs.length, 0);
});


test('coding context and project-manifest reads scale with high-memory hardware settings', () => {
  const modest = projectContextLimits(4096);
  const upgraded = projectContextLimits(65536);
  const extreme = projectContextLimits(131072);
  const maximum = projectContextLimits(262144);
  assert.equal(modest.fileLimit, 6);
  assert.ok(upgraded.fileLimit >= 16);
  assert.ok(upgraded.budget > modest.budget * 10);
  assert.equal(extreme.fileLimit, 24);
  assert.equal(extreme.budget, 240000);
  assert.ok(extreme.excerptLimit > upgraded.excerptLimit);
  assert.equal(maximum.fileLimit, 24);
  assert.equal(maximum.budget, 240000);
  assert.equal(maximum.excerptLimit, 16000);
});

test('agent message fitting uses the larger selected context instead of truncating at 150k characters', () => {
  const manifest = 'x'.repeat(180000);
  const fitted = fitMessages([
    { role: 'system', content: 'SYSTEM' },
    { role: 'user', content: 'Aufgabe\n\nPROJEKTDATEIEN\n' + manifest },
    { role: 'assistant', content: 'Plan' },
    { role: 'user', content: 'Nächster Schritt' },
  ], 65536);
  assert.ok(fitted[1].content.length > 150000);
  assert.equal(fitted.at(-1).content, 'Nächster Schritt');
});


test('package-manager-aware project scripts can be exposed only as explicit terminal proposals', () => {
  const { extractProjectScriptCommands } = require('../electron/agent.cjs');
  const results = extractProjectScriptCommands(
    ['package.json', 'web/package.json'],
    new Map([
      ['package.json', JSON.stringify({ scripts: { test: 'vitest run', lint: 'eslint .', deploy: 'publish', preinstall: 'dangerous' } })],
      ['web/package.json', JSON.stringify({ scripts: { typecheck: 'tsc --noEmit', build: 'vite build', dev: 'vite' } })],
    ]),
    ['pnpm-lock.yaml', 'package.json', 'web/package.json'],
  );
  assert.deepEqual(results, [
    { command: 'pnpm run test', cwd: '.' },
    { command: 'pnpm run lint', cwd: '.' },
    { command: 'pnpm run typecheck', cwd: 'web' },
    { command: 'pnpm run build', cwd: 'web' },
  ]);
});


test('project script discovery excludes scripts with implicit pre/post lifecycle hooks', () => {
  const { extractProjectScriptCommands } = require('../electron/agent.cjs');
  const results = extractProjectScriptCommands(
    ['package.json'],
    { 'package.json': JSON.stringify({ scripts: {
      test: 'vitest run',
      pretest: 'node hidden-side-effect.js',
      build: 'vite build',
      postbuild: 'node another-side-effect.js',
      lint: 'eslint .',
    } }) },
    ['package.json'],
  );
  assert.deepEqual(results, [{ command: 'npm run lint', cwd: '.' }]);
});

test('critical tasks require a separate adversarial integration review before passing', async () => {
  const calls = [];
  const agent = new AgentService({}, {}, {
    completeJson: async (_model, messages) => {
      calls.push(messages);
      return JSON.stringify(calls.length === 1
        ? { decision: 'pass', summary: 'Der Code sieht konsistent aus.', issues: [] }
        : { decision: 'revise', summary: 'Ein Fehlerpfad ist nicht verbunden.', issues: [{
            severity: 'major', description: 'Fehler beim Abbruch werden nicht behandelt.',
            recommendation: 'Abbruchsignal bis zum Backend weiterreichen.',
          }] });
    },
  });
  const result = await agent.reviewProposal({
    task: 'Migration und Authentifizierung vollständig absichern.',
    contextLength: 16384, maxTokens: 4096, enableSubagents: true,
  }, {
    relativePath: 'src/auth/session.ts', isNewFile: false,
    diff: [{ kind: 'equal', line: 'export async function refresh() {' }, { kind: 'insert', line: '  return true;' }, { kind: 'equal', line: '}' }],
  }, new AbortController().signal, null, { level: 'critical', budgets: { review: 3000 } });
  assert.equal(calls.length, 2);
  assert.match(calls[1][0].content, /Integrations-Red-Team-Reviewer/);
  assert.doesNotMatch(calls[1].map(item => item.content).join(' '), /Der Code sieht konsistent aus/);
  assert.equal(result.status, 'revise');
  assert.match(result.summary, /zwei getrennten Review-Perspektiven|Mindestens eine Review-Perspektive/);
});

test('balanced tasks keep review overhead low and use one reviewer context', async () => {
  let calls = 0;
  const agent = new AgentService({}, {}, {
    completeJson: async () => {
      calls += 1;
      return JSON.stringify({ decision: 'pass', summary: 'Keine konkreten größeren Probleme.', issues: [] });
    },
  });
  const result = await agent.reviewProposal({
    task: 'Eine kleine CSS-Anpassung.',
    contextLength: 8192, maxTokens: 2048, enableSubagents: true,
  }, {
    relativePath: 'src/style.css', isNewFile: false,
    diff: [{ kind: 'insert', line: '.card { display: grid; }' }],
  }, new AbortController().signal, null, { level: 'balanced', budgets: { review: 2100 } });
  assert.equal(calls, 1);
  assert.equal(result.status, 'pass');
});

test('agent accepts only a plain identifier for symbol navigation', () => {
  assert.deepEqual(parseAction(JSON.stringify({ tool: 'search_symbols', symbol: 'refreshSessionToken' })), {
    tool: 'search_symbols', symbol: 'refreshSessionToken',
  });
  assert.throws(() => parseAction(JSON.stringify({ tool: 'search_symbols', symbol: 'refresh(); rm' })));
  assert.throws(() => parseAction(JSON.stringify({ tool: 'search_symbols', symbol: 'x'.repeat(121) })));
});

test('Monaco LSP bridge is explicitly connectable from the Coding Studio', () => {
  const fs = require('node:fs');
  const source = fs.readFileSync(require('node:path').join(__dirname, '..', 'src', 'views', 'CodingView.jsx'), 'utf8');
  assert.match(source, /MonacoLspClient/);
  assert.match(source, /startLanguageServer/);
  assert.match(source, /stopLanguageServer/);
  assert.match(source, /onMount={handleEditorMount}/);
});


test('completion review accepts a fully verified twelve-point implementation plan', () => {
  const twelveSteps = Array.from({ length: 12 }, (_, index) => 'Prüfbarer Umsetzungsschritt ' + (index + 1));
  const twelveReview = {
    ready: true,
    planChecks: twelveSteps.map((_, step) => ({
      step, status: 'complete',
      evidence: 'Konkreter Datei-/Diff-Nachweis für Schritt ' + (step + 1) + ' liegt vor.',
      files: ['src/App.jsx'],
    })),
    missingRequirements: [], nextActions: [], verificationPending: [],
    summary: 'Alle zwölf Planpunkte sind durch Dateien und Diffs belegt.',
  };
  assert.equal(PLAN_SCHEMA.properties.steps.maxItems, 12);
  assert.equal(COMPLETION_SCHEMA.properties.planChecks.maxItems, 12);
  assert.equal(validateCompletionReview(twelveReview, twelveSteps, readPaths, proposedPaths, true, ['pass']).ready, true);
});


test('automatic impact scan identifies only changed exported declarations', () => {
  const symbols = extractChangedSymbols([
    { kind: 'equal', line: 'export const unchanged = 1;' },
    { kind: 'insert', line: 'export async function saveProfile(user) {' },
    { kind: 'delete', line: 'export class OldService {}' },
    { kind: 'insert', line: 'const localOnly = true;' },
    { kind: 'insert', line: 'export { buildIndex, removeIndex };' },
  ]);
  assert.deepEqual(symbols, ['saveProfile', 'OldService', 'buildIndex', 'removeIndex']);
});

test('impact scan follows changed members of multi-line and aliased TypeScript exports', () => {
  const symbols = extractChangedSymbols([
    { kind: 'equal', line: 'export type {' },
    { kind: 'insert', line: '  UserPayload,' },
    { kind: 'insert', line: '  InternalError as PublicApiError,' },
    { kind: 'equal', line: '  UnchangedType,' },
    { kind: 'equal', line: '};' },
  ]);
  assert.deepEqual(symbols, ['UserPayload', 'InternalError', 'PublicApiError']);
});

test('impact scan follows CommonJS named exports and respects its symbol limit', () => {
  const symbols = extractChangedSymbols([
    { kind: 'insert', line: 'exports.createSession = createSession;' },
    { kind: 'insert', line: 'module.exports.refreshSession = refreshSession;' },
    { kind: 'insert', line: 'export { buildOne, buildTwo, buildThree };' },
  ], 3);
  assert.deepEqual(symbols, ['createSession', 'refreshSession', 'buildOne']);
});

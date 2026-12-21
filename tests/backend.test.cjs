const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { normalizeRelative, lineDiff, WorkspaceService, ProposalService, SAFE_COMMANDS } = require('../electron/services.cjs');

async function fixture() {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-ai-test-'));
  const root = path.join(base, 'project');
  await fs.mkdir(root);
  const workspaceService = new WorkspaceService();
  const workspace = await workspaceService.register(root);
  const proposals = new ProposalService(workspaceService, path.join(base, 'appdata'));
  return { base, root, workspaceService, workspace, proposals };
}

test('workspace path normalizer blocks traversal and absolute paths', () => {
  assert.throws(() => normalizeRelative('../secret.txt'));
  assert.throws(() => normalizeRelative('a/../../secret.txt'));
  assert.throws(() => normalizeRelative('C:\\Users\\me\\secret.txt'));
  assert.throws(() => normalizeRelative('/etc/passwd'));
  assert.equal(normalizeRelative('src\\main.js'), path.join('src', 'main.js'));
});

test('secret files and directories are never present in tree or read', async () => {
  const f = await fixture();
  try {
    await fs.mkdir(path.join(f.root, 'src'));
    await fs.mkdir(path.join(f.root, 'node_modules', 'pkg'), { recursive: true });
    await fs.writeFile(path.join(f.root, '.env'), 'TOKEN=private');
    await fs.writeFile(path.join(f.root, 'src', 'index.js'), 'export const ok = true;');
    await fs.writeFile(path.join(f.root, 'node_modules', 'pkg', 'index.js'), 'ignored');
    const tree = await f.workspaceService.tree(f.workspace.id);
    const flat = JSON.stringify(tree);
    assert.match(flat, /src/); assert.doesNotMatch(flat, /\.env|node_modules/);
    await assert.rejects(f.workspaceService.read(f.workspace.id, '.env'));
  } finally { await fs.rm(f.base, {recursive:true,force:true}); }
});

test('sandbox applies proposed changes to an isolated copy and excludes secrets and dependencies', async () => {
  const f = await fixture();
  try {
    await fs.mkdir(path.join(f.root, 'src'), { recursive: true });
    await fs.mkdir(path.join(f.root, 'node_modules', 'pkg'), { recursive: true });
    await fs.writeFile(path.join(f.root, 'src', 'index.js'), 'export const value = 1;\\n');
    await fs.writeFile(path.join(f.root, '.env'), 'TOKEN=private');
    await fs.writeFile(path.join(f.root, 'node_modules', 'pkg', 'index.js'), 'dependency');
    const read = await f.workspaceService.read(f.workspace.id, 'src/index.js');
    const proposal = await f.proposals.propose(f.workspace.id, 'src/index.js', 'export const value = 2;\\n', read.revision);

    const sandbox = await f.proposals.createSandbox(f.workspace.id, [proposal.id]);
    const sandboxDir = await f.proposals.resolveSandboxDirectory(sandbox.id, '.');
    assert.equal(await fs.readFile(path.join(sandboxDir.absolutePath, 'src', 'index.js'), 'utf8'), 'export const value = 2;\\n');
    assert.equal(await fs.readFile(path.join(f.root, 'src', 'index.js'), 'utf8'), 'export const value = 1;\\n');
    await assert.rejects(fs.readFile(path.join(sandboxDir.absolutePath, '.env')));
    await assert.rejects(fs.readFile(path.join(sandboxDir.absolutePath, 'node_modules', 'pkg', 'index.js')));
    assert.equal(sandbox.dependenciesExcluded, true);

    await f.proposals.cleanupSandbox(sandbox.id);
    await assert.rejects(fs.stat(path.dirname(sandboxDir.absolutePath)));
  } finally { await fs.rm(f.base, { recursive: true, force: true }); }
});

test('expired orphaned sandbox directories are cleaned without touching fresh or unrelated folders', async () => {
  const f = await fixture();
  try {
    const sandboxRoot = f.proposals.sandboxRoot;
    const staleId = '12345678-1234-4234-9234-123456789abc';
    const freshId = '22345678-1234-4234-9234-123456789abc';
    const unrelatedId = 'keep-this-folder';
    const stalePath = path.join(sandboxRoot, staleId);
    const freshPath = path.join(sandboxRoot, freshId);
    const unrelatedPath = path.join(sandboxRoot, unrelatedId);
    await fs.mkdir(path.join(stalePath, 'project'), { recursive: true });
    await fs.mkdir(path.join(freshPath, 'project'), { recursive: true });
    await fs.mkdir(unrelatedPath, { recursive: true });
    const old = new Date(Date.now() - 3 * 60 * 60 * 1000);
    await fs.utimes(stalePath, old, old);

    const result = await f.proposals.cleanupExpiredSandboxes();
    assert.equal(result.removed, 1);
    await assert.rejects(fs.stat(stalePath));
    await fs.stat(freshPath);
    await fs.stat(unrelatedPath);
  } finally { await fs.rm(f.base, { recursive: true, force: true }); }
});

test('sandbox refuses stale proposals and does not modify the source project', async () => {
  const f = await fixture();
  try {
    const file = path.join(f.root, 'app.js');
    await fs.writeFile(file, 'export const x = 1;');
    const read = await f.workspaceService.read(f.workspace.id, 'app.js');
    const proposal = await f.proposals.propose(f.workspace.id, 'app.js', 'export const x = 2;', read.revision);
    await fs.writeFile(file, 'export const x = 3;');
    await assert.rejects(f.proposals.createSandbox(f.workspace.id, [proposal.id]), /seit dem Vorschlag geändert/);
    assert.equal(await fs.readFile(file, 'utf8'), 'export const x = 3;');
  } finally { await fs.rm(f.base, { recursive: true, force: true }); }
});

test('proposal does not change file until approved, and undo restores it', async () => {
  const f = await fixture();
  try {
    const file = path.join(f.root, 'index.js'); await fs.writeFile(file, 'export const value = 1;\n');
    const read = await f.workspaceService.read(f.workspace.id, 'index.js');
    const proposal = await f.proposals.propose(f.workspace.id, 'index.js', 'export const value = 2;\n', read.revision);
    assert.equal(await fs.readFile(file, 'utf8'), 'export const value = 1;\n');
    assert.ok(proposal.diff.some(x=>x.kind==='delete')); assert.ok(proposal.diff.some(x=>x.kind==='insert'));
    const applied = await f.proposals.apply(proposal.id);
    assert.equal(await fs.readFile(file, 'utf8'), 'export const value = 2;\n');
    await f.proposals.undo(applied.undoId);
    assert.equal(await fs.readFile(file, 'utf8'), 'export const value = 1;\n');
  } finally { await fs.rm(f.base, {recursive:true,force:true}); }
});

test('stale proposals are rejected instead of overwriting newer user edits', async () => {
  const f = await fixture();
  try {
    const file = path.join(f.root,'app.txt'); await fs.writeFile(file,'before');
    const read = await f.workspaceService.read(f.workspace.id,'app.txt');
    const proposal = await f.proposals.propose(f.workspace.id,'app.txt','agent edit',read.revision);
    await fs.writeFile(file,'newer user edit');
    await assert.rejects(f.proposals.apply(proposal.id));
    assert.equal(await fs.readFile(file,'utf8'),'newer user edit');
  } finally { await fs.rm(f.base,{recursive:true,force:true}); }
});

test('new file is only written after explicit approval', async () => {
  const f = await fixture();
  try {
    const proposal=await f.proposals.propose(f.workspace.id,'new.html','<h1>Hello</h1>');
    await assert.rejects(fs.readFile(path.join(f.root,'new.html')));
    await f.proposals.apply(proposal.id);
    assert.equal(await fs.readFile(path.join(f.root,'new.html'),'utf8'),'<h1>Hello</h1>');
  } finally { await fs.rm(f.base,{recursive:true,force:true}); }
});

test('diff classifies inserted and deleted lines', () => {
  const diff=lineDiff('a\nb','a\nc');
  assert.deepEqual(diff.map(x=>x.kind),['equal','delete','insert']);
});

test('terminal suggestions are limited to fixed commands', () => {
  assert.ok(Object.hasOwn(SAFE_COMMANDS,'npm test'));
  assert.ok(!Object.hasOwn(SAFE_COMMANDS,'Remove-Item *'));
});

test('safe bundle splitter writes only under the output root and rejects traversal', async () => {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-bundle-test-'));
  try {
    const bundle = path.join(base, 'bundle.txt'); const out = path.join(base, 'out');
    await fs.writeFile(bundle, '=== FILE: src/index.js ===\nconsole.log(1);\n');
    const script = path.join(__dirname, '..', 'scripts', 'split-bundle-safe.mjs');
    const ok = spawnSync(process.execPath, [script, '--bundle', bundle, '--outdir', out], { encoding: 'utf8' });
    assert.equal(ok.status, 0, ok.stderr);
    assert.equal(await fs.readFile(path.join(out, 'src', 'index.js'), 'utf8'), 'console.log(1);\n');
    await fs.writeFile(bundle, '=== FILE: ../../outside.txt ===\nnot allowed\n');
    const bad = spawnSync(process.execPath, [script, '--bundle', bundle, '--outdir', out], { encoding: 'utf8' });
    assert.notEqual(bad.status, 0);
    await assert.rejects(fs.readFile(path.join(base, 'outside.txt')));
  } finally { await fs.rm(base, { recursive: true, force: true }); }
});

test('workspace rejects symlinked project files and root links', async (t) => {
  const f = await fixture();
  const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-outside-'));
  try {
    await fs.writeFile(path.join(outside, 'secret.txt'), 'outside');
    try { await fs.symlink(outside, path.join(f.root, 'linked'), process.platform === 'win32' ? 'junction' : 'dir'); }
    catch (e) { t.skip(`Symlink/Junction unavailable: ${e.message}`); return; }
    await assert.rejects(f.workspaceService.read(f.workspace.id, 'linked/secret.txt'));
  } finally { await fs.rm(f.base,{recursive:true,force:true}); await fs.rm(outside,{recursive:true,force:true}); }
});

function completionReviewResponse(file) {
  return JSON.stringify({
    ready: true,
    planChecks: [
      { step: 0, status: 'complete', evidence: 'Die Projektdatei wurde tatsächlich gelesen und geprüft.', files: [file] },
      { step: 1, status: 'complete', evidence: 'Der gewünschte Code wurde als vollständiger Änderungsvorschlag erstellt.', files: [file] },
      { step: 2, status: 'complete', evidence: 'Die Änderung wurde durch einen unabhängigen Review kontrolliert.', files: [file] },
    ],
    missingRequirements: [],
    nextActions: [],
    verificationPending: ['npm test wurde vorgeschlagen, aber noch nicht ausgeführt.'],
    summary: 'Alle Planpunkte sind durch die gelesene Datei und den Änderungsvorschlag belegt.',
  });
}

test('agent creates proposal only after reading an existing file and never applies it automatically', async () => {
  const { AgentService } = require('../electron/agent.cjs');
  const f=await fixture();
  try {
    const file=path.join(f.root,'main.js');await fs.writeFile(file,'const number = 1;\n');
    const responses=[
      JSON.stringify({kind:'plan',steps:['Datei lesen','Änderung vorschlagen','Änderung prüfen']}),
      JSON.stringify({tool:'read_file',path:'main.js'}),
      JSON.stringify({tool:'propose_write',path:'main.js',content:'const number = 2;\n'}),
      JSON.stringify({decision:'pass',summary:'Diff geprüft; keine konkreten blocker/major Befunde.',issues:[]}),
      JSON.stringify({tool:'finish',summary:'Vorschlag erstellt; Testvorschlag folgt.'}),
      JSON.stringify({tool:'propose_terminal',command:'npm test',cwd:'.'}),
      JSON.stringify({tool:'finish',summary:'Code-Review bestanden. npm test wurde als freizugebender Vorschlag erstellt, aber noch nicht ausgeführt.'}),
      completionReviewResponse('main.js'),
    ];
    const fakeOllama={completeJson:async()=>responses.shift()};
    const agent=new AgentService(f.workspaceService,f.proposals,fakeOllama);
    const events=[];
    agent.start({workspaceId:f.workspace.id,task:'Ändere number auf 2',model:'qwen3:4b'},e=>events.push(e));
    await new Promise((resolve,reject)=>{const start=Date.now();const tick=()=>{if(events.some(e=>e.type==='complete'||e.type==='needs_approval'))resolve();else if(events.some(e=>e.type==='error'))reject(new Error(events.find(e=>e.type==='error').message));else if(Date.now()-start>3000)reject(new Error('Agent test timeout'));else setTimeout(tick,10);};tick();});
    assert.equal((await fs.readFile(file,'utf8')),'const number = 1;\n');
    assert.equal(f.proposals.list().length,1);
    assert.ok(events.some(e=>e.type==='file_read'));
    assert.ok(events.some(e=>e.type==='proposal'));
    assert.ok(events.some(e=>e.type==='needs_approval'));
    assert.ok(!events.some(e=>e.type==='complete'));
  } finally { await fs.rm(f.base,{recursive:true,force:true}); }
});

test('workspace search finds code locations without exposing ignored or secret files', async () => {
  const f = await fixture();
  try {
    await fs.mkdir(path.join(f.root, 'src'), { recursive: true });
    await fs.mkdir(path.join(f.root, 'node_modules', 'pkg'), { recursive: true });
    await fs.writeFile(path.join(f.root, 'src', 'main.js'), 'export function greet() {\n  return "hello";\n}\n');
    await fs.writeFile(path.join(f.root, '.env'), 'greet=private');
    await fs.writeFile(path.join(f.root, 'node_modules', 'pkg', 'index.js'), 'greet()');
    const result = await f.workspaceService.search(f.workspace.id, 'greet');
    assert.equal(result.matches.length, 1);
    assert.equal(result.matches[0].relativePath, 'src/main.js');
    assert.ok(result.matches.every(match => !match.relativePath.includes('node_modules') && !match.relativePath.includes('.env')));
  } finally { await fs.rm(f.base, { recursive: true, force: true }); }
});

test('exact patch proposals edit a large file without sending the entire file to the model', async () => {
  const f = await fixture();
  try {
    const file = path.join(f.root, 'large.js');
    const original = Array.from({ length: 1800 }, (_, index) => `// line ${index + 1}`).join('\n') + '\nconst target = "old";\n';
    await fs.writeFile(file, original);
    const read = await f.workspaceService.read(f.workspace.id, 'large.js');
    const proposal = await f.proposals.proposePatch(f.workspace.id, 'large.js', [{ find: 'const target = "old";', replace: 'const target = "new";' }], read.revision);
    assert.equal(await fs.readFile(file, 'utf8'), original, 'proposal must not write before approval');
    assert.ok(proposal.diff.some(line => line.kind === 'delete' && line.line.includes('old')));
    assert.ok(proposal.diff.some(line => line.kind === 'insert' && line.line.includes('new')));
    await f.proposals.apply(proposal.id);
    assert.match(await fs.readFile(file, 'utf8'), /const target = "new";/);
  } finally { await fs.rm(f.base, { recursive: true, force: true }); }
});

test('patch proposal rejects ambiguous anchors and stale revisions', async () => {
  const f = await fixture();
  try {
    const file = path.join(f.root, 'patch.js');
    await fs.writeFile(file, 'const same = 1;\nconst same = 1;\n');
    const read = await f.workspaceService.read(f.workspace.id, 'patch.js');
    await assert.rejects(f.proposals.proposePatch(f.workspace.id, 'patch.js', [{ find: 'const same = 1;', replace: 'const same = 2;' }], read.revision), /kommt mehrfach vor/);
    await fs.writeFile(file, 'const same = 9;\n');
    await assert.rejects(f.proposals.proposePatch(f.workspace.id, 'patch.js', [{ find: 'const same = 1;', replace: 'const same = 2;' }], read.revision), /verändert/);
  } finally { await fs.rm(f.base, { recursive: true, force: true }); }
});


test('agent can search the project and create an exact patch proposal for a large file', async () => {
  const { AgentService } = require('../electron/agent.cjs');
  const f = await fixture();
  try {
    const file = path.join(f.root, 'large-module.js');
    const original = Array.from({ length: 900 }, (_, index) => `// module line ${index + 1}`).join('\n') + '\nexport const mode = "old";\n';
    await fs.writeFile(file, original);
    const responses = [
      JSON.stringify({ kind: 'plan', steps: ['Fundstelle suchen', 'Dateibereich lesen', 'Patch vorschlagen'] }),
      JSON.stringify({ tool: 'search_files', query: 'export const mode' }),
      JSON.stringify({ tool: 'read_file', path: 'large-module.js', startLine: 880, endLine: 905 }),
      JSON.stringify({ tool: 'propose_patch', path: 'large-module.js', edits: [{ find: 'export const mode = "old";', replace: 'export const mode = "new";' }] }),
      JSON.stringify({ decision: 'pass', summary: 'Patch geprüft; keine konkreten blocker/major Befunde.', issues: [] }),
      JSON.stringify({ tool: 'finish', summary: 'Patch-Vorschlag erstellt; Testvorschlag folgt.' }),
      JSON.stringify({ tool: 'propose_terminal', command: 'npm test', cwd: '.' }),
      JSON.stringify({ tool: 'finish', summary: 'Patch-Review bestanden. npm test wartet auf Nutzerfreigabe.' }),
      completionReviewResponse('large-module.js'),
    ];
    const fakeOllama = { completeJson: async () => responses.shift() };
    const agent = new AgentService(f.workspaceService, f.proposals, fakeOllama);
    const events = [];
    agent.start({ workspaceId: f.workspace.id, task: 'Ändere mode von old zu new.' }, event => events.push(event));
    await new Promise((resolve, reject) => {
      const started = Date.now();
      const poll = () => {
        if (events.some(event => event.type === 'complete' || event.type === 'needs_approval')) resolve();
        else if (events.some(event => event.type === 'error')) reject(new Error(events.find(event => event.type === 'error').message));
        else if (Date.now() - started > 4000) reject(new Error('Agent test timeout'));
        else setTimeout(poll, 10);
      };
      poll();
    });
    assert.equal(await fs.readFile(file, 'utf8'), original, 'the agent must not apply proposals itself');
    assert.equal(f.proposals.list().length, 1);
    assert.ok(events.some(event => event.type === 'search' && event.matches === 1));
    assert.ok(events.some(event => event.type === 'proposal' && event.proposal.relativePath === 'large-module.js'));
    assert.ok(events.some(event => event.type === 'needs_approval'));
    assert.ok(!events.some(event => event.type === 'complete'));
  } finally { await fs.rm(f.base, { recursive: true, force: true }); }
});


test('independent self-review rejects a concrete bug and asks the coding agent to retry', async () => {
  const { AgentService } = require('../electron/agent.cjs');
  const f = await fixture();
  try {
    const file = path.join(f.root, 'review.js');
    await fs.writeFile(file, 'export const value = 1;\n');
    const responses = [
      JSON.stringify({ kind: 'plan', steps: ['Datei lesen', 'Code vorschlagen', 'Review korrigieren'] }),
      JSON.stringify({ tool: 'read_file', path: 'review.js' }),
      JSON.stringify({ tool: 'propose_write', path: 'review.js', content: 'export const value = missingName;\n' }),
      JSON.stringify({ decision: 'revise', summary: 'Der neue Bezeichner ist nicht definiert.', issues: [{ severity: 'major', description: 'missingName ist nicht definiert und führt beim Verwenden zu einem Fehler.', recommendation: 'Verwende einen vorhandenen Wert oder definiere den Bezeichner.' }] }),
      JSON.stringify({ tool: 'read_file', path: 'review.js' }),
      JSON.stringify({ tool: 'propose_write', path: 'review.js', content: 'export const value = 2;\n' }),
      JSON.stringify({ decision: 'pass', summary: 'Die konkrete Änderung wurde erneut geprüft.', issues: [] }),
      JSON.stringify({ tool: 'finish', summary: 'Korrigierter Vorschlag erstellt.' }),
      JSON.stringify({ tool: 'propose_terminal', command: 'npm test', cwd: '.' }),
      JSON.stringify({ tool: 'finish', summary: 'Review bestanden; Tests warten auf Freigabe.' }),
      completionReviewResponse('review.js'),
    ];
    const fakeOllama = { completeJson: async () => responses.shift() };
    const agent = new AgentService(f.workspaceService, f.proposals, fakeOllama);
    const events = [];
    agent.start({ workspaceId: f.workspace.id, task: 'Erzeuge eine gültige Änderung.' }, event => events.push(event));
    await new Promise((resolve, reject) => {
      const start = Date.now();
      const poll = () => {
        if (events.some(event => event.type === 'complete' || event.type === 'needs_approval')) resolve();
        else if (events.some(event => event.type === 'error')) reject(new Error(events.find(event => event.type === 'error').message));
        else if (Date.now() - start > 5000) reject(new Error('Agent self-review test timeout'));
        else setTimeout(poll, 10);
      };
      poll();
    });
    assert.equal(f.proposals.list().length, 1, 'the rejected proposal must be discarded');
    assert.equal(f.proposals.list()[0].newContent, 'export const value = 2;\n');
    assert.equal(events.filter(event => event.type === 'self_review' && event.status === 'revise').length, 1);
    assert.ok(events.some(event => event.type === 'self_review' && event.status === 'pass'));
    assert.ok(events.some(event => event.type === 'needs_approval'));
    assert.ok(!events.some(event => event.type === 'complete'));
    assert.equal(await fs.readFile(file, 'utf8'), 'export const value = 1;\n');
  } finally { await fs.rm(f.base, { recursive: true, force: true }); }
});


test('Ollama chat service rejects cloud-routed model tags before any network request', async () => {
  const { OllamaService } = require('../electron/services.cjs');
  const ollama = new OllamaService();
  await assert.rejects(
    ollama.chat([], { model: 'qwen3-coder:480b-cloud', contextLength: 4096 }, () => {}),
    /ausschließlich lokal installierte Modelle/,
  );
  assert.equal(typeof ollama.pull, 'undefined', 'the app no longer exposes Ollama Registry pull');
});


test('agent context keeps the task once, trims the manifest and never duplicates the plan', () => {
  const { fitMessages } = require('../electron/agent.cjs');
  const messages = [
    { role: 'system', content: 'SYSTEM RULES' },
    { role: 'user', content: 'AUFGABE DES NUTZERS: Fix the bug.\n\nPROJEKTDATEIEN\n' + 'src/a.js\n'.repeat(5000) },
    { role: 'assistant', content: '{"kind":"plan","steps":["inspect","fix"]}' },
    { role: 'user', content: 'Nächsten Schritt ausführen.' },
    { role: 'assistant', content: '{"tool":"finish","summary":"done"}' },
  ];
  const fitted = fitMessages(messages, 4096);
  assert.equal(fitted[0].content, 'SYSTEM RULES');
  assert.equal(fitted.filter(item => item.content.includes('AUFGABE DES NUTZERS')).length, 1);
  assert.ok(fitted.reduce((sum, item) => sum + item.content.length, 0) <= 18000);
  assert.equal(fitted.filter(item => item.content === messages[2].content).length, 1);
});

test('agent context never silently truncates the latest file-read result', () => {
  const { fitMessages } = require('../electron/agent.cjs');
  const messages = [
    { role: 'system', content: 'S'.repeat(5000) },
    { role: 'user', content: 'TASK' },
    { role: 'assistant', content: 'read_file action' },
    { role: 'user', content: '<file-content>\n' + 'x'.repeat(17000) + '\n</file-content>' },
    { role: 'user', content: 'Next action' },
  ];
  assert.throws(() => fitMessages(messages, 4096), /passen nicht gemeinsam/);
});


test('Ollama coding agent sends a structured JSON schema to the local chat endpoint', async () => {
  const { OllamaService } = require('../electron/services.cjs');
  const ollama = new OllamaService();
  const originalFetch = global.fetch;
  let requestBody;
  global.fetch = async (_url, options) => {
    requestBody = JSON.parse(options.body);
    return { ok: true, json: async () => ({ message: { content: '{\"kind\":\"plan\",\"steps\":[\"inspect\"]}' } }) };
  };
  try {
    const schema = { type: 'object', properties: { kind: { enum: ['plan'] } }, required: ['kind'] };
    await ollama.completeJson('qwen3:4b', [{ role: 'system', content: 'Return a plan.' }], 4096, undefined, schema);
    assert.deepEqual(requestBody.format, schema);
    assert.equal(requestBody.model, 'qwen3:4b');
    assert.equal(requestBody.think, false, 'structured agent calls must not force long reasoning');
    assert.equal(requestBody.options.num_ctx, 4096);
    assert.equal(requestBody.options.num_predict, 8192);
  } finally {
    global.fetch = originalFetch;
  }
});


test('terminal allowlist contains only npm scripts that exist in this project', () => {
  const packageJson = require('../package.json');
  for (const command of Object.keys(SAFE_COMMANDS)) {
    const match = command.match(/^npm run ([a-z0-9:_-]+)$/);
    if (match) assert.ok(packageJson.scripts?.[match[1]], `missing package.json script for ${command}`);
  }
});


test('Ollama enables native reasoning for Qwen3 and DeepSeek-R1, but not unsupported coder models', () => {
  const { modelSupportsThinking } = require('../electron/services.cjs');
  assert.equal(modelSupportsThinking('qwen3:4b'), true);
  assert.equal(modelSupportsThinking('qwen3.6:27b'), true);
  assert.equal(modelSupportsThinking('qwen3.8:27b'), true);
  assert.equal(modelSupportsThinking('qwen3-coder:30b'), false);
  assert.equal(modelSupportsThinking('deepseek-r1:8b'), true);
  assert.equal(modelSupportsThinking('qwen2.5-coder:3b'), false);
  assert.equal(modelSupportsThinking('starcoder2:3b'), false);
});

test('read content must still be in the model context before a write or patch is proposed', () => {
  const { hasReadContentInContext } = require('../electron/agent.cjs');
  const current = [
    { role: 'system', content: 'Rules' },
    { role: 'user', content: 'TOOL-ERGEBNIS read_file src/main.js\nRevision SHA-256: abc\n<file-content>const x = 1;</file-content>' },
  ];
  assert.equal(hasReadContentInContext(current, 'src/main.js'), true);
  assert.equal(hasReadContentInContext(current.slice(0, 1), 'src/main.js'), false);
  assert.equal(hasReadContentInContext(current, 'src/other.js'), false);
});


test('Ollama chat defaults to fast mode for Qwen3 and returns only answer text to the renderer', async () => {
  const { OllamaService } = require('../electron/services.cjs');
  const ollama = new OllamaService();
  const originalFetch = global.fetch;
  let requestBody;
  global.fetch = async (_url, options) => {
    requestBody = JSON.parse(options.body);
    const encoded = new TextEncoder().encode('{"message":{"thinking":"internal reasoning","content":"Hallo!"},"done":true}\n');
    let sent = false;
    return { ok: true, body: { getReader: () => ({ read: async () => sent ? { done: true } : (sent = true, { done: false, value: encoded }), releaseLock() {} }) } };
  };
  try {
    const chunks = [];
    await ollama.chat([{ role: 'user', content: 'hi' }], { model: 'qwen3:4b', contextLength: 4096 }, piece => chunks.push(piece));
    assert.equal(requestBody.think, false, 'simple chat must not automatically request extended reasoning');
    assert.equal(requestBody.options.num_predict, 2048);
    assert.equal(requestBody.options.num_ctx, 4096);
    assert.deepEqual(chunks, ['Hallo!']);
  } finally { global.fetch = originalFetch; }
});


test('Ollama chat enables deep thinking only when explicitly requested', async () => {
  const { OllamaService } = require('../electron/services.cjs');
  const ollama = new OllamaService();
  const originalFetch = global.fetch;
  let requestBody;
  global.fetch = async (_url, options) => {
    requestBody = JSON.parse(options.body);
    const encoded = new TextEncoder().encode('{"message":{"content":"Hier ist die ausführliche Antwort."},"done":true}\n');
    let sent = false;
    return { ok: true, body: { getReader: () => ({ read: async () => sent ? { done: true } : (sent = true, { done: false, value: encoded }), releaseLock() {} }) } };
  };
  try {
    await ollama.chat([{ role: 'user', content: 'Vergleiche zwei Architekturen.' }], { model: 'qwen3:4b', contextLength: 4096, thinking: true }, () => {});
    assert.equal(requestBody.think, true);
    assert.equal(requestBody.options.num_predict, 6144);
  } finally { global.fetch = originalFetch; }
});


test('workspace project scan reports source languages, tests, scripts, TODOs and frameworks without reading secrets', async () => {
  const f = await fixture();
  try {
    await fs.mkdir(path.join(f.root, 'src'), { recursive: true });
    await fs.mkdir(path.join(f.root, 'tests'), { recursive: true });
    await fs.mkdir(path.join(f.root, 'web'), { recursive: true });
    await fs.writeFile(path.join(f.root, 'package.json'), JSON.stringify({
      name: 'demo-app',
      packageManager: 'pnpm@9.0.0',
      dependencies: { react: '^19.0.0', vite: '^6.0.0', typescript: '^5.0.0' },
      scripts: { test: 'vitest run', build: 'vite build', lint: 'eslint .' },
    }));
    await fs.writeFile(path.join(f.root, 'src', 'main.ts'), '// TODO: finish this feature\nexport const ready = true;\n');
    await fs.writeFile(path.join(f.root, 'tests', 'main.test.ts'), 'test("ready", () => {});');
    await fs.writeFile(path.join(f.root, 'pnpm-lock.yaml'), 'lockfileVersion: \'9.0\'');
    await fs.writeFile(path.join(f.root, 'web', 'package.json'), JSON.stringify({ name: 'nested-app', scripts: { test: 'vitest run' } }));
    await fs.writeFile(path.join(f.root, '.env'), 'TOKEN=must-not-be-read');
    const report = await f.workspaceService.inspect(f.workspace.id);
    assert.equal(report.fileCount, 5);
    assert.equal(report.testFileCount, 1);
    assert.equal(report.todoCount, 1);
    assert.deepEqual(report.frameworks.sort(), ['React', 'TypeScript', 'Vite']);
    assert.equal(report.packages[0].manager, 'pnpm');
    assert.equal(report.packages.find(item => item.path === 'web/package.json')?.manager, 'pnpm');
    assert.deepEqual(report.packages[0].scripts.sort(), ['build', 'lint', 'test']);
    assert.ok(report.totalBytes > 0);
    assert.ok(!JSON.stringify(report).includes('must-not-be-read'));
  } finally { await fs.rm(f.base, { recursive: true, force: true }); }
});

test('batch proposal apply preflights every file and creates individual undo entries', async () => {
  const f = await fixture();
  try {
    const first = path.join(f.root, 'first.js');
    const second = path.join(f.root, 'second.js');
    await fs.writeFile(first, 'const first = 1;\n');
    await fs.writeFile(second, 'const second = 1;\n');
    const readFirst = await f.workspaceService.read(f.workspace.id, 'first.js');
    const readSecond = await f.workspaceService.read(f.workspace.id, 'second.js');
    const proposalFirst = await f.proposals.propose(f.workspace.id, 'first.js', 'const first = 2;\n', readFirst.revision);
    const proposalSecond = await f.proposals.propose(f.workspace.id, 'second.js', 'const second = 2;\n', readSecond.revision);
    const result = await f.proposals.applyMany([proposalFirst.id, proposalSecond.id]);
    assert.equal(result.applied.length, 2);
    assert.equal(await fs.readFile(first, 'utf8'), 'const first = 2;\n');
    assert.equal(await fs.readFile(second, 'utf8'), 'const second = 2;\n');
    await f.proposals.undo(result.applied[0].undoId);
    assert.equal(await fs.readFile(first, 'utf8'), 'const first = 1;\n');
    assert.equal(await fs.readFile(second, 'utf8'), 'const second = 2;\n');
  } finally { await fs.rm(f.base, { recursive: true, force: true }); }
});

test('batch proposal apply rejects stale files before writing any file', async () => {
  const f = await fixture();
  try {
    const first = path.join(f.root, 'first.js');
    const second = path.join(f.root, 'second.js');
    await fs.writeFile(first, 'const first = 1;\n');
    await fs.writeFile(second, 'const second = 1;\n');
    const readFirst = await f.workspaceService.read(f.workspace.id, 'first.js');
    const readSecond = await f.workspaceService.read(f.workspace.id, 'second.js');
    const proposalFirst = await f.proposals.propose(f.workspace.id, 'first.js', 'const first = 2;\n', readFirst.revision);
    const proposalSecond = await f.proposals.propose(f.workspace.id, 'second.js', 'const second = 2;\n', readSecond.revision);
    await fs.writeFile(second, 'const second = 9;\n');
    await assert.rejects(f.proposals.applyMany([proposalFirst.id, proposalSecond.id]), /seit dem Vorschlag geändert/);
    assert.equal(await fs.readFile(first, 'utf8'), 'const first = 1;\n');
    assert.equal(await fs.readFile(second, 'utf8'), 'const second = 9;\n');
  } finally { await fs.rm(f.base, { recursive: true, force: true }); }
});

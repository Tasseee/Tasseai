'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  validateCompletionReview,
  selectProjectContextFiles,
  hasReadContentInContext,
  taskNeedsImplementation,
  PLAN_SCHEMA,
  COMPLETION_SCHEMA,
  buildReviewDiff,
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
  assert.equal(PLAN_SCHEMA.properties.steps.maxItems, 8);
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

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  EFFORT_BUDGETS,
  SPECIALIST_SCHEMA,
  isInteractiveBuildTask,
  assessAgentTask,
  parseSpecialistResult,
  runPlanningSpecialists,
  formatSpecialistFindings,
} = require('../electron/agent-intelligence.cjs');

test('adaptive effort increases planning, implementation and verification budgets with task complexity', () => {
  const simple = assessAgentTask('Was bedeutet diese einzelne Funktion?', 4);
  const complex = assessAgentTask(
    'Baue eine vollständige Architektur mit mehreren Modulen und Backend-Integration, Migration, Authentifizierung, Sicherheit, Performance, Fehlerbehandlung und Tests. Prüfe alle betroffenen Dateien und Regressionen.',
    160,
  );
  assert.equal(simple.level, 'light');
  assert.equal(complex.level, 'critical');
  assert.ok(complex.budgets.action > simple.budgets.action);
  assert.ok(complex.budgets.review > simple.budgets.review);
  assert.ok(complex.budgets.completion > simple.budgets.completion);
  assert.equal(complex.useSpecialists, true);
  assert.equal(simple.useSpecialists, false);
  assert.ok(EFFORT_BUDGETS.deep.specialist > 0);
});

test('specialist output is schema-shaped and only references real workspace paths', () => {
  const parsed = parseSpecialistResult(JSON.stringify({
    summary: 'Untersuche zuerst den Datenfluss.',
    relevantFiles: ['src/App.jsx', 'missing.js', 'src/store.js'],
    risks: ['Veraltete Zustände könnten erhalten bleiben.'],
    questions: ['Wo wird der Zustand persistiert?'],
  }), ['src/App.jsx', 'src/store.js']);
  assert.deepEqual(parsed.relevantFiles, ['src/App.jsx', 'src/store.js']);
  assert.equal(SPECIALIST_SCHEMA.properties.relevantFiles.maxItems, 8);
  assert.equal(parseSpecialistResult('not-json', []), null);
  assert.equal(parseSpecialistResult(JSON.stringify({ summary: 'x', relevantFiles: [], risks: [] }), []), null);
});

test('specialist agents get isolated role prompts and run independently in parallel', async () => {
  const calls = [];
  const ollama = {
    completeJson: async (_model, messages, _context, _signal, schema, options) => {
      calls.push({ messages, schema, options });
      const role = messages[0].content.includes('Architektur-Scout') ? 'architecture' : 'verification';
      return JSON.stringify({
        summary: role + ' gefunden.',
        relevantFiles: role === 'architecture' ? ['src/App.jsx'] : ['tests/app.test.cjs', '../secret'],
        risks: [],
        questions: [],
      });
    },
  };
  const results = await runPlanningSpecialists(ollama, {
    task: 'Baue eine vollständige App mit mehreren integrierten Funktionen und Tests.',
    model: 'qwen3:27b',
    contextLength: 32768,
    maxTokens: 900,
    signal: new AbortController().signal,
    files: [{ relativePath: 'src/App.jsx' }, { relativePath: 'tests/app.test.cjs' }],
    contextText: 'package.json mit Testskript',
    commands: ['npm test'],
  });
  assert.equal(calls.length, 2);
  assert.deepEqual(results.map(item => item.role).sort(), ['architecture', 'verification']);
  assert.ok(results.every(item => item.relevantFiles.every(path => ['src/App.jsx', 'tests/app.test.cjs'].includes(path))));
  assert.ok(calls.every(call => call.messages.length === 2));
});

test('specialist failures degrade gracefully without blocking the main planner', async () => {
  const results = await runPlanningSpecialists({ completeJson: async () => { throw new Error('model busy'); } }, {
    task: 'complex app', model: 'local', contextLength: 4096, maxTokens: 700,
    signal: new AbortController().signal, files: [{ relativePath: 'src/App.jsx' }], contextText: '', commands: [],
  });
  assert.deepEqual(results, []);
});

test('specialist output is presented as hypotheses that the main agent must verify', () => {
  const output = formatSpecialistFindings([{
    title: 'Architektur-Scout',
    summary: 'Prüfe Router und Datenfluss.',
    relevantFiles: ['src/App.jsx'],
    risks: ['Unvollständige Fehlerbehandlung.'],
    questions: [],
  }]);
  assert.match(output, /unabhängige Hypothesen/);
  assert.match(output, /vorheriges Lesen/);
});


test('coding phase token budgets provide enough room for larger implementation and review outputs', () => {
  assert.ok(EFFORT_BUDGETS.light.action >= 3000);
  assert.ok(EFFORT_BUDGETS.balanced.action >= 4500);
  assert.ok(EFFORT_BUDGETS.deep.action >= 6500);
  assert.ok(EFFORT_BUDGETS.critical.action >= 8000);
  assert.ok(EFFORT_BUDGETS.critical.completion > EFFORT_BUDGETS.deep.completion);
});


test('interactive greenfield games receive deep effort and independent specialists', () => {
  const prompt = 'Erstelle ein HTML-Game zum Angeln mit verschiedenen Fischen, Fang-Minispiel und coolen Animationen.';
  const fishingGame = assessAgentTask(prompt, 2);
  assert.equal(isInteractiveBuildTask(prompt), true);
  assert.equal(fishingGame.level, 'deep');
  assert.equal(fishingGame.useSpecialists, true);
  assert.ok(fishingGame.budgets.action >= EFFORT_BUDGETS.deep.action);
  assert.ok(fishingGame.budgets.review >= EFFORT_BUDGETS.deep.review);
});

test('ordinary facts questions do not trigger interactive build specialization', () => {
  assert.equal(isInteractiveBuildTask('Was ist ein HTML-Spiel mit Animationen?'), false);
  assert.equal(isInteractiveBuildTask('Was ist ein HTML-Formular?'), false);
});

test('interactive project planning adds a separate user-experience scout', async () => {
  const calls = [];
  const ollama = {
    completeJson: async (_model, messages) => {
      calls.push(messages[0].content);
      return JSON.stringify({ summary: 'Flow-Hinweise gefunden.', relevantFiles: [], risks: [], questions: [] });
    },
  };
  const prompt = 'Erstelle ein HTML-Spiel mit Angel-Minispiel, Animationen und Touch-Steuerung.';
  const results = await runPlanningSpecialists(ollama, {
    task: prompt, model: 'qwen3:27b', contextLength: 32768, maxTokens: 1200,
    signal: new AbortController().signal, files: [], contextText: '', commands: [],
  });
  assert.equal(calls.length, 3);
  assert.deepEqual(results.map(item => item.role).sort(), ['architecture', 'experience', 'verification']);
});


test('coding tasks with authentication, modules and regression tests receive deep effort', () => {
  const task = 'Behebe den Login-Bug, refaktoriere das API-Modul, prüfe Datenbank-Schnittstellen und ergänze Regressionstests.';
  const assessment = assessAgentTask(task, 24);
  assert.ok(['deep', 'critical'].includes(assessment.level));
  assert.equal(assessment.useSpecialists, true);
  assert.ok(assessment.budgets.action >= 7680);
  assert.ok(assessment.budgets.review >= 5120);
  assert.ok(assessment.budgets.completion >= 4096);
});

 
test('debugging, security and performance tasks receive focused quality checks', () => {
  const debugging = assessAgentTask('Debugge den Stacktrace und finde den Root Cause in mehreren Modulen.', 18);
  const security = assessAgentTask('Prüfe Login, Berechtigungen, XSS und sichere Eingabevalidierung.', 24);
  const performance = assessAgentTask('Optimiere die Performance und untersuche den Memory Leak mit Benchmarks und Regressionstests.', 30);
  assert.ok(debugging.focusAreas.some(item => item.startsWith('DEBUGGING:')));
  assert.equal(debugging.debugging, true);
  assert.ok(debugging.level === 'deep' || debugging.level === 'critical');
  assert.ok(security.focusAreas.some(item => item.startsWith('SICHERHEIT:')));
  assert.equal(security.security, true);
  assert.equal(security.level, 'deep');
  assert.equal(security.useSpecialists, true);
  assert.ok(performance.focusAreas.some(item => item.startsWith('PERFORMANCE:')));
  assert.equal(performance.performance, true);
});

test('debugging scout runs independently on substantial debugging tasks', async () => {
  const calls = [];
  const ollama = {
    completeJson: async (_model, messages) => {
      calls.push(messages[0].content);
      return JSON.stringify({ summary: 'Hypothesen und Tests.', relevantFiles: ['src/App.jsx'], risks: [], questions: [] });
    },
  };
  const results = await runPlanningSpecialists(ollama, {
    task: 'Debugge den Stacktrace und finde den Root Cause in mehreren Modulen.',
    model: 'qwen3:27b',
    contextLength: 32768,
    maxTokens: 1200,
    signal: new AbortController().signal,
    files: [{ relativePath: 'src/App.jsx' }, { relativePath: 'src/api.js' }, { relativePath: 'tests/app.test.cjs' }, { relativePath: 'src/state.js' }, { relativePath: 'src/main.js' }],
    contextText: 'package.json',
    commands: ['npm test'],
  });
  assert.ok(calls.some(prompt => prompt.includes('Debugging-Scout')));
  assert.ok(results.some(result => result.role === 'debugging'));
});

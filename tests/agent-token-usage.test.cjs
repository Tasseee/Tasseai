'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');

test('Coding-Agent emits real Ollama usage for planning, implementation, reviews and completion', () => {
  const agent = read('electron/agent.cjs');
  assert.match(agent, /type: 'token_usage'/);
  assert.match(agent, /onUsage: reportUsage\('Arbeitsplan'\)/);
  assert.match(agent, /onUsage: reportUsage\('Implementierung'\)/);
  assert.match(agent, /onUsage: reportUsage\('Abschlussprüfung'\)/);
  assert.equal((agent.match(/reportUsage\('Code-Review'\)/g) || []).length, 2);
});

test('Coding screen keeps cumulative Ollama metrics separate from estimates', () => {
  const view = read('src/views/CodingView.jsx');
  assert.match(view, /type === 'token_usage'/);
  assert.match(view, /Gemessene Modellnutzung/);
  assert.match(view, /Echte Ollama-Zähler/);
  assert.match(view, /setUsageEvents\(\[\]\)/);
  assert.match(view, /const agentTokenUsage = useMemo/);
});

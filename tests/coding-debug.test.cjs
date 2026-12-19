'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');

test('Coding Studio lets the user attach a stack trace and forwards it to the agent task', () => {
  const view = fs.readFileSync(path.join(root, 'src', 'views', 'CodingView.jsx'), 'utf8');
  assert.match(view, /Fehlermeldung oder Konsolenausgabe/);
  assert.match(view, /coding-debug-output/);
  assert.match(view, /debugOutput\.slice\(0, 12000\)/);
  assert.match(view, /FEHLERMELDUNG \/ DEBUG-KONTEXT/);
});

test('coding agent follows a structured root-cause debugging workflow and does not invent test results', () => {
  const agent = fs.readFileSync(path.join(root, 'electron', 'agent.cjs'), 'utf8');
  assert.match(agent, /DEBUGGING UND FEHLERSUCHE/);
  assert.match(agent, /Aufrufkette/);
  assert.match(agent, /ursprüngliche Ursache von Folgefehlern/);
  assert.match(agent, /kleinsten reproduzierbaren Test/);
  assert.match(agent, /Terminal-Befehle bleiben Vorschläge/);
});

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
let estimateAdaptiveTokenBudget, normalizeTokenCeiling, estimateAgentStepBudget, estimateAgentDurationMs;
test.before(async () => {
  ({ estimateAdaptiveTokenBudget, normalizeTokenCeiling, estimateAgentStepBudget, estimateAgentDurationMs } =
    await import('../src/utils/token-budget.mjs'));
});
test('kurze Fragen bekommen ein kleines Antwortbudget', () => {
  assert.ok(estimateAdaptiveTokenBudget({ prompt: 'Was ist HTML?', mode: 'fast', maximum: 32768 }) <= 1024);
});
test('komplexe Coding-Aufträge bekommen mehr Tokens und Schritte als kurze Fragen', () => {
  const short = estimateAdaptiveTokenBudget({ prompt: 'Was ist HTML?', mode: 'fast', maximum: 32768 });
  const complexPrompt = 'Erstelle mir eine HTML-Datei und mache ein komplexes Spiel mit Menü, Leveln, Gegnern, Inventar, Physik und Speichern.';
  const complex = estimateAdaptiveTokenBudget({ prompt: complexPrompt, mode: 'coding', workflow: 'agent', maximum: 32768 });
  assert.ok(complex > short);
  assert.ok(complex <= 32768);
  assert.ok(estimateAgentStepBudget(complexPrompt) > estimateAgentStepBudget('Erstelle eine einfache HTML-Datei'));
});
test('das eingestellte Maximum wird niemals überschritten', () => {
  assert.equal(estimateAdaptiveTokenBudget({ prompt: 'Erstelle ein komplexes Spiel mit vielen Funktionen', mode: 'coding', workflow: 'agent', maximum: 2048 }), 2048);
  assert.equal(normalizeTokenCeiling(999999), 32768);
  assert.equal(normalizeTokenCeiling(100), 256);
  assert.equal(normalizeTokenCeiling('kaputt'), 8192);
});
test('kurz-Anweisung reduziert auch bei komplexem Thema das Budget', () => {
  assert.ok(estimateAdaptiveTokenBudget({ prompt: 'Erkläre kurz und knapp, wie ein komplexer Game-Loop funktioniert.', mode: 'think', maximum: 8192 }) <= 768);
});
test('Coding-Zeitbudget bleibt begrenzt und steigt nur bei komplexeren Aufgaben', () => {
  const simple = estimateAgentDurationMs('Erstelle eine HTML-Datei');
  const complex = estimateAgentDurationMs('Erstelle ein komplexes Spiel mit Menü, Leveln, Gegnern, Inventar, Physik, Sounds und Speichern');
  assert.ok(simple >= 4 * 60 * 1000);
  assert.ok(complex > simple);
  assert.ok(complex <= 20 * 60 * 1000);
});

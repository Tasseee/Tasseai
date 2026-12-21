'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
let estimateAdaptiveTokenBudget, normalizeTokenCeiling, estimateAgentStepBudget, estimateAgentDurationMs, estimateTextTokens, planChatTokenBudget;
test.before(async () => {
  ({ estimateAdaptiveTokenBudget, normalizeTokenCeiling, estimateAgentStepBudget, estimateAgentDurationMs, estimateTextTokens, planChatTokenBudget } =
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
  assert.ok(estimateAgentStepBudget(complexPrompt) >= 50);
  assert.ok(estimateAgentStepBudget(complexPrompt) <= 120);
});
test('das eingestellte Maximum wird niemals überschritten', () => {
  assert.equal(estimateAdaptiveTokenBudget({ prompt: 'Erstelle ein komplexes Spiel mit vielen Funktionen', mode: 'coding', workflow: 'agent', maximum: 2048 }), 2048);
  assert.equal(normalizeTokenCeiling(999999), 65536);
  assert.equal(normalizeTokenCeiling(100), 256);
  assert.equal(normalizeTokenCeiling('kaputt'), 16384);
});
test('kurz-Anweisung reduziert auch bei komplexem Thema das Budget', () => {
  assert.ok(estimateAdaptiveTokenBudget({ prompt: 'Erkläre kurz und knapp, wie ein komplexer Game-Loop funktioniert.', mode: 'think', maximum: 8192 }) <= 768);
});
test('Coding-Zeitbudget bleibt begrenzt und steigt nur bei komplexeren Aufgaben', () => {
  const simple = estimateAgentDurationMs('Erstelle eine HTML-Datei');
  const complex = estimateAgentDurationMs('Erstelle ein komplexes Spiel mit Menü, Leveln, Gegnern, Inventar, Physik, Sounds und Speichern');
  assert.ok(simple >= 10 * 60 * 1000);
  assert.ok(complex > simple);
  assert.ok(complex <= 60 * 60 * 1000);
});
test('text token estimate handles prose and code without returning zero', () => {
  assert.equal(estimateTextTokens(''), 0);
  assert.ok(estimateTextTokens('Dies ist ein einfacher deutscher Satz.') > 4);
  assert.ok(estimateTextTokens('const value = () => ({ ok: true });') >= 8);
});
test('token planner preserves system prompt and latest user message and fits to context', () => {
  const messages = [
    { role: 'system', content: 'Systemregeln '.repeat(400) },
    { role: 'user', content: 'NUTZERGEDÄCHTNIS: wichtige Notiz '.repeat(250) },
    { role: 'user', content: 'Alte Nachricht '.repeat(1200) },
    { role: 'assistant', content: 'Frühere Antwort '.repeat(1200) },
    { role: 'user', content: 'Baue ein Dashboard mit mehreren Diagrammen und erkläre die Schritte.' },
  ];
  const plan = planChatTokenBudget({ prompt: 'Baue ein Dashboard mit mehreren Diagrammen und erkläre die Schritte.', mode: 'coding', maximum: 8192, contextLength: 4096, messages });
  assert.equal(plan.messages[0].role, 'system');
  assert.equal(plan.messages.at(-1).content, messages.at(-1).content);
  assert.ok(plan.estimatedInputTokens + plan.outputTokens + plan.safetyTokens <= 4096);
  assert.equal(plan.trimmed, true);
});
test('token planner reserves image context and lowers answer budget when input is large', () => {
  const messages = [
    { role: 'system', content: 'System '.repeat(300) },
    { role: 'user', content: 'x'.repeat(24000) },
  ];
  const plan = planChatTokenBudget({ prompt: 'Erkläre ausführlich dieses Bild und den Kontext.', mode: 'think', maximum: 8192, contextLength: 8192, imageCount: 2, messages });
  assert.ok(plan.imageReserveTokens > 0);
  assert.ok(plan.outputTokens <= plan.candidateOutputTokens);
  assert.ok(plan.estimatedInputTokens + plan.outputTokens + plan.safetyTokens <= 8192);
});


test('kurze Alltagsfragen im Schnellmodus bleiben bei höchstens 768 Antwort-Tokens', () => {
  assert.ok(estimateAdaptiveTokenBudget({ prompt: 'Was ist HTML?', mode: 'fast', maximum: 32768 }) <= 768);
  assert.ok(estimateAdaptiveTokenBudget({ prompt: 'Erkläre mir RAM kurz', mode: 'fast', maximum: 32768 }) <= 768);
  const detailed = estimateAdaptiveTokenBudget({ prompt: 'Erkläre ausführlich die Speicherverwaltung mit Beispielen und Schaubild', mode: 'fast', maximum: 32768 });
  assert.ok(detailed > 512);
});


test('Angel-Minigames mit Fischen und Animationen erhalten ein größeres Arbeitsbudget', () => {
  const prompt = 'Erstelle ein HTML-Spiel zum Angeln mit verschiedenen Fischen, Minigame und coolen Animationen.';
  assert.ok(estimateAgentStepBudget(prompt) > estimateAgentStepBudget('Erstelle eine einfache HTML-Datei'));
  assert.ok(estimateAgentDurationMs(prompt) > estimateAgentDurationMs('Erstelle eine einfache HTML-Datei'));
  assert.ok(estimateAgentDurationMs(prompt) <= 30 * 60 * 1000);
});


test('new defaults provide more general output and substantially more coding headroom', () => {
  const general = estimateAdaptiveTokenBudget({ prompt: 'Erkläre mir, wie ein Browser funktioniert.', mode: 'think' });
  const coding = estimateAdaptiveTokenBudget({
    prompt: 'Erstelle ein vollständiges HTML-Spiel mit mehreren Fischen, Angel-Minispiel, Inventar, Animationen, Sound und Speichern.',
    mode: 'coding',
    workflow: 'agent',
  });
  assert.equal(normalizeTokenCeiling(undefined), 16384);
  assert.ok(general >= 3072);
  assert.ok(coding >= 10000);
  assert.ok(coding <= 16384);
});

test('larger default context gives chat requests a larger output allowance', () => {
  const messages = [{ role: 'system', content: 'Systemregeln' }, { role: 'user', content: 'Erkläre ausführlich ein Thema.' }];
  const defaultPlan = planChatTokenBudget({ prompt: 'Erkläre ausführlich ein Thema.', mode: 'think', messages });
  const oldPlan = planChatTokenBudget({ prompt: 'Erkläre ausführlich ein Thema.', mode: 'think', contextLength: 4096, messages });
  assert.ok(defaultPlan.candidateOutputTokens > oldPlan.candidateOutputTokens);
});


test('einfache Fast-Mode-Nachrichten erhalten nur ein kleines Antwortlimit', () => {
  assert.equal(estimateAdaptiveTokenBudget({ prompt: 'Wie geht es dir?', mode: 'fast', maximum: 16384 }), 768);
  assert.equal(estimateAdaptiveTokenBudget({ prompt: 'Was hältst du davon?', mode: 'fast', maximum: 16384 }), 768);
  assert.ok(estimateAdaptiveTokenBudget({
    prompt: 'Erstelle ein komplettes HTML-Spiel mit mehreren Leveln und Animationen.',
    mode: 'coding',
    workflow: 'agent',
    maximum: 16384,
  }) > 256);
});


test('coding agent gets a larger per-run ceiling than ordinary short chat', () => {
  const shortChat = estimateAdaptiveTokenBudget({ prompt: 'Was ist HTML?', mode: 'fast', maximum: 16384 });
  const codingAgent = estimateAdaptiveTokenBudget({
    prompt: 'Behebe den Fehler, refaktoriere die API und ergänze Integrationstests.',
    mode: 'coding',
    workflow: 'agent',
    maximum: 16384,
  });
  assert.equal(shortChat, 768);
  assert.ok(codingAgent > 8000);
});

 
test('enumerated answers and pasted code receive enough output budget', () => {
  const concise = estimateAdaptiveTokenBudget({ prompt: 'Was ist HTML?', mode: 'fast', maximum: 16384 });
  const ideas = estimateAdaptiveTokenBudget({ prompt: 'Gib mir 8 Ideen für ein kleines Spiel.', mode: 'fast', maximum: 16384 });
  const code = estimateAdaptiveTokenBudget({ prompt: 'Was macht dieser Code?\n```js\nconst x = () => 1;\n```', mode: 'fast', maximum: 16384 });
  assert.equal(concise, 768);
  assert.ok(ideas >= 2048);
  assert.ok(code > concise + 1000);
});

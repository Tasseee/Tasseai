'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

test('context summary preserves the original user goal when old turns leave the active window', async () => {
  const { selectContextWindow } = await import('../src/utils/context-window.mjs');
  const messages = [
    { role: 'user', content: 'Baue für mein Spiel ein Inventar mit 20 Slots und Drag-and-drop.' },
    { role: 'assistant', content: 'Wir nutzen die vorhandene React-Struktur und speichern den Zustand lokal.' },
    ...Array.from({ length: 30 }, (_, index) => ({ role: index % 2 ? 'assistant' : 'user', content: `Folge-Nachricht Nummer ${index}. ` + 'Details zum aktuellen Arbeitsschritt. '.repeat(60) })),
    { role: 'user', content: 'Prüfe jetzt die Tests.' },
  ];
  const selected = selectContextWindow(messages, 4096);
  assert.match(selected[0].content, /EXTRAKTIVE ZUSAMMENFASSUNG/);
  assert.match(selected[0].content, /Inventar mit 20 Slots/);
  assert.equal(selected.at(-1).content, 'Prüfe jetzt die Tests.');
});

test('context summary remains extractive and bounded', async () => {
  const { selectContextWindow } = await import('../src/utils/context-window.mjs');
  const messages = [
    { role: 'user', content: 'Mein Projekt heißt Tasse.' },
    ...Array.from({ length: 25 }, (_, index) => ({ role: 'assistant', content: `Antwort ${index}. ` + 'Unveränderte Fakten. '.repeat(100) })),
    { role: 'user', content: 'Letzte Frage?' },
  ];
  const selected = selectContextWindow(messages, 4096);
  assert.ok(selected[0].content.length < 1800);
  assert.match(selected[0].content, /Mein Projekt heißt Tasse/);
  assert.equal(selected.at(-1).content, 'Letzte Frage?');
});

test('context selection handles an empty chat and an oversized final message', async () => {
  const { selectContextWindow } = await import('../src/utils/context-window.mjs');
  assert.deepEqual(selectContextWindow([], 4096), []);
  const selected = selectContextWindow([
    { role: 'user', content: 'Goal' },
    { role: 'user', content: 'Start ' + 'x'.repeat(30000) + ' Ende' },
  ], 4096);
  assert.ok(selected.at(-1).content.includes('Start'));
  assert.ok(selected.at(-1).content.includes('Ende'));
});


test('high context settings retain substantially more recent conversation content', async () => {
  const { selectContextWindow } = await import('../src/utils/context-window.mjs');
  const messages = Array.from({ length: 10 }, (_, index) => ({
    role: index % 2 ? 'assistant' : 'user',
    content: 'Turn ' + index + ' ' + 'project details and code context. '.repeat(900),
  }));
  const modest = selectContextWindow(messages, 4096);
  const upgraded = selectContextWindow(messages, 65536);
  const size = value => value.reduce((sum, item) => sum + item.content.length, 0);
  assert.ok(size(upgraded) > size(modest) * 2);
});


test('old-context summary keeps the latest decisions instead of only the oldest turns', async () => {
  const { selectContextWindow } = await import('../src/utils/context-window.mjs');
  const messages = [
    { role: 'user', content: 'Ursprüngliches Ziel: Baue ein Dashboard mit Benutzerkonten.' },
    ...Array.from({ length: 12 }, (_, index) => ({
      role: index % 2 ? 'assistant' : 'user',
      content: 'Früherer Abschnitt ' + index + '. ' + 'Hintergrunddetails und alte Diskussion. '.repeat(24),
    })),
    { role: 'user', content: 'Zuletzt vereinbart: Die bestehende REST-API muss kompatibel bleiben.' },
    { role: 'assistant', content: 'Wir behalten die vorhandenen Endpunkte und ergänzen nur optionale Felder.' },
    ...Array.from({ length: 16 }, (_, index) => ({
      role: index % 2 ? 'assistant' : 'user',
      content: 'Späterer Gesprächsschritt ' + index + '. ' + 'Aktueller Umsetzungsstand und technische Entscheidungen. '.repeat(28),
    })),
    { role: 'user', content: 'Prüfe jetzt die Tests.' },
  ];
  const selected = selectContextWindow(messages, 4096);
  assert.match(selected[0].content, /Ursprüngliches Ziel: Baue ein Dashboard/);
  assert.match(selected[0].content, /REST-API muss kompatibel bleiben/);
  assert.match(selected[0].content, /vorhandenen Endpunkte/);
});


test('context summary preserves constraints from longer user turns and later implementation decisions', async () => {
  const { selectContextWindow } = await import('../src/utils/context-window.mjs');
  const messages = [
    { role: 'user', content: 'Überarbeite mein bestehendes Dashboard. Die öffentliche REST-API muss kompatibel bleiben. Verwende nur optionale Felder und ändere keine bestehenden Endpunktnamen.' },
    { role: 'assistant', content: 'Ich prüfe zuerst die vorhandenen Aufrufstellen. Wir behalten alle bestehenden Endpunkte und ergänzen nur optionale Felder.' },
    ...Array.from({ length: 24 }, (_, index) => ({
      role: index % 2 ? 'assistant' : 'user',
      content: 'Zwischenschritt ' + index + '. ' + 'Projektkontext und technische Details zum aktuellen Arbeitsschritt. '.repeat(28),
    })),
    { role: 'user', content: 'Prüfe jetzt die Tests.' },
  ];
  const selected = selectContextWindow(messages, 4096);
  assert.match(selected[0].content, /REST-API muss kompatibel bleiben/);
  assert.match(selected[0].content, /keine bestehenden Endpunktnamen/);
  assert.match(selected[0].content, /behalten alle bestehenden Endpunkte/);
  assert.equal(selected.at(-1).content, 'Prüfe jetzt die Tests.');
});

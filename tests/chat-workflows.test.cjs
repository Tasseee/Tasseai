'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
let stripTransientMessages;
let shouldStartCodingTask;
let shouldStartImageGeneration;
let buildImagePrompt;

test.before(async () => {
  ({
    stripTransientMessages,
    shouldStartCodingTask,
    shouldStartImageGeneration,
    buildImagePrompt,
  } = await import('../src/utils/chat-workflows.mjs'));
});

test('entfernt temporäre Bilddaten vor dem Speichern', () => {
  const result = stripTransientMessages([
    { id: 'm1', role: 'assistant', content: 'Bild fertig', imageSrc: 'data:image/png;base64,abc' },
    { id: 'm2', role: 'user', content: 'Hallo' },
  ]);
  assert.equal(result.length, 2);
  assert.equal('imageSrc' in result[0], false);
  assert.equal(result[1].content, 'Hallo');
});

test('erkennt Coding-Aufträge im Chat, lässt reine Erklärfragen aber beim Chatmodell', () => {
  assert.equal(shouldStartCodingTask('Erstelle eine Website mit Login', 'fast'), true);
  assert.equal(shouldStartCodingTask('Programmiere mir ein kleines Spiel', 'fast'), true);
  assert.equal(shouldStartCodingTask('Baue die neue API ein', 'coding'), true);
  assert.equal(shouldStartCodingTask('Wie funktioniert React?', 'coding'), false);
  assert.equal(shouldStartCodingTask('Was bedeutet dieser Code?', 'fast'), false);
});

test('erkennt Bildaufträge und ergänzt nur bekannte Stilvorgaben', () => {
  assert.equal(shouldStartImageGeneration('Generiere ein Bild von einer Burg'), true);
  assert.equal(shouldStartImageGeneration('Erkläre mir, wie Bilder entstehen'), false);
  assert.equal(shouldStartImageGeneration('Burg im Sonnenuntergang', true), true);
  assert.equal(buildImagePrompt('Burg', 'anime'), 'Burg, polished anime illustration, expressive colors, clean line art');
  assert.equal(buildImagePrompt('Burg', 'unknown'), 'Burg');
});

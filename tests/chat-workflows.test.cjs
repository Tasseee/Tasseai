'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
let stripTransientMessages;
let shouldStartCodingTask;
let shouldStartImageGeneration;
let buildImagePrompt;
let shouldAutoCreateWorkspace;
let suggestProjectName;
let isVisionModel;
let findPendingCodingTask;
let getCodingTaskFollowUp;

test.before(async () => {
  ({
    stripTransientMessages,
    shouldStartCodingTask,
    shouldStartImageGeneration,
    buildImagePrompt,
    shouldAutoCreateWorkspace,
    suggestProjectName,
    isVisionModel,
    findPendingCodingTask,
    getCodingTaskFollowUp,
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
  assert.match(buildImagePrompt('Produkt', 'product'), /commercial product photography/);
  assert.match(buildImagePrompt('Logo', 'logo'), /vector logo design/);
  assert.match(buildImagePrompt('Wald', 'watercolor'), /watercolor painting/);
  assert.match(buildImagePrompt('Stadt', 'cinematic'), /cinematic composition/);
});

test('erkennt neue Coding-Aufträge auch bei Tippfehlern in HTML', () => {
  const prompt = 'Erstelle mir eine httml datei mache mir ein komplexes spiel';
  assert.equal(shouldStartCodingTask(prompt, 'fast'), true);
  assert.equal(shouldAutoCreateWorkspace(prompt), true);
  assert.equal(shouldAutoCreateWorkspace('Fixe den Bug in meinem bestehenden Projekt'), false);
  assert.equal(suggestProjectName(prompt), 'TasseAI-Spielprojekt');
});
test('erstellt neue Projektordner für Apps, Spiele und Websites, aber nicht für bestehende Projekte', () => {
  assert.equal(shouldAutoCreateWorkspace('Baue eine neue Website von Grund auf'), true);
  assert.equal(shouldAutoCreateWorkspace('Schreibe eine HTML-Datei'), true);
  assert.equal(shouldAutoCreateWorkspace('Erstelle eine neue Datei in diesem Projekt'), false);
  assert.equal(suggestProjectName('Schreibe eine HTML-Website'), 'TasseAI-Website');
});
test('erkennt lokale Vision-Modelle für importierte Bilder', () => {
  assert.equal(isVisionModel('qwen2.5vl:3b'), true);
  assert.equal(isVisionModel('llava:7b'), true);
  assert.equal(isVisionModel('qwen3:8b'), false);
});


test('erkennt Angelspiele korrekt und vergibt einen passenden Projektordnernamen', () => {
  const prompt = 'mache ein httml game wo man angeln kann, verschiedene fische, ein kleines minigame und coole animationen';
  assert.equal(shouldStartCodingTask(prompt, 'fast'), true);
  assert.equal(shouldAutoCreateWorkspace(prompt), true);
  assert.equal(suggestProjectName(prompt), 'TasseAI-Angelspiel');
});

test('offene Coding-Aufträge lassen sich nach Zeitbudget-Ende per kurzer Bestätigung fortsetzen', () => {
  const original = 'mache ein httml game wo man angeln kann verschiedene fische und ein kleines minigame mit coolen animationen';
  const history = [
    { id: 'task-1', role: 'user', content: original },
    { id: 'result-1', role: 'assistant', content: 'Das eingestellte Zeitbudget ist erreicht. Bereits erstellte Vorschläge bleiben erhalten; die Aufgabe wurde nicht als fertig bestätigt.' },
    { id: 'status-1', role: 'user', content: 'bist du fertig?' },
    { id: 'status-2', role: 'assistant', content: 'Nein, ich bin nicht fertig. Die Aufgabe ist noch nicht abgeschlossen.' },
  ];
  const pending = findPendingCodingTask(history);
  assert.equal(pending.task, original);
  assert.equal(getCodingTaskFollowUp('ja erstelle es jetzt', history).type, 'resume');
  assert.equal(getCodingTaskFollowUp('warum machst du es nicht fertig', history).type, 'resume');
  assert.equal(getCodingTaskFollowUp('bist du fertig?', history).type, 'status');
  assert.equal(getCodingTaskFollowUp('Mache ein neues HTML-Spiel mit Rätseln', history), null);
  assert.equal(getCodingTaskFollowUp('Erstelle eine Website mit Login', history), null);
});

test('neue Coding-Aufträge werden mit Projekt- und Fortsetzungsmetadaten gespeichert', () => {
  const history = [
    { id: 'task-2', role: 'user', content: 'Erstelle eine Website mit einem Spiel', codingTask: true, codingTaskId: 'root-2', codingTaskOriginalPrompt: 'Erstelle eine Website mit einem Spiel', codingWorkspaceId: 'workspace-2' },
    { id: 'result-2', role: 'assistant', content: 'Das Zeitbudget ist erreicht.', codingTaskId: 'root-2', codingWorkspaceId: 'workspace-2', codingTaskState: 'needs_attention' },
  ];
  const pending = findPendingCodingTask(history);
  assert.equal(pending.taskId, 'root-2');
  assert.equal(pending.workspaceId, 'workspace-2');
});


test('bug fixes and code improvements are routed to the existing coding workspace', () => {
  assert.equal(shouldStartCodingTask('Behebe den Fehler in meinem Code.', 'fast'), true);
  assert.equal(shouldStartCodingTask('Verbessere den Code in meinem Projekt.', 'fast'), true);
  assert.equal(shouldAutoCreateWorkspace('Behebe den Fehler in meinem Code.'), false);
  assert.equal(shouldAutoCreateWorkspace('Verbessere den Code in meinem Projekt.'), false);
});

 
test('how-to questions do not start a file-changing coding agent', () => {
  assert.equal(shouldStartCodingTask('How do I build a small website?', 'fast'), false);
  assert.equal(shouldStartCodingTask('Wie erstelle ich eine Website?', 'fast'), false);
  assert.equal(shouldStartCodingTask('How can I fix this bug?', 'coding'), false);
  assert.equal(shouldStartCodingTask('Build a small website', 'fast'), true);
  assert.equal(shouldStartCodingTask('Erstelle eine Website', 'fast'), true);
});

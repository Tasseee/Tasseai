'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = path.join(__dirname, '..');

test('explicit what-is questions are classified as explanations, not tutorials', async () => {
  const moduleUrl = pathToFileURL(path.join(root, 'src', 'utils', 'chat-intent.mjs')).href;
  const { inferChatIntent, buildChatIntentGuidance } = await import(moduleUrl);
  assert.equal(inferChatIntent('Was ist Hugmsmp?'), 'explain');
  assert.match(buildChatIntentGuidance('Was ist Hugmsmp?'), /Keine Schritt-für-Schritt-Erstellungs- oder Installationsanleitung/);
});

test('a bare topic such as Minecraft Server defaults to a description', async () => {
  const moduleUrl = pathToFileURL(path.join(root, 'src', 'utils', 'chat-intent.mjs')).href;
  const { inferChatIntent, buildChatIntentGuidance } = await import(moduleUrl);
  assert.equal(inferChatIntent('Minecraft Server'), 'explain');
  assert.match(buildChatIntentGuidance('Minecraft Server'), /was es ist und wie es grundsätzlich funktioniert/);
});

test('explicit creation verbs are classified as how-to requests', async () => {
  const moduleUrl = pathToFileURL(path.join(root, 'src', 'utils', 'chat-intent.mjs')).href;
  const { inferChatIntent } = await import(moduleUrl);
  assert.equal(inferChatIntent('Wie erstelle ich einen Minecraft Server?'), 'how_to');
  assert.equal(inferChatIntent('Minecraft Server installieren'), 'how_to');
});

test('greetings and explicit list requests are not mistaken for topic explanations', async () => {
  const moduleUrl = pathToFileURL(path.join(root, 'src', 'utils', 'chat-intent.mjs')).href;
  const { inferChatIntent } = await import(moduleUrl);
  assert.equal(inferChatIntent('Hallo'), 'direct');
  assert.equal(inferChatIntent('Gib mir fünf Ideen für einen Minecraft Server'), 'direct');
});

test('ChatView attaches deterministic request guidance to the local system prompt', () => {
  const chat = fs.readFileSync(path.join(root, 'src', 'views', 'ChatView.jsx'), 'utf8');
  assert.match(chat, /buildChatIntentGuidance\(prompt, messages\)/);
  assert.match(chat, /systemPrompt\(mode, buildChatIntentGuidance\(prompt, messages\) \+ reasoningGuidance\)/);
  assert.match(chat, /NUTZERGEDÄCHTNIS/);
  assert.match(chat, /role: 'user',[\s\S]*content: 'NUTZERGEDÄCHTNIS/);
  assert.match(chat, /pcActionsRequested/);
  assert.match(chat, /toggleVoiceMode/);
  assert.match(chat, /startVoiceInputRef/);
  assert.match(chat, /Freisprechen/);
});

test('explicit PC actions use the local tool loop while how-to questions remain explanations', async () => {
  const moduleUrl = pathToFileURL(path.join(root, 'src', 'utils', 'chat-intent.mjs')).href;
  const { shouldPreferPcTools } = await import(moduleUrl);
  assert.equal(shouldPreferPcTools('Starte Minecraft über NoRisk.'), true);
  assert.equal(shouldPreferPcTools('Kannst du Discord öffnen?'), true);
  assert.equal(shouldPreferPcTools('Öffne bitte den Datei-Explorer.'), true);
  assert.equal(shouldPreferPcTools('Kannst du Chrome starten?'), true);
  assert.equal(shouldPreferPcTools('Run npm test'), true);
  assert.equal(shouldPreferPcTools('Zeige mir offene Fenster.'), true);
  assert.equal(shouldPreferPcTools('Klicke in Chrome auf Einstellungen.'), true);
  assert.equal(shouldPreferPcTools('Tippe „Hallo“ in das Suchfeld.'), true);
  assert.equal(shouldPreferPcTools('Bediene das Fenster von Discord.'), true);
  assert.equal(shouldPreferPcTools('Wie klicke ich in Chrome auf Einstellungen?'), false);
  assert.equal(shouldPreferPcTools('Wie starte ich Minecraft?'), false);
  assert.equal(shouldPreferPcTools('Wie installiere ich Minecraft?'), false);
  assert.equal(shouldPreferPcTools('Was ist OpenCode?'), false);
});


test('fixed intent regression set covers 20 everyday prompt shapes', async () => {
  const moduleUrl = pathToFileURL(path.join(root, 'src', 'utils', 'chat-intent.mjs')).href;
  const { inferChatIntent, shouldPreferPcTools, shouldAutoResearch } = await import(moduleUrl);
  const cases = [
    ['Was ist ein API?', 'explain'],
    ['Erkläre mir Git kurz.', 'explain'],
    ['Minecraft Server', 'explain'],
    ['JavaScript Grundlagen', 'explain'],
    ['Wie funktioniert RAM?', 'explain'],
    ['Warum ist mein Code langsam?', 'explain'],
    ['Was bedeutet HTTP 404?', 'explain'],
    ['Wie erstelle ich eine Website?', 'how_to'],
    ['Installiere Python', 'how_to'],
    ['Baue mir ein kleines Spiel', 'how_to'],
    ['Schreib mir einen Lebenslauf', 'how_to'],
    ['Starte den Editor', 'how_to'],
    ['Gib mir zehn Ideen', 'direct'],
    ['Hallo Tasse', 'direct'],
    ['Danke!', 'direct'],
    ['Finde aktuelle Infos zu Node.js 22', 'direct'],
    ['Erstelle eine To-do-Liste', 'how_to'],
    ['Wie kann ich den PC neu starten?', 'how_to'],
    ['Kannst du Discord öffnen?', 'direct'],
    ['Wie klicke ich auf Speichern?', 'direct'],
  ];
  for (const [message, expected] of cases) assert.equal(inferChatIntent(message), expected, message);
  assert.equal(shouldPreferPcTools('Starte den Editor'), true);
  assert.equal(shouldPreferPcTools('Wie starte ich den Editor?'), false);
  assert.equal(shouldAutoResearch('Hallo'), false);
});


test('standalone greetings receive an instant local response without invoking Ollama', async () => {
  const moduleUrl = pathToFileURL(path.join(root, 'src', 'utils', 'chat-intent.mjs')).href;
  const { getInstantChatReply } = await import(moduleUrl);
  assert.equal(getInstantChatReply('Hi'), 'Hey! Was möchtest du machen?');
  assert.equal(getInstantChatReply('Hallo Tasse'), 'Hey! Was möchtest du machen?');
  assert.equal(getInstantChatReply('Guten Morgen!'), 'Guten Morgen! Was möchtest du machen?');
  assert.equal(getInstantChatReply('Hi, kannst du mir bei Mathe helfen?'), null);
  const chat = fs.readFileSync(path.join(root, 'src', 'views', 'ChatView.jsx'), 'utf8');
  assert.match(chat, /getInstantChatReply\(prompt\)/);
  assert.match(chat, /saveConversation\(\{[\s\S]*messages: stripTransientMessages\(next\)/);
});


test('complex fast-mode prompts automatically request native reasoning while simple chats stay fast', async () => {
  const moduleUrl = pathToFileURL(path.join(root, 'src', 'utils', 'chat-intent.mjs')).href;
  const { shouldUseDeepThinking } = await import(moduleUrl);
  assert.equal(shouldUseDeepThinking('Hi'), false);
  assert.equal(shouldUseDeepThinking('Was ist HTML?'), false);
  assert.equal(shouldUseDeepThinking('Vergleiche React und Vue mit Vor- und Nachteilen.'), true);
  assert.equal(shouldUseDeepThinking('Warum funktioniert mein Code nicht?'), true);
  assert.equal(shouldUseDeepThinking('Erkläre die Architektur Schritt für Schritt.'), true);
  assert.equal(shouldUseDeepThinking('Entwirf eine Architektur für ein Mehrbenutzer-Dashboard und vergleiche zwei Ansätze.'), true);
  assert.equal(shouldUseDeepThinking('Was ist ein Router?'), false);
  assert.equal(shouldUseDeepThinking('Vergleiche zwei Ansätze.', 'think'), false, 'explicit modes already control reasoning');
  const chat = fs.readFileSync(path.join(root, 'src', 'views', 'ChatView.jsx'), 'utf8');
  assert.match(chat, /thinking: mode !== 'fast' \|\| autoThinking/);
  assert.match(chat, /mode: reasoningMode/);
});


test('tentative programming interests stay conversational and do not start coding or web research', async () => {
  const moduleUrl = pathToFileURL(path.join(root, 'src', 'utils', 'chat-intent.mjs')).href;
  const { inferChatIntent, buildChatIntentGuidance, isExploratoryInterest, shouldAutoResearch } = await import(moduleUrl);
  const workflowUrl = pathToFileURL(path.join(root, 'src', 'utils', 'chat-workflows.mjs')).href;
  const { shouldStartCodingTask } = await import(workflowUrl);

  assert.equal(isExploratoryInterest('vielleicht was programmieren'), true);
  assert.equal(inferChatIntent('vielleicht was programmieren'), 'collaborate');
  assert.match(buildChatIntentGuidance('vielleicht was programmieren'), /Erkläre nicht ungefragt den Begriff „Programmieren“/);
  assert.equal(shouldAutoResearch('vielleicht was programmieren'), false);
  assert.equal(shouldStartCodingTask('vielleicht was programmieren', 'fast'), false);
  assert.equal(shouldStartCodingTask('vielleicht was programmieren', 'coding'), false);

  const history = [{ role: 'assistant', content: 'Hey! Was möchtest du machen?' }];
  assert.equal(inferChatIntent('weiß noch nicht', history), 'collaborate');
  assert.equal(inferChatIntent('ein kleines Spiel', history), 'collaborate');
  assert.match(buildChatIntentGuidance('ein kleines Spiel', history), /INTERESSE\/IDEENFINDUNG/);
  assert.equal(inferChatIntent('Was ist Programmieren?'), 'explain');
  assert.equal(shouldStartCodingTask('Programmiere mir ein kleines Spiel', 'fast'), true);
});


test('wellbeing check-in messages are answered locally without invoking Ollama', async () => {
  const moduleUrl = pathToFileURL(path.join(root, 'src', 'utils', 'chat-intent.mjs')).href;
  const { getInstantChatReply, shouldAutoResearch } = await import(moduleUrl);
  const answer = 'Ich habe keine Gefühle, aber ich bin startklar und helfe dir gern. Was liegt an?';
  for (const prompt of ['Wie geht es dir?', "Wie geht's dir?", 'Alles gut bei dir?', 'Was machst du gerade?']) {
    assert.equal(getInstantChatReply(prompt), answer, prompt);
    assert.equal(shouldAutoResearch(prompt), false, prompt);
  }
  const chat = fs.readFileSync(path.join(root, 'src', 'views', 'ChatView.jsx'), 'utf8');
  assert.match(chat, /const instantReply = getInstantChatReply\(prompt\)/);
  assert.match(chat, /if \(instantReply && !imageMode[\s\S]*?return;/);
});

test('simple fast chat uses compact instructions and avoids optional context retrieval', async () => {
  const moduleUrl = pathToFileURL(path.join(root, 'src', 'utils', 'chat-intent.mjs')).href;
  const { isCompactChatRequest, buildCompactChatSystemPrompt } = await import(moduleUrl);
  assert.equal(isCompactChatRequest('Was hältst du davon?'), true);
  assert.ok(buildCompactChatSystemPrompt('Was hältst du davon?').length < 1200);
  assert.match(buildCompactChatSystemPrompt('Was hältst du davon?'), /2–4 klaren Sätzen/);
  assert.match(buildCompactChatSystemPrompt('Was hältst du davon?'), /freundlich/);
  assert.equal(isCompactChatRequest('Erstelle mir ein HTML-Spiel.'), false);
  assert.equal(isCompactChatRequest('Wie funktioniert RAM?', { autoResearch: true }), false);
  assert.equal(isCompactChatRequest('Wie geht es dir?', { mode: 'think' }), false);
  assert.equal(isCompactChatRequest('Was hältst du davon?', { hasWorkspace: true }), false);
  assert.equal(isCompactChatRequest('Was hältst du davon?', { hasAttachments: true }), false);
  assert.equal(isCompactChatRequest('Was hältst du davon?', { pcActionsRequested: true }), false);
});


test('quick replies cover common short small-talk turns without model generation', async () => {
  const moduleUrl = pathToFileURL(path.join(root, 'src', 'utils', 'chat-intent.mjs')).href;
  const { getInstantChatReply } = await import(moduleUrl);
  assert.match(getInstantChatReply("Wie geht's?"), /keine Gefühle/);
  assert.match(getInstantChatReply("Hallo, wie geht's?"), /keine Gefühle/);
  assert.equal(getInstantChatReply('Danke dir!'), 'Gern geschehen!');
  assert.equal(getInstantChatReply('Bist du da?'), 'Ja, ich bin da. Was brauchst du?');
  assert.equal(getInstantChatReply('Was kannst du?'), 'Ich kann Fragen erklären, Texte schreiben, beim Programmieren helfen und – mit deiner Freigabe – lokale Projekte und PC-Aktionen unterstützen.');
  assert.equal(getInstantChatReply('Thanks!'), "You're welcome!");
  assert.equal(getInstantChatReply('Hi, kannst du Firefox öffnen?'), null);
});

test('stable definitions remain local and compact; current facts and explicit research still use lookup', async () => {
  const moduleUrl = pathToFileURL(path.join(root, 'src', 'utils', 'chat-intent.mjs')).href;
  const { shouldAutoResearch, isCompactChatRequest } = await import(moduleUrl);
  for (const prompt of ['Was ist HTML?', 'Was ist eine API?', 'Wie funktioniert RAM?', 'JavaScript Grundlagen']) {
    assert.equal(shouldAutoResearch(prompt), false, prompt);
    assert.equal(isCompactChatRequest(prompt), true, prompt);
  }
  assert.equal(shouldAutoResearch('Finde aktuelle Infos zu Node.js 22'), true);
  assert.equal(shouldAutoResearch('Recherchiere die neuesten Ollama-Versionen mit Quellen'), true);
  assert.equal(shouldAutoResearch('Wie installiere ich Python?'), true);
});


test('stable beginner FAQs are answered locally without an Ollama request', async () => {
  const moduleUrl = pathToFileURL(path.join(root, 'src', 'utils', 'chat-intent.mjs')).href;
  const { getInstantChatReply } = await import(moduleUrl);
  const cases = [
    ['Was ist HTML?', /Auszeichnungssprache/],
    ['Was ist CSS?', /Aussehen einer Webseite/],
    ['Was ist JavaScript?', /Programmiersprache/],
    ['Was ist eine API?', /Schnittstelle/],
    ['Was ist RAM?', /Arbeitsspeicher/],
    ['Was ist Git?', /Versionsverwaltungssystem/],
    ['Was ist ein Browser?', /Webseiten/],
  ];
  for (const [prompt, expected] of cases) assert.match(getInstantChatReply(prompt), expected, prompt);
  assert.equal(getInstantChatReply('Was ist HTML und CSS?'), null, 'combined questions still go to the model');
  assert.equal(getInstantChatReply('Was ist die neueste HTML-Version?'), null, 'volatile facts are not answered from static templates');
});

 
test('English questions and creation requests keep their correct intent', async () => {
  const moduleUrl = pathToFileURL(path.join(root, 'src', 'utils', 'chat-intent.mjs')).href;
  const { inferChatIntent, shouldUseDeepThinking } = await import(moduleUrl);
  assert.equal(inferChatIntent('What is an API?'), 'explain');
  assert.equal(inferChatIntent('How does Git work?'), 'explain');
  assert.equal(inferChatIntent('Build a small website'), 'how_to');
  assert.equal(shouldUseDeepThinking('What does `Array.map()` do?'), true);
  assert.equal(shouldUseDeepThinking('Why does this code return undefined?'), true);
});

 
test('English how-to questions are not mistaken for simple explanations', async () => {
  const moduleUrl = pathToFileURL(path.join(root, 'src', 'utils', 'chat-intent.mjs')).href;
  const { inferChatIntent, buildChatIntentGuidance } = await import(moduleUrl);
  assert.equal(inferChatIntent('How do computers work?'), 'explain');
  assert.equal(inferChatIntent('How do I build a small website?'), 'how_to');
  assert.match(buildChatIntentGuidance('Build a small website'), /Erledige den Auftrag direkt/);
});

 
test('explicit how-do-I questions route to actionable explanations', async () => {
  const moduleUrl = pathToFileURL(path.join(root, 'src', 'utils', 'chat-intent.mjs')).href;
  const { inferChatIntent } = await import(moduleUrl);
  assert.equal(inferChatIntent('How do I fix this code?'), 'how_to');
  assert.equal(inferChatIntent('How can I set up Python?'), 'how_to');
  assert.equal(inferChatIntent('Wie kann ich Git installieren?'), 'how_to');
  assert.equal(inferChatIntent('How do computers work?'), 'explain');
});

 
test('compact responses preserve requested list counts and step formatting', async () => {
  const moduleUrl = pathToFileURL(path.join(root, 'src', 'utils', 'chat-intent.mjs')).href;
  const { buildCompactChatSystemPrompt } = await import(moduleUrl);
  const listPrompt = buildCompactChatSystemPrompt('Gib mir 8 Ideen für ein kleines Spiel.');
  assert.match(listPrompt, /genau 8 Punkten/);
  const stepsPrompt = buildCompactChatSystemPrompt('Nenne kurz die Schritte für ein Backup.');
  assert.match(stepsPrompt, /nummerierte Liste/);
});
 
test('English one-shot creation requests stay local while current how-to queries can research', async () => {
  const moduleUrl = pathToFileURL(path.join(root, 'src', 'utils', 'chat-intent.mjs')).href;
  const { shouldAutoResearch } = await import(moduleUrl);
  assert.equal(shouldAutoResearch('Build a small website'), false);
  assert.equal(shouldAutoResearch('How do I install Python?'), true);
});

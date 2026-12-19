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
  assert.match(chat, /buildChatIntentGuidance\(prompt\)/);
  assert.match(chat, /systemPrompt\(mode, savedMemory, buildChatIntentGuidance\(prompt\)\)/);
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

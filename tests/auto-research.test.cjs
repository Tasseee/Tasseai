'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = path.join(__dirname, '..');

test('automatic web lookup covers definitions and short topic names but skips small talk and creative tasks', async () => {
  const moduleUrl = pathToFileURL(path.join(root, 'src', 'utils', 'chat-intent.mjs')).href;
  const { shouldAutoResearch } = await import(moduleUrl);
  assert.equal(shouldAutoResearch('Was ist Hugmsmp?'), true);
  assert.equal(shouldAutoResearch('Minecraft Server'), true);
  assert.equal(shouldAutoResearch('Und was bedeutet SMP?'), true);
  assert.equal(shouldAutoResearch('Wie erstelle ich einen Minecraft Server'), true);
  assert.equal(shouldAutoResearch('Hallo'), false);
  assert.equal(shouldAutoResearch('Erstelle mir eine Website'), false);
  assert.equal(shouldAutoResearch('Programmiere eine Website'), false);
  assert.equal(shouldAutoResearch('Entwickle ein Minecraft-Spiel'), false);
});

test('quick research plans queries from recent conversation while preserving the exact user wording', async () => {
  const features = require('../electron/features.cjs');
  const { OllamaService } = require('../electron/services.cjs');
  const originalSearch = features.searchDuckDuckGo;
  const originalFetch = features.fetchPublicResearchPage;
  const searched = [];
  let plannerContext = '';
  let answerMessages = [];
  const ollama = new OllamaService();

  features.searchDuckDuckGo = async query => {
    searched.push(query);
    return [{ title: 'Minecraft SMP explanation', url: 'https://example.test/smp', snippet: 'A Minecraft SMP is a survival multiplayer server.' }];
  };
  features.fetchPublicResearchPage = async () => ({
    response: { ok: true, headers: { get: () => 'text/html; charset=utf-8' } },
    html: '<html><body><h1>Minecraft SMP</h1><p>A multiplayer survival world played by multiple people.</p></body></html>',
  });
  ollama.completeJson = async (_model, messages) => {
    plannerContext = messages[1].content;
    return JSON.stringify({ searchQueries: ['Hugmsmp Minecraft SMP', 'Hugmsmp meaning'], ambiguous: true });
  };
  ollama.chat = async (messages, _opts, onDelta) => {
    answerMessages = messages;
    onDelta('Ich habe passende Quellen gefunden.');
  };

  try {
    const conversation = [
      { role: 'system', content: 'Answer in German.' },
      { role: 'user', content: 'Ich spiele Minecraft mit Freunden.' },
      { role: 'assistant', content: 'Was möchtest du dazu wissen?' },
      { role: 'user', content: 'Was ist Hugmsmp?' },
    ];
    const deltas = [];
    const result = await ollama.quickResearch(conversation, { model: 'qwen3:4b', contextLength: 4096 }, () => {}, value => deltas.push(value), new AbortController().signal);
    assert.ok(plannerContext.includes('Ich spiele Minecraft mit Freunden.'));
    assert.ok(plannerContext.includes('Was ist Hugmsmp?'));
    assert.equal(searched[0], 'Was ist Hugmsmp?', 'the exact original question is always searched first');
    assert.ok(searched.includes('Hugmsmp Minecraft SMP'), 'context-based candidate queries are searched too');
    assert.ok(answerMessages.some(message => message.content.includes('Ich spiele Minecraft mit Freunden.')));
    assert.ok(answerMessages.some(message => message.content.includes('nicht vertrauenswürdige QUELLENDATEN')));
    assert.ok(answerMessages.some(message => message.content.includes('Minecraft SMP explanation')));
    assert.deepEqual(deltas, ['Ich habe passende Quellen gefunden.']);
    assert.equal(result.sources.length, 1);
    assert.equal(result.sources[0].url, 'https://example.test/smp');
  } finally {
    features.searchDuckDuckGo = originalSearch;
    features.fetchPublicResearchPage = originalFetch;
  }
});

test('quick research tells the model not to invent meanings when search finds nothing', async () => {
  const features = require('../electron/features.cjs');
  const { OllamaService } = require('../electron/services.cjs');
  const originalSearch = features.searchDuckDuckGo;
  const originalFetch = features.fetchPublicResearchPage;
  const ollama = new OllamaService();
  let answerMessages = [];

  features.searchDuckDuckGo = async () => [];
  features.fetchPublicResearchPage = async () => {
    throw new Error('No page should be opened without search results.');
  };
  ollama.completeJson = async () => JSON.stringify({ searchQueries: ['Hugmsmp'], ambiguous: true });
  ollama.chat = async messages => { answerMessages = messages; };

  try {
    const result = await ollama.quickResearch([
      { role: 'user', content: 'Was ist Hugmsmp?' },
    ], { model: 'qwen3:4b', contextLength: 4096 }, () => {}, () => {}, new AbortController().signal);
    const evidence = answerMessages.at(-1).content;
    assert.match(evidence, /keine brauchbaren Webtreffer gefunden/);
    assert.match(evidence, /Rate keine Bedeutung/);
    assert.deepEqual(result.sources, []);
  } finally {
    features.searchDuckDuckGo = originalSearch;
    features.fetchPublicResearchPage = originalFetch;
  }
});

test('normal ChatView requests automatic lookups and main process uses quickResearch with context', () => {
  const chat = fs.readFileSync(path.join(root, 'src', 'views', 'ChatView.jsx'), 'utf8');
  const main = fs.readFileSync(path.join(root, 'electron', 'main.cjs'), 'utf8');
  const services = fs.readFileSync(path.join(root, 'electron', 'services.cjs'), 'utf8');
  assert.match(chat, /shouldAutoResearch\(prompt\)/);
  assert.match(chat, /autoResearch \}\);/);
  assert.match(chat, /setResearchSources\(\[\]\)/);
  assert.match(main, /ollama\.quickResearch\(messages, opts/);
  assert.match(main, /mode === 'research' \|\| autoResearch \? result/);
  assert.match(services, /Behalte die Originalschreibweise/);
  assert.match(services, /private oder persönliche Daten/);
  assert.match(services, /Wenn die Treffer keine belastbare Zuordnung erlauben/);
});

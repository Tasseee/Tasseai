'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = path.join(__dirname, '..');

test('automatic web lookup prioritizes current facts, explicit setup and sources over stable everyday questions', async () => {
  const moduleUrl = pathToFileURL(path.join(root, 'src', 'utils', 'chat-intent.mjs')).href;
  const { shouldAutoResearch, isCompactChatRequest } = await import(moduleUrl);
  assert.equal(shouldAutoResearch('Was ist HTML?'), false);
  assert.equal(shouldAutoResearch('Minecraft Server'), false);
  assert.equal(shouldAutoResearch('Und was bedeutet SMP?'), false);
  assert.equal(isCompactChatRequest('Was ist HTML?'), true);
  assert.equal(shouldAutoResearch('Wie erstelle ich einen Minecraft Server'), true);
  assert.equal(shouldAutoResearch('Finde aktuelle Informationen zu Ollama'), true);
  assert.equal(shouldAutoResearch('Recherchiere Ollama mit Quellen'), true);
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
  assert.match(chat, /shouldAutoResearch\(prompt, messages\)/);
  assert.match(chat, /autoResearch, pcActionsRequested \}\);/);
  assert.match(chat, /setResearchSources\(\[\]\)/);
  assert.match(main, /ollama\.quickResearch\(messages, opts/);
  assert.match(main, /Array\.isArray\(result\?\.sources\)/);
  assert.match(main, /selectPcActionHandler\(pcActionsRequested, executeDesktopTool\)/);
  assert.match(main, /ollama\.chatWithTools\(messages, opts, onDelta, onProgress, controller\.signal, desktopActionHandler\)/);
  assert.match(services, /Behalte die Originalschreibweise/);
  assert.match(services, /private oder persönliche Daten/);
  assert.match(services, /Wenn die Treffer keine belastbare Zuordnung erlauben/);
});


test('normal chat uses Ollama native web tools in a bounded search-fetch-answer cycle', async () => {
  const features = require('../electron/features.cjs');
  const { OllamaService } = require('../electron/services.cjs');
  const originalFetch = global.fetch;
  const originalSearch = features.searchDuckDuckGo;
  const originalPage = features.fetchPublicResearchPage;
  const requests = [];
  let requestIndex = 0;
  let searchedQuery = '';
  let fetchedUrl = '';
  global.fetch = async (url, options) => {
    assert.equal(url, 'http://127.0.0.1:11434/api/chat');
    const body = JSON.parse(options.body);
    requests.push(body);
    const responses = [
      [
        { message: { content: 'Ich prüfe das kurz. ' }, done: false },
        { message: { tool_calls: [{ id: 'search-1', type: 'function', function: { name: 'web_search', arguments: { query: 'Ollama native tool use' } } }] }, done: true },
      ],
      [
        { message: { tool_calls: [{ id: 'fetch-1', type: 'function', function: { name: 'web_fetch', arguments: { url: 'https://example.test/ollama-tools' } } }] }, done: true },
      ],
      [
        { message: { content: 'Ollama unterstützt native Werkzeugaufrufe [1](https://example.test/ollama-tools).' }, done: true },
      ],
    ];
    const items = responses[requestIndex++];
    assert.ok(items, 'only three model turns should be needed');
    return new Response(items.map(item => JSON.stringify(item)).join('\n') + '\n', {
      headers: { 'content-type': 'application/x-ndjson' },
    });
  };
  features.searchDuckDuckGo = async query => {
    searchedQuery = query;
    return [{ title: 'Ollama tools', url: 'https://example.test/ollama-tools', snippet: 'Native tool calling in the local chat API.' }];
  };
  features.fetchPublicResearchPage = async url => {
    fetchedUrl = url;
    return {
      response: { ok: true, headers: { get: () => 'text/html; charset=utf-8' } },
      html: '<html><head><title>Ollama Tool Docs</title></head><body><h1>Native tools</h1><p>Models can request functions and receive tool results.</p></body></html>',
    };
  };

  try {
    const ollama = new OllamaService();
    const deltas = [];
    const progress = [];
    const result = await ollama.chatWithTools([
      { role: 'system', content: 'Antworte auf Deutsch.' },
      { role: 'user', content: 'Wie funktioniert Ollamas Tool-Aufruf?' },
    ], { model: 'qwen3:4b', mode: 'think', contextLength: 8192, thinking: true }, value => deltas.push(value), value => progress.push(value), new AbortController().signal);

    assert.equal(searchedQuery, 'Ollama native tool use');
    assert.equal(fetchedUrl, 'https://example.test/ollama-tools');
    assert.equal(requestIndex, 3);
    assert.ok(requests[0].tools.some(item => item.function?.name === 'web_search'));
    assert.ok(requests[0].tools.some(item => item.function?.name === 'web_fetch'));
    assert.ok(requests[1].messages.some(item => item.role === 'tool' && item.tool_name === 'web_search' && item.content.includes('Ollama tools')));
    assert.ok(requests[2].messages.some(item => item.role === 'tool' && item.tool_name === 'web_fetch' && item.content.includes('Models can request functions')));
    assert.ok(requests[0].messages[0].content.includes('nicht vertrauenswürdige QUELLENDATEN'));
    assert.deepEqual(deltas, ['Ollama unterstützt native Werkzeugaufrufe [1](https://example.test/ollama-tools).'], 'tool-planning text stays hidden until the final answer is ready');
    assert.equal(result.sources.length, 1);
    assert.equal(result.sources[0].title, 'Ollama Tool Docs');
    assert.ok(progress.some(item => item.stage === 'tool' && /suche/i.test(item.message)));
    assert.ok(progress.some(item => item.stage === 'tool' && /öffentliche Webseite/i.test(item.message)));
  } finally {
    global.fetch = originalFetch;
    features.searchDuckDuckGo = originalSearch;
    features.fetchPublicResearchPage = originalPage;
  }
});

test('native web tool chat falls back to ordinary streaming when the selected local model lacks tool support', async () => {
  const { OllamaService } = require('../electron/services.cjs');
  const originalFetch = global.fetch;
  const bodies = [];
  let call = 0;
  global.fetch = async (_url, options) => {
    bodies.push(JSON.parse(options.body));
    call += 1;
    if (call === 1) return new Response(JSON.stringify({ error: 'model does not support tools' }), { status: 400 });
    return new Response(JSON.stringify({ message: { content: 'Direkte Antwort ohne Webwerkzeuge.' }, done: true }) + '\n', {
      headers: { 'content-type': 'application/x-ndjson' },
    });
  };
  try {
    const ollama = new OllamaService();
    const deltas = [];
    const progress = [];
    await ollama.chatWithTools([{ role: 'user', content: 'Hallo' }], { model: 'custom:latest', mode: 'fast' }, value => deltas.push(value), value => progress.push(value));
    assert.equal(bodies.length, 2);
    assert.ok(Array.isArray(bodies[0].tools));
    assert.equal(bodies[1].tools, undefined);
    assert.deepEqual(deltas, ['Direkte Antwort ohne Webwerkzeuge.']);
    assert.ok(progress.some(item => item.stage === 'warning'));
  } finally {
    global.fetch = originalFetch;
  }
});

test('native web tools reject private credentials in search terms and private page addresses', async () => {
  const features = require('../electron/features.cjs');
  const { OllamaService } = require('../electron/services.cjs');
  const originalFetch = global.fetch;
  const originalSearch = features.searchDuckDuckGo;
  let searchCalls = 0;
  let round = 0;
  global.fetch = async (url, options) => {
    assert.equal(url, 'http://127.0.0.1:11434/api/chat', 'private page URLs must never reach fetch');
    const body = JSON.parse(options.body);
    if (round++ === 0) {
      return new Response(JSON.stringify({ message: { tool_calls: [{ id: 'private-search', function: { name: 'web_search', arguments: { query: 'my password: abc123' } } }] }, done: true }) + '\n');
    }
    if (round === 2) {
      return new Response(JSON.stringify({ message: { tool_calls: [{ id: 'private-fetch', function: { name: 'web_fetch', arguments: { url: 'http://127.0.0.1/private' } } }] }, done: true }) + '\n');
    }
    return new Response(JSON.stringify({ message: { content: 'Private Suchanfragen und lokale URLs wurden blockiert.' }, done: true }) + '\n');
  };
  features.searchDuckDuckGo = async () => { searchCalls += 1; return []; };
  try {
    const ollama = new OllamaService();
    await ollama.chatWithTools([{ role: 'user', content: 'Bitte suche ein geheimes Passwort.' }], { model: 'qwen3:4b', mode: 'think', thinking: true });
    assert.equal(searchCalls, 0);
    assert.equal(round, 3, 'beide abgewiesenen Werkzeugaufrufe müssen in einer finalen Antwort enden');
  } finally {
    global.fetch = originalFetch;
    features.searchDuckDuckGo = originalSearch;
  }
});

test('normal chat exposes approval-gated NoRisk and Minecraft preparation actions only when a handler is supplied', async () => {
  const { OllamaService } = require('../electron/services.cjs');
  const originalFetch = global.fetch;
  const requests = [];
  let round = 0;
  global.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    requests.push(body);
    if (round++ === 0) {
      return new Response(JSON.stringify({
        message: { tool_calls: [{
          id: 'minecraft-prepare-1',
          type: 'function',
          function: { name: 'minecraft_prepare_join', arguments: {} },
        }] },
        done: true,
      }) + '\n', { headers: { 'content-type': 'application/x-ndjson' } });
    }
    return new Response(JSON.stringify({
      message: { content: 'NoRisk wurde geöffnet. HugoSMP.net liegt in der Zwischenablage; der Serverbeitritt ist noch manuell nötig.' },
      done: true,
    }) + '\n', { headers: { 'content-type': 'application/x-ndjson' } });
  };
  const actions = [];
  try {
    const ollama = new OllamaService();
    const result = await ollama.chatWithTools(
      [{ role: 'system', content: 'Antworte auf Deutsch.' }, { role: 'user', content: 'Starte Minecraft über NoRisk und bereite HugoSMP vor.' }],
      { model: 'qwen3:4b', mode: 'fast', contextLength: 4096 },
      () => {},
      () => {},
      new AbortController().signal,
      async (name, args) => {
        actions.push({ name, args });
        return { launched: true, copiedToClipboard: true, serverAddress: 'HugoSMP.net', joined: false };
      },
    );
    assert.equal(actions.length, 1);
    assert.equal(actions[0].name, 'minecraft_prepare_join');
    assert.deepEqual(actions[0].args, {});
    assert.ok(requests[0].tools.some(item => item.function?.name === 'minecraft_prepare_join'));
    assert.ok(requests[0].tools.some(item => item.function?.name === 'desktop_launch_app'));
    assert.ok(requests[1].messages.some(item => item.role === 'tool' && item.tool_name === 'minecraft_prepare_join' && item.content.includes('"joined":false')));
    assert.equal(result.actions.length, 1);
    assert.equal(result.actions[0].result.serverAddress, 'HugoSMP.net');
    assert.equal(requests.length, 2);
  } finally {
    global.fetch = originalFetch;
  }
});

test('normal chat offers a generic PC command tool and returns the execution result to the local model', async () => {
  const { OllamaService } = require('../electron/services.cjs');
  const originalFetch = global.fetch;
  const requests = [];
  let round = 0;
  global.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    requests.push(body);
    if (round++ === 0) {
      return new Response(JSON.stringify({
        message: { tool_calls: [{
          id: 'pc-run-1',
          type: 'function',
          function: { name: 'pc_run_command', arguments: { command: 'npm run build', timeout_seconds: 90 } },
        }] },
        done: true,
      }) + '\n', { headers: { 'content-type': 'application/x-ndjson' } });
    }
    return new Response(JSON.stringify({
      message: { content: 'Der Befehl wurde mit Exit-Code 0 abgeschlossen.' },
      done: true,
    }) + '\n', { headers: { 'content-type': 'application/x-ndjson' } });
  };
  const actions = [];
  try {
    const ollama = new OllamaService();
    const result = await ollama.chatWithTools(
      [{ role: 'system', content: 'Antworte auf Deutsch.' }, { role: 'user', content: 'Führe npm run build auf meinem PC aus.' }],
      { model: 'qwen3:4b', mode: 'fast', contextLength: 4096 },
      () => {},
      () => {},
      new AbortController().signal,
      async (name, args) => {
        actions.push({ name, args });
        return { exitCode: 0, stdout: 'renderer built', stderr: '', timedOut: false };
      },
    );
    assert.equal(actions.length, 1);
    assert.equal(actions[0].name, 'pc_run_command');
    assert.deepEqual(actions[0].args, { command: 'npm run build', timeout_seconds: 90 });
    assert.ok(requests[0].tools.some(item => item.function?.name === 'pc_select_working_folder'));
    assert.ok(requests[0].tools.some(item => item.function?.name === 'pc_run_command'));
    assert.ok(requests[0].tools.some(item => item.function?.name === 'pc_desktop_list_windows'));
    assert.ok(requests[0].tools.some(item => item.function?.name === 'pc_desktop_inspect_window'));
    assert.ok(requests[0].tools.some(item => item.function?.name === 'pc_desktop_click'));
    assert.ok(requests[0].tools.some(item => item.function?.name === 'pc_desktop_type_text'));
    assert.ok(requests[1].messages.some(item => item.role === 'tool' && item.tool_name === 'pc_run_command' && item.content.includes('"exitCode":0')));
    assert.equal(result.actions.length, 1);
    assert.equal(result.actions[0].result.stdout, 'renderer built');
  } finally {
    global.fetch = originalFetch;
  }
});


test('ordinary chat uses direct streaming; research and explicit PC actions keep their tool-aware routes', () => {
  const main = fs.readFileSync(path.join(root, 'electron', 'main.cjs'), 'utf8');
  const start = main.indexOf('const operation = pcActionsRequested');
  assert.notEqual(start, -1, 'chat operation dispatcher must exist');
  const route = main.slice(start, start + 900);
  assert.ok(route.includes('pcActionsRequested'));
  assert.ok(route.includes('ollama.chatWithTools'));
  assert.ok(route.includes("mode === 'research'"));
  assert.ok(route.includes('ollama.deepResearch'));
  assert.ok(route.includes('autoResearch'));
  assert.ok(route.includes('ollama.quickResearch'));
  assert.ok(route.includes(': ollama.chat(messages, opts, onDelta, controller.signal)'));
  assert.ok(!route.includes(': ollama.chatWithTools(messages, opts, onDelta, onProgress, controller.signal, desktopActionHandler);'));
});

test('global memory and project retrieval start together so the model can receive its prompt sooner', () => {
  const chat = fs.readFileSync(path.join(root, 'src', 'views', 'ChatView.jsx'), 'utf8').replace(/\r\n/g, '\n');
  assert.match(chat, /const savedMemoryPromise = compactRequest\s*\? Promise\.resolve\(\[\]\)\s*: window\.tasse\.listMemory\('global'\)/);
  assert.match(chat, /Promise\.all\(\[\s*savedMemoryPromise,/);
  assert.match(chat, /} else if \(!compactRequest\) \{/);
  assert.match(chat, /const memoryLines = compactRequest \? \[\] : \[/);
  assert.ok(chat.includes('window.tasse.searchWorkspace(chatWorkspace.id'));
});

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

test('all main views stay mounted so navigation does not discard editor or media jobs', () => {
  const app = read('src/App.jsx');
  const pages = [
    ['chat', 'ChatView'],
    ['coding', 'CodingView'],
    ['clips', 'ClipStudioView'],
    ['settings', 'SettingsView'],
  ];
  for (const [page, component] of pages) {
    assert.ok(app.includes("display: page === '" + page + "' ? 'contents' : 'none'"));
    assert.ok(app.includes('<ErrorBoundary><' + component));
  }
  assert.doesNotMatch(app, /page === 'coding' \? <CodingView/);
  assert.doesNotMatch(app, /page === 'clips' \? <ClipStudioView/);
  assert.doesNotMatch(app, /page === 'settings' \? <SettingsView/);
});

test('the last selected workspace page is restored safely on the next launch', () => {
  const app = read('src/App.jsx');
  assert.match(app, /function getInitialPage\(\)/);
  assert.match(app, /NAV_ITEMS\.some\(item => item\.id === saved\)/);
  assert.match(app, /localStorage\.getItem\('tasse\.lastPage'\)/);
  assert.match(app, /localStorage\.setItem\('tasse\.lastPage', page\)/);
});

test('unsent chat and coding prompts are persisted locally and restored', () => {
  const chat = read('src/views/ChatView.jsx');
  const coding = read('src/views/CodingView.jsx');
  assert.match(chat, /CHAT_DRAFT_KEY = 'tasse\.chatDraft\.v1'/);
  assert.match(chat, /useState\(loadChatDraft\)/);
  assert.match(chat, /localStorage\.removeItem\(CHAT_DRAFT_KEY\)/);
  assert.match(coding, /CODING_DRAFT_KEY = 'tasse\.codingDraft\.v1'/);
  assert.match(coding, /loadCodingDraft\('task', 20000\)/);
  assert.match(coding, /loadCodingDraft\('debugDetails', 12000\)/);
  assert.match(coding, /localStorage\.setItem\(CODING_DRAFT_KEY/);
});

test('each main view has a recoverable render-error fallback', () => {
  const app = read('src/App.jsx');
  const boundary = read('src/components/ErrorBoundary.jsx');
  assert.equal((app.match(/<ErrorBoundary>/g) || []).length, 4);
  assert.match(boundary, /getDerivedStateFromError/);
  assert.match(boundary, /componentDidCatch/);
  assert.match(boundary, /Ansicht erneut laden/);
  assert.match(boundary, /role="alert"/);
  assert.match(read('src/styles.css'), /\.page-crash/);
});

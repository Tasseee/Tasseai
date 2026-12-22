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
    ['work', 'WorkAssistantView'],
    ['coding', 'CodingView'],
    ['clips', 'ClipStudioView'],
    ['settings', 'SettingsView'],
    ['artifacts', 'ArtifactsView'],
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
  const state = read('src/utils/app-state.mjs');
  assert.match(state, /validPageIds\.includes\(saved\)/);
  assert.match(state, /storage\?\.getItem\('tasse\.lastPage'\)/);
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
  assert.equal((app.match(/<ErrorBoundary>/g) || []).length, 7);
  assert.match(app, /page === 'images'/);
  assert.match(app, /<ImageStudioView/);
  assert.match(boundary, /getDerivedStateFromError/);
  assert.match(boundary, /componentDidCatch/);
  assert.match(boundary, /Ansicht erneut laden/);
  assert.match(boundary, /role="alert"/);
  assert.match(read('src/styles.css'), /\.page-crash/);
});


test('startup tolerates unavailable local storage and health polling cannot overlap', () => {
  const app = read('src/App.jsx');
  const state = read('src/utils/app-state.mjs');
  assert.match(app, /getBrowserStorage\(\)/);
  assert.match(app, /healthCheckInFlight\.current/);
  assert.match(app, /window\.addEventListener\('focus', refreshOnFocus\)/);
  assert.match(app, /15000/);
  assert.match(state, /catch \{\s*return true;\s*\}/);
  assert.match(app, /className="sidebar-local-card"/);
  assert.match(app, /onClick=\{\(\) => setPage\('settings'\)\}/);
});

test('first-run checks ignore stale async results after the wizard closes', () => {
  const wizard = read('src/components/FirstRunWizard.jsx');
  assert.match(wizard, /mountedRef = useRef\(false\)/);
  assert.match(wizard, /refreshSequenceRef/);
  assert.match(wizard, /requestId !== refreshSequenceRef\.current/);
  assert.match(wizard, /mountedRef\.current = false/);
});


test('user-facing navigation keeps one unified chat instead of separate code and clip pages', () => {
  const app = read('src/App.jsx');
  const nav = app.slice(app.indexOf('const NAV_ITEMS = ['), app.indexOf('];', app.indexOf('const NAV_ITEMS = [')) + 2);
  assert.match(nav, /id: 'chat'/);
  assert.match(nav, /id: 'settings'/);
  assert.doesNotMatch(nav, /id: 'coding'/);
  assert.doesNotMatch(nav, /id: 'clips'/);
  // Hidden views stay mounted for setup and existing media-job cleanup, but are no longer navigation destinations.
  assert.match(app, /<ErrorBoundary><CodingView/);
  assert.match(app, /<ErrorBoundary><ClipStudioView/);
});

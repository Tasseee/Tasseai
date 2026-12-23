'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');

test('Clip Studio opens in a guided beginner view with three vertical clips preselected', () => {
  const view = fs.readFileSync(path.join(root, 'src', 'views', 'ClipStudioView.jsx'), 'utf8');
  assert.match(view, /const \[simpleMode, setSimpleMode\] = useState\(true\)/);
  assert.match(view, /const \[clipCount, setClipCount\] = useState\(String\(AUTO_TIKTOK_CLIP_COUNT\)\)/);
  assert.match(view, /AUTO_TIKTOK_CLIP_COUNT, resolveClipCount/);
  assert.match(view, /const \[format, setFormat\] = useState\('vertical'\)/);
  assert.match(view, /Schritt 1 · Video auswählen/);
  assert.match(view, /Schritt 2 · Highlights finden/);
  assert.match(view, /Highlights für mich finden/);
  assert.match(view, /!simpleMode && <div className="clip-options">/);
  assert.match(view, /!simpleMode && <div className="clip-enhanced-options">/);
  assert.match(view, /Status prüfen/);
  assert.match(view, /beim Start über Start-TasseAI\.cmd automatisch ein/);
});

test('Coding Studio opens in simple mode with task starters and hides the file explorer by default', () => {
  const view = fs.readFileSync(path.join(root, 'src', 'views', 'CodingView.jsx'), 'utf8');
  assert.match(view, /const \[simpleMode, setSimpleMode\] = useState\(true\)/);
  assert.match(view, /Eine Website erstellen/);
  assert.match(view, /Einen Fehler beheben/);
  assert.match(view, /Mein Spiel verbessern/);
  assert.match(view, /Eine neue Funktion einbauen/);
  assert.match(view, /!simpleMode && <div className="coding-grid">/);
  assert.match(view, /!simpleMode && <div className="workspace-feature-bar">|workspace && !simpleMode && <div className="workspace-feature-bar">/);
  assert.match(view, /Für mich erledigen/);
  assert.match(view, /Änderung übernehmen/);
  assert.match(view, /Expertenansicht/);
});

test('Chat offers defensive security, explicit PC tools, voice conversation and accessible motion modes', () => {
  const chat = fs.readFileSync(path.join(root, 'src', 'views', 'ChatView.jsx'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'src', 'App.jsx'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'src', 'styles.css'), 'utf8');
  assert.match(chat, /id: 'security', label: 'Cyber & OPSEC'/);
  assert.match(chat, /PC-Modus an/);
  assert.match(chat, /pcActionsRequested = pcMode \|\| shouldPreferPcTools/);
  assert.match(chat, /Sprachgespräch/);
  assert.match(chat, /getVoices\(\)/);
  assert.match(css, /@property --accent/);
  assert.match(css, /data-mode='coding'/);
  assert.match(css, /conic-gradient\(from var\(--ang\)/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(app, /onPointerMove=/);
});

test('Coding Studio exposes bounded long-running work and opt-in test/build automation', () => {
  const view = fs.readFileSync(path.join(root, 'src', 'views', 'CodingView.jsx'), 'utf8');
  assert.match(view, /value="1000">1\.000 · Maximum/);
  assert.match(view, /value="7200000">2 Stunden · Maximum/);
  assert.match(view, /Tests und Builds automatisch ausführen/);
  assert.match(view, /tasse\.autoRunChecks/);
  assert.match(view, /keine Sandbox/);
  assert.match(view, /nicht unfreigegebene Vorschläge/);
});

test('Chat is the single user-facing workspace for clips and coding', () => {
  const chat = fs.readFileSync(path.join(root, 'src', 'views', 'ChatView.jsx'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'src', 'App.jsx'), 'utf8');
  assert.match(chat, /Du hast ein Video/);
  assert.match(chat, /Mach 8 TikToks daraus/);
  assert.match(chat, /parseRequestedClipCount/);
  assert.match(chat, /Du möchtest etwas programmieren/);
  assert.match(chat, /Neue Projekte legt Tasse AI automatisch/);
  assert.match(chat, /shouldAutoCreateWorkspace/);
  assert.match(chat, /Datei importieren/);
  assert.match(app, /label: 'Chat'/);
  assert.match(app, /label: 'Einstellungen'/);
  assert.doesNotMatch(app, /label: 'Code-Hilfe'/);
  assert.doesNotMatch(app, /label: 'Video-Clips'/);
  assert.match(chat, /onClick=\{onOpenClips\}/);
  assert.match(chat, /Coding-Modus aktivieren/);
  assert.match(chat, /setMode\('coding'\)/);
  assert.match(chat, /Clip-Editor öffnen/);
});


test('Chat-Composer bleibt kompakt, importiert generische Dateien und scrollt die Nachrichten separat', () => {
  const chat = fs.readFileSync(path.join(root, 'src', 'views', 'ChatView.jsx'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'src', 'styles.css'), 'utf8');
  const main = fs.readFileSync(path.join(root, 'electron', 'main.cjs'), 'utf8');
  assert.ok(chat.includes('onClick={importChatFiles}'));
  assert.ok(chat.includes('pickChatFiles'));
  assert.ok(css.includes('.chat-scroll { flex:1 1 0;'));
  assert.ok(css.includes('.composer { flex:0 0 auto;'));
  assert.ok(main.includes('tasse:workspace:create-default'));
  assert.ok(main.includes('Tasse AI Projekte'));
});

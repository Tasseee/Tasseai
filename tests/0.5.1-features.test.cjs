'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

test('first-run setup wizard checks Ollama, models, clip tools and hardware', () => {
  const app = read('src/App.jsx');
  const wizard = read('src/components/FirstRunWizard.jsx');
  const appState = read('src/utils/app-state.mjs');
  assert.match(app, /FirstRunWizard/);
  assert.match(appState, /tasse\.setup\.v051/);
  assert.match(wizard, /window\.tasse\.clipStatus\(\)/);
  assert.match(wizard, /window\.tasse\.hardware\(\)/);
  assert.match(wizard, /health\?\.models/);
  assert.match(wizard, /Video-Werkzeuge in Einstellungen/);
  assert.match(wizard, /Modell einrichten/);
});

test('clip editor exposes timing, title, caption and hashtag changes to the export pipeline', () => {
  const view = read('src/views/ClipStudioView.jsx');
  const service = read('electron/clip-studio.cjs');
  assert.match(view, /Clip bearbeiten/);
  assert.match(view, /Start \(Sekunden\)/);
  assert.match(view, /Ende \(Sekunden\)/);
  assert.match(view, /Beschreibung/);
  assert.match(view, /Hashtags/);
  assert.match(view, /edits: candidateEdits/);
  assert.match(service, /applyCandidateEdit\(candidate, edits\[candidate\.id\]/);
});

test('coding templates create reviewable proposals and skip existing project files', () => {
  const view = read('src/views/CodingView.jsx');
  assert.match(view, /const PROJECT_TEMPLATES = \[/);
  for (const name of ['Website', 'Mini-Spiel', 'Portfolio', 'Dashboard']) assert.ok(view.includes(name));
  assert.match(view, /window\.tasse\.createProposal\(workspace\.id, file\.path, file\.content, null\)/);
  assert.match(view, /existing\.has\(file\.path\)/);
  assert.match(view, /Dateivorschläge erstellt/);
});

test('coding file changes are confirmed by the Electron main process and retain backup undo', () => {
  const view = read('src/views/CodingView.jsx');
  const main = read('electron/main.cjs');
  const service = read('electron/services.cjs');
  assert.match(main, /confirmMainProcessAction/);
  assert.match(main, /proposals\.describeProposal/);
  assert.match(main, /proposals\.describeUndo/);
  assert.match(service, /describeProposal/);
  assert.match(service, /describeUndo/);
  assert.match(main, /außerhalb des Projektordners gesichert/);
  assert.match(view, /tasse\.projectHistory\./);
  assert.match(view, /Projekt-Verlauf/);
  assert.match(view, /Aufgabe erneut verwenden/);
  assert.match(view, /Änderung rückgängig gemacht/);
});

test('there is no dedicated explain-me button in the beginner UI', () => {
  const wizard = read('src/components/FirstRunWizard.jsx');
  const coding = read('src/views/CodingView.jsx');
  assert.doesNotMatch(wizard, /Erklär mir das|Erkläre mir das/);
  assert.doesNotMatch(coding, /Code erklären lassen|Erklär mir das/);
  assert.match(coding, /Eine neue Funktion einbauen/);
});


test('clip studio explains context analysis and supports streamer camera layout and effects', () => {
  const view = read('src/views/ClipStudioView.jsx');
  const service = read('electron/clip-studio.cjs');
  assert.match(view, /Worum geht es in deinem Video/);
  assert.match(view, /Streamer-Kamera extra einblenden/);
  assert.match(view, /Automatische Video-Effekte/);
  assert.match(view, /includeStreamerCam/);
  assert.match(view, /effectPreset/);
  assert.match(service, /describeVideoContext/);
  assert.match(service, /camera_insets/);
  assert.match(service, /buildStreamerLayoutFilter/);
  assert.match(service, /resolveEffectFilter/);
});


test('editable project memory is routed through main-process storage', () => {
  const view = read('src/views/CodingView.jsx');
  const main = read('electron/main.cjs');
  const preload = read('electron/preload.cjs');
  const store = read('electron/features.cjs');
  assert.match(view, /updateMemory/);
  assert.match(view, /Notiz bearbeiten/);
  assert.match(main, /tasse:memory:update/);
  assert.match(preload, /updateMemory/);
  assert.match(store, /async update\(scope, id, text\)/);
});

test('Git commit and terminal execution require native main-process approval', () => {
  const main = read('electron/main.cjs');
  assert.match(main, /title: 'Projektbefehl ausführen\?'/);
  assert.match(main, /title: 'Git-Commit erstellen\?'/);
  assert.match(main, /proposal\.isNewFile \? 'Neue Projektdatei erstellen\?' : 'Projektdatei ändern\?'/);
});


test('global memory is passed as user data and never embedded in the system prompt', () => {
  const view = read('src/views/ChatView.jsx');
  assert.match(view, /NUTZERGEDÄCHTNIS \(ausdrücklich gespeicherte Präferenzen/);
  assert.match(view, /role: 'user',[\s\S]*content: 'NUTZERGEDÄCHTNIS/);
  assert.doesNotMatch(view, /memoryText = memory\.length/);
});

test('automatic clip export requires native approval before writing output files', () => {
  const main = read('electron/main.cjs');
  assert.match(main, /title: 'Clips automatisch exportieren\?'/);
  assert.match(main, /if \(!approved\) return \{ cancelled: true \};[\s\S]*clipStudio\.exportClips/);
});


test('hardware settings show safe recommendations and larger local coding models', () => {
  const settings = read('src/views/SettingsView.jsx');
  const hardware = read('electron/features.cjs');
  assert.match(settings, /Empfehlung übernehmen/);
  assert.match(settings, /qwen3-coder-next:latest/);
  assert.match(settings, /qwen3-coder:30b/);
  assert.match(settings, /qwen3.8:27b/);
  assert.match(hardware, /suggestedMaxTokens/);
  assert.match(hardware, /ramFreeGiB/);
});

test('the hidden clip tools are opened from settings, not exposed as a main navigation item', () => {
  const app = read('src/App.jsx');
  const settings = read('src/views/SettingsView.jsx');
  assert.match(app, /label: 'Chat'/);
  assert.match(app, /label: 'Einstellungen'/);
  assert.match(settings, /onClick=\{onOpenClips\}/);
  assert.doesNotMatch(app.slice(app.indexOf('const NAV_ITEMS = ['), app.indexOf('];', app.indexOf('const NAV_ITEMS = ['))), /clips|coding/);
});


test('coding studio exposes a local project audit and one-click batch approval', () => {
  const view = read('src/views/CodingView.jsx');
  const main = read('electron/main.cjs');
  const preload = read('electron/preload.cjs');
  const service = read('electron/services.cjs');
  assert.match(view, /inspectWorkspace/);
  assert.match(view, /Projekt-Scan/);
  assert.match(view, /testFileCount/);
  assert.match(view, /applyProposals/);
  assert.match(view, /Alle \{proposals\.length\} übernehmen|Alle übernehmen/);
  assert.match(main, /tasse:workspace:inspect/);
  assert.match(main, /tasse:proposal:apply-many/);
  assert.match(preload, /applyProposals/);
  assert.match(service, /async inspect\(id\)/);
  assert.match(service, /async applyMany\(ids\)/);
});

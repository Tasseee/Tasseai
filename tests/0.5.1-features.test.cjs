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
  assert.match(app, /FirstRunWizard/);
  assert.match(app, /tasse\.setup\.v051/);
  assert.match(wizard, /window\.tasse\.clipStatus\(\)/);
  assert.match(wizard, /window\.tasse\.hardware\(\)/);
  assert.match(wizard, /health\?\.models/);
  assert.match(wizard, /Video-Clips öffnen/);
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

test('coding changes require confirmation and the project history persists locally', () => {
  const view = read('src/views/CodingView.jsx');
  assert.match(view, /window\.confirm\(confirmation\)/);
  assert.match(view, /Sicherung außerhalb deines Projektordners/);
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

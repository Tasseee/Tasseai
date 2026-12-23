'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

test('global command palette opens from keyboard and is discoverable in the sidebar', () => {
  const app = read('src/App.jsx');
  const palette = read('src/components/CommandPalette.jsx');
  const styles = read('src/styles.css');
  assert.match(app, /event\.ctrlKey \|\| event\.metaKey/);
  assert.match(app, /event\.shiftKey && event\.key\.toLowerCase\(\) === 'p'/);
  assert.match(app, /Schnellnavigation öffnen/);
  assert.match(app, /<CommandPalette items=\{NAV_ITEMS\}/);
  assert.match(palette, /role="dialog"/);
  assert.match(palette, /role="listbox"/);
  assert.match(palette, /ArrowDown/);
  assert.match(palette, /ArrowUp/);
  assert.match(palette, /choose\(results\[activeIndex\]\)/);
  assert.match(palette, /toLocaleLowerCase\('de'\)/);
  assert.match(styles, /\.command-palette-backdrop/);
});

test('responsive sidebar keeps navigation controls usable on compact desktop windows', () => {
  const styles = read('src/styles.css');
  assert.match(styles, /@media \(max-width: 1100px\)/);
  assert.match(styles, /\.app-sidebar\s*\{[^}]*width: 78px/s);
  assert.match(styles, /\.command-trigger/);
  assert.match(styles, /prefers-reduced-motion: reduce/);
});

test('visual analysis enables itself when a supported local model appears, unless the user changed the choice', () => {
  const view = read('src/views/ClipStudioView.jsx');
  assert.match(view, /visualPreferenceTouched/);
  assert.match(view, /availableVisionModels\.length > 0/);
  assert.match(view, /setVisualPreferenceTouched\(true\)/);
  assert.match(view, /setVisionModel\(current =>/);
});


test('command palette restores focus and supports Home/End navigation', () => {
  const palette = read('src/components/CommandPalette.jsx');
  assert.match(palette, /previousFocusRef/);
  assert.match(palette, /target\.focus\(\)/);
  assert.match(palette, /event\.key === 'Home'/);
  assert.match(palette, /event\.key === 'End'/);
  assert.match(palette, /tabIndex=\{-1\}/);
});

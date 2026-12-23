'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const readme = fs.readFileSync(path.join(__dirname, '..', 'README.md'), 'utf8');

test('README matches the current chat modes and diagram capabilities', () => {
  assert.match(readme, /Die fünf Chat-Modi/);
  assert.match(readme, /Cyber & OPSEC/);
  assert.match(readme, /Sequenzdiagramme und Gantt-Zeitpläne/);
  assert.match(readme, /Streudiagramme/);
});

test('README describes adaptive agent reasoning and isolated planning specialists', () => {
  assert.match(readme, /Adaptives Agent-Reasoning/);
  assert.match(readme, /Architektur- und Test-Scouts/);
  assert.match(readme, /getrennten Kontexten/);
  assert.match(readme, /lokale Ollama-Modell/);
});

test('README documents confirmed project learning and the real optional LSP integration', () => {
  assert.match(readme, /Bestätigtes Projektlernen/);
  assert.match(readme, /erst nach deinem Klick/);
  assert.match(readme, /Echte LSP-Anbindung/);
  assert.match(readme, /JSON-RPC\/stdio/);
  assert.match(readme, /automatische Workspace-Edits werden abgelehnt/);
});

test('README explains heuristic symbol navigation without claiming full LSP support', () => {
  assert.match(readme, /Symboldefinitionen und Verwendungsstellen/);
  assert.match(readme, /ersetzen keinen vollwertigen Sprachserver/);
});

test('README describes the current local artefact and Office export workspace', () => {
  assert.match(readme, /Artefaktbereich speichert Chat-Antworten/);
  assert.match(readme, /DOCX-, PDF-, PPTX- und XLSX-Dateien werden lokal erzeugt/);
  assert.doesNotMatch(readme, /Noch nicht enthalten sind vollständige Mermaid-Unterstützung/);
});

test('README documents the current desktop automation and offline voice model', () => {
  assert.match(readme, /Windows UI Automation/);
  assert.match(readme, /lokales Whisper\.cpp-Modell/);
  assert.match(readme, /keine Betriebssystem-Sandbox/);
  assert.doesNotMatch(readme, /Web-Speech-Recognition-Implementierung/);
});

test('README documents the second isolated reviewer for critical changes', () => {
  assert.match(readme, /zweiter Integrations-Reviewer/);
  assert.match(readme, /getrennten Kontext/);
  assert.match(readme, /beide Review-Perspektiven/);
});

test('README clearly separates historical alpha notes from the current product state', () => {
  assert.match(readme, /Historischer Funktionsstand 0\.3\.0 Alpha/);
  assert.match(readme, /Historische technische Notizen: Clip Studio 0\.4\.0 Alpha/);
  assert.match(readme, /Tasse AI 0\.5\.1 Alpha 1/);
  assert.match(readme, /Der aktuelle Startassistent prüft FFmpeg/);
});

test('README documents the safer three-clip VOD workflow', () => {
  assert.match(readme, /Drei Clips im Hochformat sind voreingestellt/);
  assert.match(readme, /Bereits vor dem Start vorhandene Videos werden vom Download-Watcher ignoriert/);
  assert.match(readme, /Twitch-VODs werden lokal mit Whisper transkribiert/);
});

test('README accurately describes the preview-based clip editor and manual publishing', () => {
  assert.match(readme, /lokale Originalvideo-Vorschau mit Wiedergabe\/Seeking/);
  assert.match(readme, /keine automatische Veröffentlichung/);
  assert.match(readme, /Es gibt keine automatische Veröffentlichung/);
});

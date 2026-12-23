'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = path.join(__dirname, '..');

test('saving a fenced code block produces a file containing only the code with its language extension', async () => {
  const moduleUrl = pathToFileURL(path.join(root, 'src', 'utils', 'artifact-content.mjs')).href;
  const { createCodeFilePayload } = await import(moduleUrl);
  const payload = createCodeFilePayload('javascript', 'const answer = 42;\n\n');
  assert.equal(payload.fileName, 'tasse-ai-code.js');
  assert.equal(payload.extension, 'js');
  assert.equal(payload.content, 'const answer = 42;');
  assert.ok(!payload.content.includes('Erklärung'));
});

test('code blocks have an independent save row and ChatView passes only the code payload', () => {
  const markdown = fs.readFileSync(path.join(root, 'src', 'components', 'Markdown.jsx'), 'utf8');
  const chat = fs.readFileSync(path.join(root, 'src', 'views', 'ChatView.jsx'), 'utf8');
  assert.match(markdown, /code-save-row/);
  assert.match(markdown, /onSaveCode\(language, code\)/);
  assert.match(markdown, /Als Datei speichern/);
  assert.match(chat, /createCodeFilePayload\(language, code\)/);
  assert.match(chat, /<Markdown onSaveCode=\{saveCodeFile\}>/);
});

test('complete-answer export remains available separately from code-only export', () => {
  const chat = fs.readFileSync(path.join(root, 'src', 'views', 'ChatView.jsx'), 'utf8');
  assert.match(chat, /saveAssistantFile\(m\.content\)/);
  assert.match(chat, /saveCodeFile/);
});

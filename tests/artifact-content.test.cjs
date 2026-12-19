'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

test('HTML-Codeblock aus Chat-Antwort wird als .html-Datei extrahiert', async () => {
  const { createAssistantFilePayload } = await import('../src/utils/artifact-content.mjs');
  const result = createAssistantFilePayload('Hier ist die Seite:\n```html\n<!doctype html>\n<h1>Tasse AI</h1>\n```\nViel Spaß!');
  assert.equal(result.extension, 'html');
  assert.equal(result.fileName, 'tasse-ai-datei.html');
  assert.equal(result.content, '<!doctype html>\n<h1>Tasse AI</h1>');
});

test('JavaScript und TypeScript erhalten ihre passenden Dateiendungen', async () => {
  const { createAssistantFilePayload } = await import('../src/utils/artifact-content.mjs');
  const js = createAssistantFilePayload('```javascript\nconsole.log("hi");\n```');
  const ts = createAssistantFilePayload('```tsx\nexport default function App() { return null; }\n```');
  assert.equal(js.extension, 'js');
  assert.equal(ts.extension, 'tsx');
});

test('Mehrere Codeblöcke oder unbekannte Sprachen werden als Markdown gesichert', async () => {
  const { createAssistantFilePayload } = await import('../src/utils/artifact-content.mjs');
  const multiple = '```html\n<h1>Hi</h1>\n```\n```css\nh1 { color: red }\n```';
  const unknown = '```unknownlang\nsome data\n```';
  assert.equal(createAssistantFilePayload(multiple).extension, 'md');
  assert.equal(createAssistantFilePayload(unknown).extension, 'md');
  assert.equal(createAssistantFilePayload('Nur Text').extension, 'md');
});
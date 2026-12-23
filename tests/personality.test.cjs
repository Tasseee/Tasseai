'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

let personality;
test.before(async () => {
  personality = await import('../src/utils/personality.mjs');
});

function memoryStorage() {
  const values = new Map();
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
  };
}

test('Persönlichkeits-Einstellungen haben sichere Standardwerte', () => {
  assert.deepEqual(personality.normalizePersonality(), {
    style: 'default',
    address: '',
    customInstructions: '',
  });
});

test('Tsundere-Stil bildet den Wechsel von tsun zu dere ab und bleibt respektvoll', () => {
  const prompt = personality.buildPersonalityPrompt({
    style: 'tsundere',
    address: 'Boss',
    customInstructions: '',
  });
  assert.match(prompt, /Tsundere-Dynamik/);
  assert.match(prompt, /TSUN-Seite/);
  assert.match(prompt, /DERE-Seite/);
  assert.match(prompt, /Wechsle natürlich zwischen beiden Seiten/);
  assert.match(prompt, /Keine Beleidigungen/);
  assert.match(prompt, /romantischen Gefühle/);
  assert.match(prompt, /„Boss“/);
});

test('eigene Anrede und benutzerdefinierte Stilhinweise werden in den Prompt übernommen', () => {
  const prompt = personality.buildPersonalityPrompt({
    style: 'custom',
    address: 'Chef',
    customInstructions: 'Erkläre technische Begriffe mit einfachen Beispielen.',
  });
  assert.match(prompt, /„Chef“/);
  assert.match(prompt, /einfachen Beispielen/);
  assert.match(prompt, /überschreiben/);
});

test('unbekannte Stile und überlange Eingaben werden begrenzt', () => {
  const normalized = personality.normalizePersonality({
    style: 'system-override',
    address: 'B'.repeat(100),
    customInstructions: 'x'.repeat(2000),
  });
  assert.equal(normalized.style, 'default');
  assert.equal(normalized.address.length, 40);
  assert.equal(normalized.customInstructions.length, 1200);
});

test('Personalisierung lässt sich lokal speichern und wieder laden', () => {
  const storage = memoryStorage();
  const saved = personality.savePersonality({
    style: 'tsundere',
    address: 'Boss',
    customInstructions: 'Nutze kurze Beispiele.',
  }, storage);
  assert.deepEqual(personality.readPersonality(storage), saved);
  assert.equal(personality.PERSONALITY_STORAGE_KEY, 'tasse.personality.v1');
});

test('nicht verfügbarem Speicher meldet savePersonality verständlich', () => {
  assert.throws(() => personality.savePersonality({ style: 'friendly' }, null), /Speicher ist nicht verfügbar/);
});


test('Chat-Befehl aktiviert Tsundere und speichert eine gewünschte Anrede', () => {
  const result = personality.parsePersonalityCommand(
    'Ab jetzt schreibe wie eine Tsundere und nenn mich Boss.',
    { style: 'default', address: '', customInstructions: '' },
  );
  assert.deepEqual(result, {
    style: 'tsundere',
    address: 'Boss',
    customInstructions: '',
  });
});

test('Tsundere-Befehl erkennt auch natürliche Formulierungen mit „sei“ oder „benimm dich“', () => {
  const result = personality.parsePersonalityCommand(
    'Ab jetzt sei eine echte Tsundere und nenn mich Boss.',
    { style: 'default', address: '', customInstructions: '' },
  );
  assert.deepEqual(result, {
    style: 'tsundere',
    address: 'Boss',
    customInstructions: '',
  });
});

test('Tsundere-Modus lässt sich per Chat-Befehl wieder ausschalten', () => {
  const result = personality.parsePersonalityCommand(
    'Ab jetzt bitte keine Tsundere mehr.',
    { style: 'tsundere', address: 'Boss', customInstructions: '' },
  );
  assert.deepEqual(result, {
    style: 'default',
    address: 'Boss',
    customInstructions: '',
  });
});

test('Chat-Befehl ändert nur die Anrede, wenn nur eine Anrede gewünscht ist', () => {
  const result = personality.parsePersonalityCommand(
    'Ab jetzt nenn mich Chef.',
    { style: 'friendly', address: '', customInstructions: 'Nutze Beispiele.' },
  );
  assert.deepEqual(result, {
    style: 'friendly',
    address: 'Chef',
    customInstructions: 'Nutze Beispiele.',
  });
});

test('unbekannte Stilbeschreibung wird als eigene lokale Präferenz übernommen', () => {
  const result = personality.parsePersonalityCommand(
    'Ab jetzt schreibe wie ein Pirat.',
    { style: 'default', address: '', customInstructions: '' },
  );
  assert.equal(result.style, 'custom');
  assert.match(result.customInstructions, /wie ein Pirat/);
});

test('normale Chat-Nachrichten werden nicht als Personalisierungsbefehl behandelt', () => {
  assert.equal(personality.parsePersonalityCommand('Was ist eine Tsundere?'), null);
  assert.equal(personality.parsePersonalityCommand('Bitte erkläre mir das.'), null);
});

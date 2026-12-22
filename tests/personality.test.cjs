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

test('Tsundere-Stil bleibt frech, aber ohne romantisches Rollenspiel oder Beleidigungen', () => {
  const prompt = personality.buildPersonalityPrompt({
    style: 'tsundere',
    address: 'Boss',
    customInstructions: '',
  });
  assert.match(prompt, /Tsundere-Energie/);
  assert.match(prompt, /keine Beleidigungen/);
  assert.match(prompt, /keine romantische Bindungsrolle/);
  assert.match(prompt, /„Boss“/);
});

test('eigene Anrede und benutzerdefinierte Stilhinweise werden in den Prompt übernommen', () => {
  const prompt = personality.buildPersonalityPrompt({
    style: 'custom',
    address: 'Chef',
    customInstructions: 'Erkläre technische Begriffe mit einfachen Beispielen.',
  });
  assert.match(prompt, /„Chef“/);
  assert.match(prompt, /einfache Beispiele/);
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

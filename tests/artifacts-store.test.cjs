'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

function createStorage() {
  const values = new Map();
  return {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value)),
  };
}

test('Artefakte lokal anlegen, bearbeiten, sortieren und löschen', async () => {
  const { createArtifact, listArtifacts, updateArtifact, deleteArtifact } = await import('../src/utils/artifacts-store.mjs');
  const storage = createStorage();
  const originalNow = Date.now;
  Date.now = () => 1700000000000;
  try {
    const first = createArtifact('# Erster Entwurf\nText', '', storage);
    const second = createArtifact('Zweiter Entwurf', 'Zweiter', storage);
    assert.equal(first.title, 'Erster Entwurf');
    assert.equal(listArtifacts(storage).length, 2);
    assert.equal(listArtifacts(storage)[0].id, second.id);
    assert.equal(updateArtifact(first.id, { title: 'Final', content: 'Aktualisiert' }, storage).title, 'Final');
    assert.equal(listArtifacts(storage)[0].id, first.id);
    assert.equal(deleteArtifact(second.id, storage), true);
    assert.equal(listArtifacts(storage).length, 1);
  } finally {
    Date.now = originalNow;
  }
});

test('Artefakte begrenzen die Größe und tolerieren beschädigte Speicherdaten', async () => {
  const { createArtifact, listArtifacts, ARTIFACTS_STORAGE_KEY } = await import('../src/utils/artifacts-store.mjs');
  const storage = createStorage();
  assert.throws(() => createArtifact('x'.repeat(260001), '', storage), /zu groß/);
  storage.setItem(ARTIFACTS_STORAGE_KEY, '{broken');
  assert.deepEqual(listArtifacts(storage), []);
});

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


test('the 60-item limit refuses a new artefact instead of silently evicting an older one', async () => {
  const { createArtifact, listArtifacts } = await import('../src/utils/artifacts-store.mjs');
  const storage = createStorage();
  const created = [];
  for (let index = 0; index < 60; index += 1) {
    created.push(createArtifact('Entwurf ' + index, 'Entwurf ' + index, storage));
  }
  const before = listArtifacts(storage).map(item => item.id).sort();
  assert.throws(() => createArtifact('Der nächste Entwurf', 'Entwurf 61', storage), /maximal 60 Artefakte/);
  const after = listArtifacts(storage).map(item => item.id).sort();
  assert.deepEqual(after, before);
  assert.equal(after.includes(created[0].id), true);
});

test('storage quota errors do not silently delete older artefacts', async () => {
  const { createArtifact, listArtifacts } = await import('../src/utils/artifacts-store.mjs');
  const storage = createStorage();
  let created = 0;
  while (created < 60) {
    try {
      createArtifact('x'.repeat(100000), 'Großer Entwurf ' + created, storage);
      created += 1;
    } catch (error) {
      assert.match(error.message, /Artefaktspeicher ist voll/);
      break;
    }
  }
  const after = listArtifacts(storage);
  assert.ok(after.length > 1);
  assert.equal(after.length, created);
  assert.ok(after.every(item => item.content.length === 100000));
});

test('artifact editor guards selection, creation, import and deletion when a draft is dirty', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'views', 'ArtifactsView.jsx'), 'utf8');
  assert.match(source, /function confirmDiscardDraft\(action\)/);
  assert.match(source, /function selectArtifact\(id\)/);
  assert.match(source, /!confirmDiscardDraft\('einen neuen Entwurf erstellen'\)/);
  assert.match(source, /!confirmDiscardDraft\('diesen Entwurf löschen'\)/);
  assert.match(source, /!confirmDiscardDraft\('CSV-Dateien importieren'\)/);
  assert.match(source, /onClick=\{\(\) => selectArtifact\(item\.id\)\}/);
});


test('multi-file imports are atomic when the item limit would be exceeded', async () => {
  const { createArtifact, createArtifacts, listArtifacts } = await import('../src/utils/artifacts-store.mjs');
  const storage = createStorage();
  for (let index = 0; index < 59; index += 1) {
    createArtifact('Bestehender Entwurf ' + index, 'Alt ' + index, storage);
  }
  const before = listArtifacts(storage).map(item => item.id).sort();
  assert.throws(() => createArtifacts([
    { title: 'Neu A.csv', content: 'a,b\\n1,2' },
    { title: 'Neu B.csv', content: 'c,d\\n3,4' },
  ], storage), /maximal 60 Artefakte/);
  assert.deepEqual(listArtifacts(storage).map(item => item.id).sort(), before);
});

test('multi-file imports are atomic when the browser storage quota would be exceeded', async () => {
  const { createArtifact, createArtifacts, listArtifacts } = await import('../src/utils/artifacts-store.mjs');
  const storage = createStorage();
  const largeContent = 'x'.repeat(100000);
  for (let index = 0; index < 40; index += 1) {
    createArtifact(largeContent, 'Großer Altentwurf ' + index, storage);
  }
  const before = listArtifacts(storage).map(item => item.id).sort();
  assert.throws(() => createArtifacts([
    { title: 'Import A.csv', content: largeContent },
    { title: 'Import B.csv', content: largeContent },
  ], storage), /Artefaktspeicher ist voll/);
  assert.deepEqual(listArtifacts(storage).map(item => item.id).sort(), before);
});

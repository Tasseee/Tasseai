export const ARTIFACTS_STORAGE_KEY = 'tasse.artifacts.v1';
export const ARTIFACTS_CHANGED_EVENT = 'tasse:artifacts-changed';
const MAX_ARTIFACTS = 60;
const MAX_CONTENT_LENGTH = 260000;
const MAX_STORAGE_LENGTH = 4200000;

function getStorage(storage) {
  if (storage) return storage;
  try { return globalThis.localStorage || null; } catch { return null; }
}
function readRaw(storage) {
  const target = getStorage(storage);
  if (!target) return [];
  try {
    const value = JSON.parse(target.getItem(ARTIFACTS_STORAGE_KEY) || '[]');
    if (!Array.isArray(value)) return [];
    return value.filter(item => item && typeof item.id === 'string'
      && typeof item.title === 'string' && typeof item.content === 'string');
  } catch { return []; }
}
function writeRaw(items, storage) {
  const target = getStorage(storage);
  if (!target) throw new Error('Der lokale Artefaktspeicher ist nicht verfügbar.');
  if (items.length > MAX_ARTIFACTS) {
    throw new Error(`Es können maximal ${MAX_ARTIFACTS} Artefakte gespeichert werden. Lösche einen Eintrag, bevor du einen neuen erstellst.`);
  }
  const serialized = JSON.stringify(items);
  if (serialized.length > MAX_STORAGE_LENGTH) {
    throw new Error('Der lokale Artefaktspeicher ist voll. Lösche alte oder große Entwürfe, bevor du weiter speicherst.');
  }
  try { target.setItem(ARTIFACTS_STORAGE_KEY, serialized); }
  catch { throw new Error('Der Artefaktspeicher ist voll oder gesperrt. Lösche alte oder große Entwürfe und versuche es erneut.'); }
  return items;
}
function makeTitle(content) {
  const text = String(content || '');
  const heading = text.split(/\r?\n/).map(line => line.trim()).find(line => /^#{1,3}\s+/.test(line));
  return String(heading || text.split(/\r?\n/).find(line => line.trim()) || 'Neues Artefakt')
    .replace(/^#{1,6}\s+/, '').replace(/[*_~]/g, '').trim().slice(0, 90) || 'Neues Artefakt';
}
function nextArtifactTimestamp(items) {
  const latest = items.reduce((value, item) => Math.max(value, Number(item.updatedAt) || 0), 0);
  return Math.max(Date.now(), latest + 1);
}

export function listArtifacts(storage) {
  return readRaw(storage).sort((a, b) => Number(b.updatedAt) - Number(a.updatedAt));
}
export function createArtifacts(entries, storage) {
  if (!Array.isArray(entries) || entries.length === 0) return [];
  const existing = readRaw(storage);
  if (existing.length + entries.length > MAX_ARTIFACTS) {
    throw new Error(`Es können maximal ${MAX_ARTIFACTS} Artefakte gespeichert werden. Lösche zuerst ältere oder nicht mehr benötigte Einträge.`);
  }
  const created = [];
  for (const entry of entries) {
    const value = String(entry?.content ?? '');
    if (value.length > MAX_CONTENT_LENGTH) {
      throw new Error('Mindestens ein Artefakt ist zu groß für den lokalen Arbeitsbereich.');
    }
    const timestamp = nextArtifactTimestamp([...existing, ...created]);
    const id = globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function'
      ? globalThis.crypto.randomUUID() : 'artifact-' + timestamp + '-' + Math.floor(Math.random() * 1000000000);
    const rawTitle = typeof entry?.title === 'string' ? entry.title : '';
    created.push({
      id,
      title: String(rawTitle || makeTitle(value)).trim().slice(0, 90) || 'Neues Artefakt',
      content: value,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
  }
  // One storage write makes multi-file imports atomic: either all entries fit,
  // or the existing library remains unchanged.
  writeRaw(created.concat(existing), storage);
  return created;
}

export function createArtifact(content = '', title = '', storage) {
  return createArtifacts([{ content, title }], storage)[0];
}
export function updateArtifact(id, changes, storage) {
  const items = readRaw(storage);
  const index = items.findIndex(item => item.id === String(id));
  if (index < 0) throw new Error('Das Artefakt wurde nicht gefunden.');
  const patch = changes && typeof changes === 'object' ? changes : {};
  const content = patch.content === undefined ? items[index].content : String(patch.content);
  if (content.length > MAX_CONTENT_LENGTH) throw new Error('Das Artefakt ist zu groß für den lokalen Arbeitsbereich.');
  items[index] = {
    ...items[index],
    title: patch.title === undefined ? items[index].title : String(patch.title).trim().slice(0, 90) || 'Unbenanntes Artefakt',
    content,
    updatedAt: nextArtifactTimestamp(items),
  };
  writeRaw(items, storage);
  return items[index];
}
export function deleteArtifact(id, storage) {
  const items = readRaw(storage);
  const next = items.filter(item => item.id !== String(id));
  writeRaw(next, storage);
  return next.length !== items.length;
}

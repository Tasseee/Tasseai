export function readLastPage(storage, validPageIds, fallback = 'chat') {
  try {
    const saved = storage?.getItem('tasse.lastPage');
    return validPageIds.includes(saved) ? saved : fallback;
  } catch {
    return fallback;
  }
}

export function shouldShowFirstRun(storage) {
  try {
    return storage?.getItem('tasse.setup.v051') !== 'done';
  } catch {
    return true;
  }
}

export function markFirstRunComplete(storage) {
  try {
    if (!storage || typeof storage.setItem !== 'function') return false;
    storage.setItem('tasse.setup.v051', 'done');
    return true;
  } catch {
    return false;
  }
}

export function normalizeHealthSnapshot(snapshot) {
  const models = Array.isArray(snapshot?.models)
    ? snapshot.models.filter(model => model && typeof model === 'object' && typeof model.name === 'string')
    : [];
  return { ok: snapshot?.ok === true, models };
}

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { MemoryStore, HardwareService } = require('../electron/features.cjs');

test('project memory updates one scoped entry and preserves other scopes', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-memory-'));
  try {
    const store = new MemoryStore(root);
    const scope = '12345678-1234-1234-1234-123456789abc';
    const otherScope = 'abcdefab-cdef-abcd-efab-cdefabcdefab';
    const first = await store.add(scope, 'React verwenden.');
    const other = await store.add(otherScope, 'Luau verwenden.');
    const updated = await store.update(scope, first.id, 'React 19 verwenden und Komponenten klein halten.');
    assert.equal(updated.id, first.id);
    assert.match(updated.text, /React 19/);
    assert.ok(updated.updatedAt >= updated.createdAt);
    assert.equal((await store.list(scope)).length, 1);
    assert.equal((await store.list(otherScope))[0].id, other.id);
    assert.equal((await store.list(scope))[0].text, updated.text);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('project memory rejects invalid or cross-scope updates', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-memory-'));
  try {
    const store = new MemoryStore(root);
    const entry = await store.add('global', 'Sprache: Deutsch');
    const otherScope = 'abcdefab-cdef-abcd-efab-cdefabcdefab';
    await assert.rejects(store.update(otherScope, entry.id, 'Falscher Bereich'), /nicht gefunden/);
    await assert.rejects(store.update('global', entry.id, '   '), /1 und 1.500 Zeichen/);
    await assert.rejects(store.update('global', 'bad', 'Neuer Text'), /nicht gefunden/);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('hardware telemetry uses real OS RAM counters and returns bounded percentages', async () => {
  const result = await new HardwareService().inspect();
  assert.ok(result.ramBytes > 0);
  assert.ok(result.ramFreeBytes >= 0);
  assert.ok(result.ramUsedBytes >= 0);
  assert.ok(result.ramUsagePercent >= 0 && result.ramUsagePercent <= 100);
  for (const gpu of result.gpus) {
    if (gpu.vramUsagePercent !== null) assert.ok(gpu.vramUsagePercent >= 0 && gpu.vramUsagePercent <= 100);
    if (gpu.gpuUtilizationPercent !== null) assert.ok(gpu.gpuUtilizationPercent >= 0 && gpu.gpuUtilizationPercent <= 100);
  }
});

test('project memory stores explicitly approved review learnings with provenance and deduplicates them', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-memory-learning-'));
  try {
    const store = new MemoryStore(root);
    const scope = '12345678-1234-1234-1234-123456789abc';
    const text = 'Bei Änderungen an src/auth.ts: Abbruchsignale bis zum Backend weiterreichen.';
    const saved = await store.add(scope, text, { kind: 'learning', source: 'review', file: 'src/auth.ts' });
    const repeated = await store.add(scope, text.replace('an src/auth.ts:', 'an   src/auth.ts:'), { kind: 'learning', source: 'review', file: 'src/auth.ts' });
    assert.equal(saved.id, repeated.id);
    assert.equal(saved.kind, 'learning');
    assert.equal(saved.source, 'review');
    assert.equal(saved.file, 'src/auth.ts');
    assert.equal((await store.list(scope)).length, 1);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('project learning rejects unsafe paths and remains scoped to the active project', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-memory-learning-scope-'));
  try {
    const store = new MemoryStore(root);
    const firstScope = '12345678-1234-1234-1234-123456789abc';
    const otherScope = 'abcdefab-cdef-abcd-efab-cdefabcdefab';
    const saved = await store.add(firstScope, 'Use strict null checks.', { kind: 'learning', source: 'review', file: '../outside' });
    assert.equal(saved.file, undefined);
    assert.equal((await store.list(otherScope)).length, 0);
    assert.equal((await store.list(firstScope))[0].kind, 'learning');
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

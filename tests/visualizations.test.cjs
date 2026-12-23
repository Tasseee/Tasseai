'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

test('chart parser supports scatter data', async () => {
  const { parseChartSpec } = await import('../src/utils/visualizations.mjs');
  const spec = parseChartSpec(JSON.stringify({ type: 'scatter', labels: ['A', 'B'], datasets: [{ label: 'Punkte', data: [2, 5] }] }));
  assert.equal(spec.type, 'scatter');
  assert.deepEqual(spec.datasets[0].data, [2, 5]);
});

test('sequence parser resolves participants, aliases and arrows', async () => {
  const { parseSequenceDiagram } = await import('../src/utils/visualizations.mjs');
  const spec = parseSequenceDiagram(['sequenceDiagram', 'participant U as User', 'participant API', 'U->>API: Anfrage', 'API-->>U: Antwort'].join('\n'));
  assert.equal(spec.participants[0].label, 'User');
  assert.equal(spec.messages.length, 2);
  assert.equal(spec.messages[1].arrow, '-->>');
});

test('gantt parser resolves explicit dates, statuses and after dependencies', async () => {
  const { parseGantt } = await import('../src/utils/visualizations.mjs');
  const spec = parseGantt(['gantt', 'title Releaseplan', 'dateFormat YYYY-MM-DD', 'section Build', 'Code :active, c1, 2026-01-01, 3d', 'Test :crit, t1, after c1, 2d'].join('\n'));
  assert.equal(spec.title, 'Releaseplan');
  assert.equal(spec.tasks.length, 2);
  assert.equal(spec.tasks[1].start, spec.tasks[0].end);
});

test('CSV parser supports semicolons, quoted delimiters and embedded newlines', async () => {
  const { parseCsvRows } = await import('../src/utils/visualizations.mjs');
  const spec = parseCsvRows('Name;Notiz;Wert\n"A; B";"erste Zeile\nzweite Zeile";4');
  assert.deepEqual(spec.headers, ['Name', 'Notiz', 'Wert']);
  assert.equal(spec.rows[0][0], 'A; B');
  assert.equal(spec.rows[0][1], 'erste Zeile\nzweite Zeile');
});

test('dashboard and infographic parsers cap structured visual content', async () => {
  const { parseDashboardSpec, parseInfographicSpec } = await import('../src/utils/visualizations.mjs');
  const dashboard = parseDashboardSpec(JSON.stringify({ metrics: [{ label: 'Umsatz', value: '12' }], charts: [{ type: 'bar', labels: ['A'], datasets: [{ data: [2] }] }] }));
  assert.equal(dashboard.metrics.length, 1);
  assert.equal(dashboard.charts.length, 1);
  const info = parseInfographicSpec(JSON.stringify({ title: 'Ablauf', steps: [{ title: 'Start', description: 'Los' }] }));
  assert.equal(info.steps[0].title, 'Start');
});

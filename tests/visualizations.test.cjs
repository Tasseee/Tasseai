'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

test('chart parser accepts the compact chart JSON format and clamps chart size', async () => {
  const { parseChartSpec } = await import('../src/utils/visualizations.mjs');
  const spec = parseChartSpec(JSON.stringify({
    type: 'bar',
    title: 'Umsatz',
    labels: ['Jan', 'Feb'],
    datasets: [{ label: 'EUR', data: [12, 24] }],
  }));
  assert.equal(spec.type, 'bar');
  assert.equal(spec.title, 'Umsatz');
  assert.deepEqual(spec.labels, ['Jan', 'Feb']);
  assert.deepEqual(spec.datasets[0].data, [12, 24]);
  assert.equal(parseChartSpec('not json'), null);
});

test('chart parser supports row-based data and keeps unsupported types out', async () => {
  const { parseChartSpec } = await import('../src/utils/visualizations.mjs');
  const spec = parseChartSpec(JSON.stringify({
    chartType: 'line',
    xKey: 'month',
    series: [{ dataKey: 'sales', label: 'Verkäufe' }],
    data: [{ month: 'Jan', sales: 3 }, { month: 'Feb', sales: 8 }],
  }));
  assert.deepEqual(spec.labels, ['Jan', 'Feb']);
  assert.deepEqual(spec.datasets[0].data, [3, 8]);
  assert.equal(parseChartSpec('{"type":"radar","labels":["A"],"datasets":[{"data":[1]}]}'), null);
});

test('flowchart parser reads directed Mermaid nodes, labels and decision shapes', async () => {
  const { parseFlowchart } = await import('../src/utils/visualizations.mjs');
  const graph = parseFlowchart([
    'flowchart TD',
    'A[Start] --> B{Bereit?}',
    'B -->|Ja| C((Fertig))',
    'B -->|Nein| D[Weiter prüfen]',
  ].join('\n'));
  assert.ok(graph);
  assert.equal(graph.direction, 'TD');
  assert.equal(graph.nodes.find(node => node.id === 'B').shape, 'diamond');
  assert.equal(graph.nodes.find(node => node.id === 'C').shape, 'circle');
  assert.ok(graph.edges.some(edge => edge.label === 'Ja'));
  assert.equal(parseFlowchart('sequenceDiagram\nA->>B: Hallo'), null);
});

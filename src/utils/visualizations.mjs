const MAX_LABELS = 32;
const MAX_SERIES = 6;

function cleanLabel(value, fallback = '') {
  return String(value ?? fallback).replace(/\s+/g, ' ').trim().slice(0, 48);
}

export function parseChartSpec(source) {
  let raw;
  try {
    raw = JSON.parse(String(source || ''));
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  let type = String(raw.type || raw.chartType || '').toLowerCase();
  if (type === 'column') type = 'bar';
  if (type === 'donut' || type === 'doughnut') type = 'pie';
  if (!['bar', 'line', 'pie'].includes(type)) return null;

  let labels = [];
  let datasets = [];
  if (Array.isArray(raw.data) && Array.isArray(raw.series)) {
    const rows = raw.data.slice(0, MAX_LABELS);
    const xKey = String(raw.xKey || 'x');
    labels = rows.map((row, index) => cleanLabel(row && row[xKey], 'Punkt ' + (index + 1)));
    datasets = raw.series.slice(0, MAX_SERIES).map(series => ({
      label: cleanLabel(series && series.label, series && series.dataKey ? series.dataKey : 'Reihe'),
      data: rows.map(row => {
        const value = Number(row && row[series && series.dataKey]);
        return Number.isFinite(value) ? value : 0;
      }),
    }));
  } else {
    labels = Array.isArray(raw.labels) ? raw.labels.slice(0, MAX_LABELS).map((label, index) => cleanLabel(label, 'Punkt ' + (index + 1))) : [];
    const sourceSets = Array.isArray(raw.datasets) ? raw.datasets : [];
    datasets = sourceSets.slice(0, MAX_SERIES).map((dataset, index) => ({
      label: cleanLabel(dataset && dataset.label, 'Reihe ' + (index + 1)),
      data: (Array.isArray(dataset && dataset.data) ? dataset.data : []).slice(0, labels.length).map(value => {
        const number = Number(value);
        return Number.isFinite(number) ? number : 0;
      }),
    }));
  }
  if (!labels.length || !datasets.length || datasets.every(dataset => !dataset.data.length)) return null;
  datasets = datasets.map(dataset => ({ ...dataset, data: labels.map((_, index) => dataset.data[index] ?? 0) }));
  if (type === 'pie') datasets = datasets.slice(0, 1);
  return {
    type,
    title: cleanLabel(raw.title, type === 'pie' ? 'Anteile' : 'Diagramm'),
    labels,
    datasets,
  };
}

function readNodeToken(input) {
  const match = /^([A-Za-z][\w-]*)(?:\[([^\]]*)\]|\{([^}]*)\}|\(\((.*?)\)\)|\(([^)]*)\))?/.exec(String(input || '').trim());
  if (!match) return null;
  let shape = 'rect';
  let label = match[1];
  if (match[2] !== undefined) { shape = 'rect'; label = match[2]; }
  else if (match[3] !== undefined) { shape = 'diamond'; label = match[3]; }
  else if (match[4] !== undefined) { shape = 'circle'; label = match[4]; }
  else if (match[5] !== undefined) { shape = 'round'; label = match[5]; }
  return {
    node: { id: match[1], label: cleanLabel(label, match[1]), shape },
    rest: String(input).trim().slice(match[0].length).trim(),
  };
}

export function parseFlowchart(source) {
  const lines = String(source || '').split(/\r?\n/).map(line => line.replace(/%%.*$/, '').trim()).filter(Boolean);
  if (!lines.length) return null;
  const header = /^(?:flowchart|graph)\s+(TB|TD|BT|LR|RL)\b/i.exec(lines[0]);
  if (!header) return null;
  const direction = header[1].toUpperCase();
  const nodes = new Map();
  const edges = [];
  const addNode = node => {
    if (!nodes.has(node.id)) nodes.set(node.id, node);
  };

  for (const original of lines.slice(1)) {
    if (/^(subgraph\b|end\b|classDef\b|class\b|style\b|linkStyle\b|click\b)/i.test(original)) continue;
    const line = original.replace(/;$/, '').trim();
    if (!line) continue;
    const first = readNodeToken(line);
    if (!first) continue;
    addNode(first.node);
    let sourceNode = first.node;
    let rest = first.rest;
    let guard = 0;
    while (rest && guard++ < 16) {
      const arrow = /^(-->|---|==>|-.->)/.exec(rest);
      if (!arrow) break;
      rest = rest.slice(arrow[0].length).trim();
      let edgeLabel = '';
      if (rest.startsWith('|')) {
        const close = rest.indexOf('|', 1);
        if (close > 0) {
          edgeLabel = cleanLabel(rest.slice(1, close));
          rest = rest.slice(close + 1).trim();
        }
      }
      const target = readNodeToken(rest);
      if (!target) break;
      addNode(target.node);
      edges.push({ from: sourceNode.id, to: target.node.id, label: edgeLabel });
      sourceNode = target.node;
      rest = target.rest;
    }
  }

  if (!nodes.size || !edges.length) return null;
  const list = [...nodes.values()];
  const rank = new Map(list.map(node => [node.id, 0]));
  const indegree = new Map(list.map(node => [node.id, 0]));
  for (const edge of edges) indegree.set(edge.to, (indegree.get(edge.to) || 0) + 1);
  const queue = list.filter(node => indegree.get(node.id) === 0).map(node => node.id);
  const visited = new Set();
  while (queue.length) {
    const id = queue.shift();
    if (visited.has(id)) continue;
    visited.add(id);
    for (const edge of edges.filter(item => item.from === id)) {
      rank.set(edge.to, Math.max(rank.get(edge.to) || 0, (rank.get(id) || 0) + 1));
      indegree.set(edge.to, indegree.get(edge.to) - 1);
      if (indegree.get(edge.to) === 0) queue.push(edge.to);
    }
  }
  list.forEach((node, index) => {
    if (!visited.has(node.id)) rank.set(node.id, Math.max(rank.get(node.id) || 0, index % 4));
  });

  const groups = new Map();
  for (const node of list) {
    const level = rank.get(node.id) || 0;
    if (!groups.has(level)) groups.set(level, []);
    groups.get(level).push(node);
  }
  const levels = [...groups.keys()].sort((a, b) => a - b);
  const maxGroup = Math.max(1, ...[...groups.values()].map(group => group.length));
  const vertical = direction === 'TD' || direction === 'TB' || direction === 'BT';
  const width = Math.min(2400, (vertical ? maxGroup : levels.length) * 190 + 60);
  const height = Math.min(2400, (vertical ? levels.length : maxGroup) * 112 + 50);
  const positions = new Map();
  levels.forEach((level, levelIndex) => {
    const group = groups.get(level);
    group.forEach((node, index) => {
      const x = vertical ? 95 + index * 190 : 95 + levelIndex * 190;
      const y = vertical ? 35 + levelIndex * 112 : 35 + index * 112;
      positions.set(node.id, { ...node, x, y });
    });
  });
  return { direction, width, height, nodes: list.map(node => positions.get(node.id)), edges };
}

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
  if (!['bar', 'line', 'pie', 'scatter'].includes(type)) return null;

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

export function parseSequenceDiagram(source) {
  const lines = String(source || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (!lines.length || !/^sequenceDiagram\b/i.test(lines[0])) return null;
  const participants = new Map();
  const messages = [];
  const addParticipant = (id, label) => {
    if (!participants.has(id) && participants.size < 12) participants.set(id, { id, label: cleanLabel(label || id, id) });
  };
  for (const line of lines.slice(1)) {
    const declaration = /^(?:participant|actor)\s+([A-Za-z][\w-]*)(?:\s+as\s+(.+))?$/i.exec(line);
    if (declaration) { addParticipant(declaration[1], declaration[2] || declaration[1]); continue; }
    if (/^(?:title|autonumber|activate|deactivate|critical|option|loop|alt|else|end|par|and|rect)\b/i.test(line)) continue;
    const message = /^([A-Za-z][\w-]*?)(-->>|->>|-->|->|--x|-x|--\)|-\))([A-Za-z][\w-]*)\s*:\s*(.+)$/.exec(line);
    if (!message) continue;
    addParticipant(message[1], message[1]);
    addParticipant(message[3], message[3]);
    if (messages.length < 48) messages.push({ from: message[1], to: message[3], arrow: message[2], text: cleanLabel(message[4], '') });
  }
  if (participants.size < 2 || !messages.length) return null;
  const list = [...participants.values()];
  if (!list.every(person => messages.some(message => message.from === person.id || message.to === person.id))) return null;
  const width = Math.max(560, list.length * 164 + 80);
  const height = 100 + messages.length * 56;
  return { participants: list, messages, width: Math.min(2200, width), height: Math.min(3000, height) };
}

function dateValue(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || '').trim());
  if (!match) return null;
  const timestamp = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const date = new Date(timestamp);
  if (date.getUTCFullYear() !== Number(match[1]) || date.getUTCMonth() !== Number(match[2]) - 1 || date.getUTCDate() !== Number(match[3])) return null;
  return timestamp;
}

export function parseGantt(source) {
  const lines = String(source || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (!lines.length || !/^gantt\b/i.test(lines[0])) return null;
  const tasks = [];
  let section = 'Aufgaben';
  let previousEnd = null;
  const pending = [];
  for (const line of lines.slice(1)) {
    if (/^title\s+/i.test(line) || /^dateFormat\b/i.test(line) || /^axisFormat\b/i.test(line) || /^excludes\b/i.test(line) || /^tickInterval\b/i.test(line)) continue;
    const sectionMatch = /^section\s+(.+)$/i.exec(line);
    if (sectionMatch) { section = cleanLabel(sectionMatch[1], 'Aufgaben'); previousEnd = null; continue; }
    const taskMatch = /^(.+?)\s*:\s*(.+)$/.exec(line);
    if (!taskMatch) continue;
    const title = cleanLabel(taskMatch[1], 'Aufgabe');
    const parts = taskMatch[2].split(',').map(part => part.trim()).filter(Boolean);
    let status = 'planned';
    if (parts[0] && /^(done|active|crit|milestone)$/i.test(parts[0])) status = parts.shift().toLowerCase();
    const id = (parts[0] && /^[A-Za-z][\w-]*$/.test(parts[0])) ? parts.shift() : 'task-' + (tasks.length + 1);
    const startToken = parts[0] || '';
    const durationToken = parts[1] || '';
    const durationMatch = /^(\d+(?:\.\d+)?)(d|w)$/i.exec(durationToken);
    const durationDays = durationMatch ? Number(durationMatch[1]) * (durationMatch[2].toLowerCase() === 'w' ? 7 : 1) : 1;
    const endDateToken = dateValue(durationToken);
    if (/^after\s+/i.test(startToken)) {
      pending.push({ id, title, section, status, dependency: startToken.replace(/^after\s+/i, '').trim(), durationDays });
    } else {
      const start = dateValue(startToken) || previousEnd;
      if (start == null) continue;
      const end = endDateToken ? endDateToken : start + durationDays * 86400000;
      const task = { id, title, section, status, start, end: Math.max(start + 3600000, end) };
      tasks.push(task);
      previousEnd = task.end;
    }
  }
  let remaining = pending;
  for (let pass = 0; pass < 12 && remaining.length; pass += 1) {
    const unresolved = [];
    for (const item of remaining) {
      const dependency = tasks.find(task => task.id === item.dependency);
      if (!dependency) { unresolved.push(item); continue; }
      const start = dependency.end;
      const task = { id: item.id, title: item.title, section: item.section, status: item.status, start, end: start + item.durationDays * 86400000 };
      tasks.push(task);
      previousEnd = task.end;
    }
    remaining = unresolved;
  }
  if (!tasks.length) return null;
  tasks.sort((a, b) => a.start - b.start);
  const start = Math.min(...tasks.map(task => task.start));
  const end = Math.max(...tasks.map(task => task.end));
  return { title: cleanLabel((lines.find(line => /^title\s+/i.test(line)) || '').replace(/^title\s+/i, ''), 'Zeitplan'), tasks: tasks.slice(0, 60), start, end, days: Math.max(1, Math.ceil((end - start) / 86400000)) };
}

export function parseCsvRows(source) {
  const text = String(source || '').slice(0, 1000000);
  if (!text.trim()) return null;
  const firstLine = text.split(/\r?\n/, 1)[0] || '';
  const count = delimiter => (firstLine.match(new RegExp(delimiter === '\t' ? '\\t' : delimiter === ';' ? ';' : ',', 'g')) || []).length;
  const delimiter = [';', '\t', ','].sort((a, b) => count(b) - count(a))[0];
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"' && quoted && text[index + 1] === '"') { cell += '"'; index += 1; }
    else if (char === '"') quoted = !quoted;
    else if (char === delimiter && !quoted) { row.push(cell); cell = ''; }
    else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[index + 1] === '\n') index += 1;
      row.push(cell); rows.push(row); row = []; cell = '';
      if (rows.length >= 1001) break;
    } else cell += char;
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  const normalized = rows.filter(cells => cells.some(value => String(value).trim())).slice(0, 1001).map(cells => cells.slice(0, 32));
  if (!normalized.length) return null;
  const headers = normalized[0].map((value, index) => cleanLabel(value, 'Spalte ' + (index + 1)) || ('Spalte ' + (index + 1)));
  const values = normalized.slice(1).map(cells => headers.map((header, index) => String(cells[index] ?? '')));
  return { headers, rows: values, delimiter, truncated: rows.length > 1001 };
}

export function parseDashboardSpec(source) {
  let raw;
  try { raw = JSON.parse(String(source || '')); } catch { return null; }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const metrics = Array.isArray(raw.metrics) ? raw.metrics.slice(0, 8).map(item => ({
    label: cleanLabel(item && item.label, 'Kennzahl'),
    value: cleanLabel(item && item.value, '—'),
    detail: cleanLabel(item && item.detail, ''),
    trend: cleanLabel(item && item.trend, ''),
  })) : [];
  const charts = Array.isArray(raw.charts) ? raw.charts.slice(0, 4).map(item => parseChartSpec(JSON.stringify(item))).filter(Boolean) : [];
  const cards = Array.isArray(raw.cards) ? raw.cards.slice(0, 6).map(item => ({
    title: cleanLabel(item && item.title, 'Hinweis'),
    body: cleanLabel(item && item.body, ''),
  })) : [];
  if (!metrics.length && !charts.length && !cards.length) return null;
  return { title: cleanLabel(raw.title, 'Dashboard'), subtitle: cleanLabel(raw.subtitle, ''), metrics, charts, cards };
}

export function parseInfographicSpec(source) {
  let raw;
  try { raw = JSON.parse(String(source || '')); } catch { return null; }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const stats = Array.isArray(raw.stats) ? raw.stats.slice(0, 6).map(item => ({
    label: cleanLabel(item && item.label, 'Fakt'),
    value: cleanLabel(item && item.value, '—'),
    detail: cleanLabel(item && item.detail, ''),
  })) : [];
  const steps = Array.isArray(raw.steps) ? raw.steps.slice(0, 8).map((item, index) => ({
    title: cleanLabel(item && item.title, 'Schritt ' + (index + 1)),
    description: cleanLabel(item && item.description, ''),
  })) : [];
  const highlights = Array.isArray(raw.highlights) ? raw.highlights.slice(0, 4).map(value => cleanLabel(value, '')) : [];
  if (!stats.length && !steps.length && !highlights.length) return null;
  return { title: cleanLabel(raw.title, 'Infografik'), subtitle: cleanLabel(raw.subtitle, ''), stats, steps, highlights };
}

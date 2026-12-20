import { useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeSanitize from 'rehype-sanitize';
import { parseChartSpec, parseFlowchart, parseSequenceDiagram, parseGantt, parseCsvRows, parseDashboardSpec, parseInfographicSpec } from '../utils/visualizations.mjs';

const SERIES_COLORS = ['#9A8BFF', '#58C6D9', '#77C995', '#F0B66A', '#E987A8', '#8AADEB'];

function downloadSvg(svgRef, name) {
  const svg = svgRef.current;
  if (!svg) return;
  const source = new XMLSerializer().serializeToString(svg);
  const exportStyles = '<style>.visual-node-shape{fill:#24243a;stroke:#8579dc;stroke-width:1.6}.visual-node-label{fill:#f0effa;font-size:12px;font-weight:600}.visual-edge-label{fill:#b8c2d4;font-size:10px}.visual-grid-line{stroke:#98a5be;stroke-opacity:.18;stroke-width:1;stroke-dasharray:3 5}.visual-axis-line{stroke:#aeb8cc;stroke-opacity:.42;stroke-width:1.1}.visual-axis-label{fill:#a9b3c5;font-size:10px}.visual-legend text{fill:#c4cbd9;font-size:10px}.visual-pie-total{fill:#f0effa;font-size:23px;font-weight:700}.visual-pie-subtitle{fill:#9ca8bc;font-size:10px}</style>';
  const styledSource = source.replace(/(<svg\b[^>]*>)/, '$1' + exportStyles);
  const blob = new Blob([styledSource], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function VisualFrame({ title, kind, svgRef, onDownload, children }) {
  return <section className="visual-card">
    <header className="visual-card-header">
      <span><i aria-hidden="true"/>{kind}</span>
      <strong>{title}</strong>
      <button type="button" onClick={onDownload}>SVG speichern</button>
    </header>
    <div className="visual-card-canvas">{children}</div>
  </section>;
}

function Flowchart({ graph }) {
  const svgRef = useRef(null);
  const nodeWidth = 148;
  const nodeHeight = 54;
  const pointFor = (id, edge, side) => {
    const node = graph.nodes.find(item => item.id === id);
    if (!node) return { x: 0, y: 0 };
    if (graph.direction === 'LR' || graph.direction === 'RL') {
      return { x: node.x + (side === 'from' ? nodeWidth / 2 : -nodeWidth / 2), y: node.y };
    }
    return { x: node.x, y: node.y + (side === 'from' ? nodeHeight / 2 : -nodeHeight / 2) };
  };
  const makeSvg = <svg ref={svgRef} className="visual-svg flowchart-svg" width={graph.width} height={graph.height} viewBox={'0 0 ' + graph.width + ' ' + graph.height} role="img" aria-label="Gerendertes Flussdiagramm">
    <defs><marker id="tasse-arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#9A8BFF"/></marker></defs>
    {graph.edges.map((edge, index) => {
      const start = pointFor(edge.from, edge, 'from');
      const end = pointFor(edge.to, edge, 'to');
      const middleX = (start.x + end.x) / 2;
      const middleY = (start.y + end.y) / 2;
      return <g key={'edge-' + index}>
        <path d={'M ' + start.x + ' ' + start.y + ' L ' + end.x + ' ' + end.y} fill="none" stroke="#8E8AA9" strokeWidth="1.7" markerEnd="url(#tasse-arrow)"/>
        {edge.label && <text x={middleX} y={middleY - 7} className="visual-edge-label" textAnchor="middle">{edge.label}</text>}
      </g>;
    })}
    {graph.nodes.map(node => {
      const x = node.x - nodeWidth / 2;
      const y = node.y - nodeHeight / 2;
      return <g key={node.id}>
        {node.shape === 'diamond'
          ? <polygon points={node.x + ',' + (y - 7) + ' ' + (x + nodeWidth / 2 + 8) + ',' + node.y + ' ' + node.x + ',' + (y + nodeHeight + 7) + ' ' + (x - 8) + ',' + node.y} className="visual-node-shape"/>
          : node.shape === 'circle'
            ? <ellipse cx={node.x} cy={node.y} rx="56" ry="27" className="visual-node-shape"/>
            : <rect x={x} y={y} width={nodeWidth} height={nodeHeight} rx={node.shape === 'round' ? 26 : 9} className="visual-node-shape"/>}
        <text x={node.x} y={node.y + 4} textAnchor="middle" className="visual-node-label">{node.label.length > 23 ? node.label.slice(0, 22) + '…' : node.label}</text>
      </g>;
    })}
  </svg>;
  return <VisualFrame title="Ablaufdiagramm" kind="Mermaid · Flowchart" svgRef={svgRef} onDownload={() => downloadSvg(svgRef, 'tasse-ai-flowchart.svg')}>
    {makeSvg}
  </VisualFrame>;
}

function Chart({ spec }) {
  const svgRef = useRef(null);
  const values = spec.datasets.flatMap(dataset => dataset.data).filter(Number.isFinite);
  const maximum = Math.max(1, ...values);
  const minimum = Math.min(0, ...values);
  const range = Math.max(1, maximum - minimum);
  const plot = { x: 58, y: 38, width: 620, height: 220 };
  const yFor = value => plot.y + ((maximum - value) / range) * plot.height;
  const zeroY = yFor(0);
  const labelFor = value => Number(value).toLocaleString('de-DE', { maximumFractionDigits: 2 });
  const svg = <svg ref={svgRef} className="visual-svg chart-svg" width="720" height="350" viewBox="0 0 720 350" role="img" aria-label={spec.title}>
    {spec.type !== 'pie' && <g>
      {[0, 1, 2, 3, 4].map(tick => {
        const value = minimum + (range * tick / 4);
        const y = plot.y + tick * plot.height / 4;
        return <g key={'grid-' + tick}>
          <line x1={plot.x} y1={y} x2={plot.x + plot.width} y2={y} className="visual-grid-line"/>
          <text x={plot.x - 9} y={y + 3} textAnchor="end" className="visual-axis-label">{labelFor(value)}</text>
        </g>;
      })}
      <line x1={plot.x} y1={zeroY} x2={plot.x + plot.width} y2={zeroY} className="visual-axis-line"/>
      {spec.type === 'bar' && spec.labels.map((label, index) => {
        const groupWidth = plot.width / spec.labels.length;
        const barWidth = Math.max(3, Math.min(34, groupWidth * 0.72 / spec.datasets.length));
        return <g key={'bar-group-' + index}>
          {spec.datasets.map((dataset, seriesIndex) => {
            const value = dataset.data[index] || 0;
            const y = yFor(value);
            const x = plot.x + groupWidth * index + groupWidth / 2 - (barWidth * spec.datasets.length) / 2 + seriesIndex * barWidth;
            return <rect key={'bar-' + seriesIndex} x={x} y={Math.min(y, zeroY)} width={Math.max(1, barWidth - 1)} height={Math.max(1, Math.abs(zeroY - y))} rx="3" fill={SERIES_COLORS[seriesIndex % SERIES_COLORS.length]}>
              <title>{dataset.label + ': ' + labelFor(value)}</title>
            </rect>;
          })}
          <text x={plot.x + groupWidth * index + groupWidth / 2} y="278" textAnchor="middle" className="visual-axis-label">{label.length > 12 ? label.slice(0, 11) + '…' : label}</text>
        </g>;
      })}
      {(spec.type === 'line' || spec.type === 'scatter') && spec.datasets.map((dataset, seriesIndex) => {
        const points = dataset.data.map((value, index) => {
          const x = plot.x + (spec.labels.length <= 1 ? plot.width / 2 : (plot.width * index / (spec.labels.length - 1)));
          return { x, y: yFor(value), value };
        });
        return <g key={'line-' + seriesIndex}>
          {spec.type === 'line' && <polyline points={points.map(point => point.x + ',' + point.y).join(' ')} fill="none" stroke={SERIES_COLORS[seriesIndex % SERIES_COLORS.length]} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round"/>}
          {points.map((point, index) => <circle key={'point-' + index} cx={point.x} cy={point.y} r="4" fill={SERIES_COLORS[seriesIndex % SERIES_COLORS.length]}>
            <title>{spec.labels[index] + ': ' + labelFor(point.value)}</title>
          </circle>)}
        </g>;
      })}
      {(spec.type === 'line' || spec.type === 'scatter') && spec.labels.map((label, index) => {
        const x = plot.x + (spec.labels.length <= 1 ? plot.width / 2 : (plot.width * index / (spec.labels.length - 1)));
        return <text key={'line-label-' + index} x={x} y="278" textAnchor="middle" className="visual-axis-label">{label.length > 12 ? label.slice(0, 11) + '…' : label}</text>;
      })}
    </g>}
    {spec.type === 'pie' && (() => {
      const dataset = spec.datasets[0];
      const positive = dataset.data.map(value => Math.max(0, value));
      const total = positive.reduce((sum, value) => sum + value, 0);
      const circumference = 2 * Math.PI * 86;
      let offset = 0;
      return <g>
        {positive.map((value, index) => {
          const length = total > 0 ? circumference * value / total : 0;
          const currentOffset = offset;
          offset += length;
          return <circle key={'slice-' + index} cx="350" cy="155" r="86" fill="none" stroke={SERIES_COLORS[index % SERIES_COLORS.length]} strokeWidth="48" strokeDasharray={length + ' ' + (circumference - length)} strokeDashoffset={-currentOffset} transform="rotate(-90 350 155)">
            <title>{spec.labels[index] + ': ' + labelFor(value)}</title>
          </circle>;
        })}
        <text x="350" y="151" textAnchor="middle" className="visual-pie-total">{labelFor(total)}</text>
        <text x="350" y="170" textAnchor="middle" className="visual-pie-subtitle">Gesamt</text>
      </g>;
    })()}
    <g className="visual-legend">
      {spec.datasets.map((dataset, index) => {
        const x = 58 + index * 190;
        return <g key={'legend-' + index} transform={'translate(' + x + ',316)'}>
          <rect width="9" height="9" rx="2" fill={SERIES_COLORS[index % SERIES_COLORS.length]}/>
          <text x="15" y="8">{dataset.label.slice(0, 24)}</text>
        </g>;
      })}
      {spec.type === 'pie' && spec.labels.map((label, index) => {
        const x = 58 + (index % 3) * 210;
        const y = 282 + Math.floor(index / 3) * 18;
        return <g key={'pie-label-' + index} transform={'translate(' + x + ',' + y + ')'}>
          <rect width="8" height="8" rx="2" fill={SERIES_COLORS[index % SERIES_COLORS.length]}/>
          <text x="13" y="8">{label.slice(0, 22) + ' · ' + labelFor(spec.datasets[0].data[index])}</text>
        </g>;
      })}
    </g>
  </svg>;
  return <VisualFrame title={spec.title} kind={spec.type === 'pie' ? 'Kreisdiagramm' : spec.type === 'line' ? 'Liniendiagramm' : spec.type === 'scatter' ? 'Streudiagramm' : 'Balkendiagramm'} svgRef={svgRef} onDownload={() => downloadSvg(svgRef, 'tasse-ai-diagramm.svg')}>
    {svg}
  </VisualFrame>;
}


function SequenceDiagram({ graph }) {
  const svgRef = useRef(null);
  const xFor = id => 82 + graph.participants.findIndex(person => person.id === id) * 164;
  const svg = <svg ref={svgRef} className="visual-svg sequence-svg" width={graph.width} height={graph.height} viewBox={'0 0 ' + graph.width + ' ' + graph.height} role="img" aria-label="Sequenzdiagramm">
    <defs><marker id="tasse-sequence-arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#9A8BFF"/></marker></defs>
    {graph.participants.map((person, index) => {
      const x = 82 + index * 164;
      return <g key={person.id}>
        <rect x={x - 57} y="14" width="114" height="34" rx="8" fill="#282740" stroke="#9589ed" strokeWidth="1.3"/>
        <text x={x} y="35" textAnchor="middle" fill="#f1efff" fontSize="11" fontWeight="650">{person.label}</text>
        <line x1={x} y1="49" x2={x} y2={graph.height - 18} stroke="#75829b" strokeOpacity=".65" strokeDasharray="4 5"/>
      </g>;
    })}
    {graph.messages.map((message, index) => {
      const y = 78 + index * 56;
      const start = xFor(message.from);
      const end = xFor(message.to);
      const dashed = message.arrow.includes('--');
      const reverse = end < start;
      return <g key={'message-' + index}>
        <line x1={start} y1={y} x2={end} y2={y} stroke="#9A8BFF" strokeWidth="1.7" strokeDasharray={dashed ? '5 4' : undefined} markerEnd="url(#tasse-sequence-arrow)"/>
        <text x={(start + end) / 2} y={y - 8} textAnchor="middle" fill="#cbd3e3" fontSize="10">{message.text}</text>
        {message.arrow.includes('x') && <text x={end} y={y + 4} textAnchor="middle" fill="#e99aa5" fontSize="12">×</text>}
      </g>;
    })}
  </svg>;
  return <VisualFrame title="Nachrichtenablauf" kind="Mermaid · Sequence" svgRef={svgRef} onDownload={() => downloadSvg(svgRef, 'tasse-ai-sequenz.svg')}>{svg}</VisualFrame>;
}

function GanttChart({ graph }) {
  const svgRef = useRef(null);
  const left = 205;
  const dayMs = 86400000;
  const days = Math.max(1, graph.days);
  const plotWidth = Math.min(1500, Math.max(520, days * 34));
  const width = left + plotWidth + 26;
  const rowHeight = 38;
  const top = 60;
  const height = top + graph.tasks.length * rowHeight + 20;
  const xFor = timestamp => left + ((timestamp - graph.start) / dayMs) * (plotWidth / days);
  const tickStep = Math.max(1, Math.ceil(days / 12));
  const ticks = [];
  for (let day = 0; day <= days; day += tickStep) ticks.push(day);
  if (ticks[ticks.length - 1] !== days) ticks.push(days);
  const svg = <svg ref={svgRef} className="visual-svg gantt-svg" width={width} height={height} viewBox={'0 0 ' + width + ' ' + height} role="img" aria-label="Gantt-Zeitplan">
    {ticks.map(day => {
      const x = left + day * plotWidth / days;
      const date = new Date(graph.start + day * dayMs).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', timeZone: 'UTC' });
      return <g key={'tick-' + day}>
        <line x1={x} y1="38" x2={x} y2={height - 12} stroke="#8f9bb2" strokeOpacity=".23" strokeDasharray="3 5"/>
        <text x={x + 3} y="25" fill="#aeb8ca" fontSize="9">{date}</text>
      </g>;
    })}
    {graph.tasks.map((task, index) => {
      const y = top + index * rowHeight;
      const x = xFor(task.start);
      const barWidth = Math.max(task.status === 'milestone' ? 12 : 5, (task.end - task.start) / dayMs * plotWidth / days);
      const color = task.status === 'done' ? '#66b99a' : task.status === 'crit' ? '#e38a9c' : task.status === 'active' ? '#9a8bff' : '#58afc2';
      return <g key={task.id}>
        <line x1="0" y1={y + 25} x2={width} y2={y + 25} stroke="#8f9bb2" strokeOpacity=".12"/>
        <text x="8" y={y + 16} fill="#d2d9e7" fontSize="10">{task.title.length > 27 ? task.title.slice(0, 26) + '…' : task.title}</text>
        <text x="8" y={y + 29} fill="#8390a7" fontSize="8">{task.section} · {task.status}</text>
        {task.status === 'milestone'
          ? <path d={'M ' + x + ' ' + (y + 7) + ' l 9 9 -9 9 -9 -9 z'} fill={color}/>
          : <rect x={x} y={y + 7} width={barWidth} height="18" rx="5" fill={color}><title>{task.title}</title></rect>}
      </g>;
    })}
  </svg>;
  return <VisualFrame title={graph.title} kind="Mermaid · Gantt" svgRef={svgRef} onDownload={() => downloadSvg(svgRef, 'tasse-ai-gantt.svg')}>{svg}</VisualFrame>;
}

function CsvTable({ spec }) {
  const [query, setQuery] = useState('');
  const filtered = spec.rows.filter(row => row.some(value => String(value).toLocaleLowerCase().includes(query.toLocaleLowerCase())));
  return <section className="visual-card csv-card">
    <header className="visual-card-header"><span><i aria-hidden="true"/>CSV · Datentabelle</span><strong>{filtered.length.toLocaleString('de-DE')} / {spec.rows.length.toLocaleString('de-DE')} Zeilen</strong></header>
    <div className="csv-toolbar"><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Tabelle durchsuchen …" aria-label="CSV-Tabelle durchsuchen"/><small>{spec.headers.length} Spalten{spec.truncated ? ' · Vorschau gekürzt' : ''}</small></div>
    <div className="csv-scroll"><table><thead><tr>{spec.headers.map((header, index) => <th key={'head-' + index}>{header}</th>)}</tr></thead><tbody>
      {filtered.slice(0, 200).map((row, index) => <tr key={'row-' + index}>{spec.headers.map((header, cell) => <td key={'cell-' + cell}>{row[cell] || ''}</td>)}</tr>)}
    </tbody></table></div>
    {filtered.length > 200 && <footer className="csv-footer">Es werden die ersten 200 passenden Zeilen angezeigt.</footer>}
  </section>;
}

function Dashboard({ spec }) {
  return <section className="visual-dashboard">
    <header className="visual-dashboard-heading"><div><span>LOKALES DASHBOARD</span><h3>{spec.title}</h3>{spec.subtitle && <p>{spec.subtitle}</p>}</div></header>
    {spec.metrics.length > 0 && <div className="dashboard-metrics">{spec.metrics.map((metric, index) => <article className="dashboard-metric" key={'metric-' + index}><small>{metric.label}</small><strong>{metric.value}</strong>{metric.detail && <span>{metric.detail}</span>}{metric.trend && <em>{metric.trend}</em>}</article>)}</div>}
    {spec.charts.length > 0 && <div className="dashboard-charts">{spec.charts.map((chart, index) => <Chart key={'chart-' + index} spec={chart}/>)}</div>}
    {spec.cards.length > 0 && <div className="dashboard-notes">{spec.cards.map((card, index) => <article key={'card-' + index}><strong>{card.title}</strong><p>{card.body}</p></article>)}</div>}
  </section>;
}

function Infographic({ spec }) {
  return <section className="visual-infographic">
    <header><span>INFOGRAFIK</span><h3>{spec.title}</h3>{spec.subtitle && <p>{spec.subtitle}</p>}</header>
    {spec.stats.length > 0 && <div className="infographic-stats">{spec.stats.map((stat, index) => <article key={'stat-' + index}><strong>{stat.value}</strong><span>{stat.label}</span>{stat.detail && <small>{stat.detail}</small>}</article>)}</div>}
    {spec.steps.length > 0 && <div className="infographic-steps">{spec.steps.map((step, index) => <article key={'step-' + index}><b>{index + 1}</b><div><strong>{step.title}</strong><p>{step.description}</p></div></article>)}</div>}
    {spec.highlights.length > 0 && <ul>{spec.highlights.map((highlight, index) => <li key={'highlight-' + index}>{highlight}</li>)}</ul>}
  </section>;
}

function CodeBlock({ language, code, onSaveCode }) {
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedName, setSavedName] = useState('');
  async function copy() {
    try { await navigator.clipboard.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 1200); }
    catch { setCopied(false); }
  }
  async function saveCode() {
    if (!onSaveCode || saving) return;
    setSaving(true);
    setSavedName('');
    try {
      const fileName = await onSaveCode(language, code);
      if (fileName) setSavedName(fileName);
    } finally { setSaving(false); }
  }
  return <section className="markdown-code">
    <header><span>{language || 'code'}</span><button onClick={copy}>{copied ? 'Kopiert' : 'Kopieren'}</button></header>
    <pre><code>{code}</code></pre>
    {onSaveCode && <footer className="code-save-row">
      <button onClick={saveCode} disabled={saving}>{saving ? 'Speichert …' : 'Als Datei speichern'}</button>
      {savedName && <span role="status">Gespeichert: {savedName}</span>}
    </footer>}
  </section>;
}

export default function Markdown({ children = '', onSaveCode }) {
  return <div className="markdown"><ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeSanitize]} components={{
    a({ href, children: linkChildren }) {
      const safe = href && /^(https?:|mailto:)/i.test(href);
      return safe ? <a href={href} target="_blank" rel="noopener noreferrer">{linkChildren}</a> : <span>{linkChildren}</span>;
    },
    pre({ children: codeChildren }) { return <div className="markdown-pre">{codeChildren}</div>; },
    code({ className, children: codeChildren }) {
      const match = /language-([\w-]+)/.exec(className || '');
      const language = match ? match[1].toLowerCase() : '';
      const source = String(codeChildren).replace(/\n$/, '');
      if (language === 'mermaid' || language === 'sequence' || language === 'gantt') {
        const sequence = language === 'sequence' || language === 'mermaid' ? parseSequenceDiagram(source) : null;
        if (sequence) return <SequenceDiagram graph={sequence}/>;
        const timeline = language === 'gantt' || language === 'mermaid' ? parseGantt(source) : null;
        if (timeline) return <GanttChart graph={timeline}/>;
        const graph = language === 'mermaid' ? parseFlowchart(source) : null;
        return graph ? <Flowchart graph={graph}/> : <CodeBlock language="mermaid · nicht unterstütztes Diagramm" code={source}/>;
      }
      if (language === 'chart' || language === 'tasse-chart') {
        const spec = parseChartSpec(source);
        return spec ? <Chart spec={spec}/> : <CodeBlock language="chart · ungültige Daten" code={source}/>;
      }
      if (language === 'dashboard') {
        const spec = parseDashboardSpec(source);
        return spec ? <Dashboard spec={spec}/> : <CodeBlock language="dashboard · ungültige Daten" code={source}/>;
      }
      if (language === 'infographic' || language === 'infografik') {
        const spec = parseInfographicSpec(source);
        return spec ? <Infographic spec={spec}/> : <CodeBlock language="infografik · ungültige Daten" code={source}/>;
      }
      if (language === 'csv' || language === 'tsv' || language === 'text-csv') {
        const spec = parseCsvRows(source);
        return spec ? <CsvTable spec={spec}/> : <CodeBlock language="csv · leere Daten" code={source}/>;
      }
      return match ? <CodeBlock language={language} code={source} onSaveCode={onSaveCode}/> : <code className="inline-code">{codeChildren}</code>;
    },
    table({ children: tableChildren }) { return <div className="table-wrap"><table>{tableChildren}</table></div>; },
  }}>{children}</ReactMarkdown></div>;
}

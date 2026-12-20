import { useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeSanitize from 'rehype-sanitize';
import { parseChartSpec, parseFlowchart } from '../utils/visualizations.mjs';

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
      {spec.type === 'line' && spec.datasets.map((dataset, seriesIndex) => {
        const points = dataset.data.map((value, index) => {
          const x = plot.x + (spec.labels.length <= 1 ? plot.width / 2 : (plot.width * index / (spec.labels.length - 1)));
          return { x, y: yFor(value), value };
        });
        return <g key={'line-' + seriesIndex}>
          <polyline points={points.map(point => point.x + ',' + point.y).join(' ')} fill="none" stroke={SERIES_COLORS[seriesIndex % SERIES_COLORS.length]} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round"/>
          {points.map((point, index) => <circle key={'point-' + index} cx={point.x} cy={point.y} r="4" fill={SERIES_COLORS[seriesIndex % SERIES_COLORS.length]}>
            <title>{spec.labels[index] + ': ' + labelFor(point.value)}</title>
          </circle>)}
        </g>;
      })}
      {spec.type === 'line' && spec.labels.map((label, index) => {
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
  return <VisualFrame title={spec.title} kind={spec.type === 'pie' ? 'Kreisdiagramm' : spec.type === 'line' ? 'Liniendiagramm' : 'Balkendiagramm'} svgRef={svgRef} onDownload={() => downloadSvg(svgRef, 'tasse-ai-diagramm.svg')}>
    {svg}
  </VisualFrame>;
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
      if (language === 'mermaid') {
        const graph = parseFlowchart(source);
        return graph ? <Flowchart graph={graph}/> : <CodeBlock language="mermaid · nicht unterstütztes Diagramm" code={source}/>;
      }
      if (language === 'chart' || language === 'tasse-chart') {
        const spec = parseChartSpec(source);
        return spec ? <Chart spec={spec}/> : <CodeBlock language="chart · ungültige Daten" code={source}/>;
      }
      return match ? <CodeBlock language={language} code={source} onSaveCode={onSaveCode}/> : <code className="inline-code">{codeChildren}</code>;
    },
    table({ children: tableChildren }) { return <div className="table-wrap"><table>{tableChildren}</table></div>; },
  }}>{children}</ReactMarkdown></div>;
}

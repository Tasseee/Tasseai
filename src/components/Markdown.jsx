import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeSanitize from 'rehype-sanitize';

export default function Markdown({ children = '', onSaveCode }) {
  return <div className="markdown"><ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeSanitize]} components={{
    a({ href, children: linkChildren }) {
      const safe = href && /^(https?:|mailto:)/i.test(href);
      return safe ? <a href={href} target="_blank" rel="noopener noreferrer">{linkChildren}</a> : <span>{linkChildren}</span>;
    },
    pre({ children: codeChildren }) { return <div className="markdown-pre">{codeChildren}</div>; },
    code({ className, children: codeChildren }) {
      const match = /language-([\w-]+)/.exec(className || '');
      const source = String(codeChildren).replace(/\n$/, '');
      return match ? <CodeBlock language={match[1]} code={source} onSaveCode={onSaveCode} /> : <code className="inline-code">{codeChildren}</code>;
    },
    table({ children: tableChildren }) { return <div className="table-wrap"><table>{tableChildren}</table></div>; },
  }}>{children}</ReactMarkdown></div>;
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

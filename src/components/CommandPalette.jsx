import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Search } from 'lucide-react';

export default function CommandPalette({ items, onClose, onNavigate }) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef(null);
  const previousFocusRef = useRef(typeof document === 'undefined' ? null : document.activeElement);

  useEffect(() => {
    inputRef.current?.focus();
    return () => {
      const target = previousFocusRef.current;
      if (target?.isConnected && typeof target.focus === 'function') target.focus();
    };
  }, []);
  const results = useMemo(() => {
    const term = query.trim().toLocaleLowerCase('de');
    if (!term) return items;
    return items.filter(item => (item.label + ' ' + item.description).toLocaleLowerCase('de').includes(term));
  }, [items, query]);
  const choose = item => { if (!item) return; onNavigate(item.id); onClose(); };
  const handleKeyDown = event => {
    if (event.key === 'ArrowDown') { event.preventDefault(); setActiveIndex(index => results.length ? (index + 1) % results.length : 0); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setActiveIndex(index => results.length ? (index - 1 + results.length) % results.length : 0); }
    else if (event.key === 'Home') { event.preventDefault(); setActiveIndex(0); }
    else if (event.key === 'End') { event.preventDefault(); setActiveIndex(Math.max(0, results.length - 1)); }
    else if (event.key === 'Enter') { event.preventDefault(); choose(results[activeIndex]); }
    else if (event.key === 'Escape') { event.preventDefault(); onClose(); }
  };
  return (
    <div className="command-palette-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="command-palette" role="dialog" aria-modal="true" aria-labelledby="command-palette-title" onKeyDown={event => { if (event.key === "Tab") { event.preventDefault(); event.currentTarget.querySelector("input")?.focus(); } }}>
        <div className="command-palette-search">
          <Search size={18} aria-hidden="true"/>
          <label className="sr-only" id="command-palette-title" htmlFor="command-palette-input">Tasse AI Schnellnavigation</label>
          <input ref={inputRef} id="command-palette-input" value={query} onChange={event => { setQuery(event.target.value); setActiveIndex(0); }} onKeyDown={handleKeyDown} placeholder="Bereich oder Funktion suchen …" aria-label="Bereich oder Funktion suchen" aria-controls="command-palette-results" aria-activedescendant={results[activeIndex] ? 'command-option-' + results[activeIndex].id : undefined}/>
          <kbd>ESC</kbd>
        </div>
        <div className="command-palette-caption" id="command-palette-caption">SCHNELL ZU EINEM BEREICH</div>
        <div className="command-palette-results" id="command-palette-results" role="listbox" aria-label="App-Bereiche" aria-describedby="command-palette-caption">
          {results.length ? results.map((item, index) => {
            const Icon = item.icon;
            return <button type="button" role="option" aria-selected={index === activeIndex} id={'command-option-' + item.id} className={index === activeIndex ? 'command-palette-option active' : 'command-palette-option'} tabIndex={-1} key={item.id} onMouseEnter={() => setActiveIndex(index)} onClick={() => choose(item)}>
              <span className="command-option-icon"><Icon size={17}/></span>
              <span className="command-option-copy"><strong>{item.label}</strong><small>{item.description}</small></span>
              <span className="command-option-enter">Öffnen ↵</span>
            </button>;
          }) : <div className="command-palette-empty" role="status">Kein passender Bereich gefunden.</div>}
        </div>
        <footer className="command-palette-footer"><span><kbd><ArrowUp size={10}/></kbd><kbd><ArrowDown size={10}/></kbd> Navigieren</span><span><kbd>↵</kbd> Öffnen</span><span><kbd>ESC</kbd> Schließen</span></footer>
      </section>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowRight, Check, ClipboardList, Copy, LoaderCircle, MessageSquareText, Play, RotateCcw, ShieldCheck, Sparkles, StopCircle } from 'lucide-react';
import Markdown from '../components/Markdown.jsx';
import { buildWorkAssistantMessages, SAMPLE_WORK_TICKET, WORK_ASSISTANT_TASKS } from '../utils/work-assistant.mjs';

export default function WorkAssistantView({ health }) {
  const installedModels = useMemo(
    () => (Array.isArray(health?.models) ? health.models.map(item => item.name).filter(Boolean) : []),
    [health?.models],
  );
  const [task, setTask] = useState('understand');
  const [ticket, setTicket] = useState('');
  const [additionalContext, setAdditionalContext] = useState('');
  const [model, setModel] = useState(() => {
    try { return localStorage.getItem('tasse.workModel') || ''; } catch { return ''; }
  });
  const [result, setResult] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const activeId = useRef(null);
  const pending = useRef(false);
  const completedEarly = useRef(new Set());
  const outputRef = useRef('');

  useEffect(() => {
    if (!installedModels.length) return;
    const saved = (() => { try { return localStorage.getItem('tasse.workModel') || ''; } catch { return ''; } })();
    const next = installedModels.includes(model) ? model
      : installedModels.includes(saved) ? saved
        : installedModels.includes('qwen3:4b') ? 'qwen3:4b' : installedModels[0];
    setModel(next);
    try { localStorage.setItem('tasse.workModel', next); } catch {}
  }, [installedModels, model]);

  useEffect(() => {
    if (typeof window.tasse?.onChatEvent !== 'function') return undefined;
    return window.tasse.onChatEvent(event => {
      if (!pending.current && !activeId.current) return;
      if (!activeId.current && pending.current) activeId.current = event.id;
      if (activeId.current && event.id !== activeId.current) return;

      if (event.type === 'delta') {
        outputRef.current += event.delta || '';
        setResult(outputRef.current);
        setStatus('');
      } else if (event.type === 'progress') {
        setStatus(event.progress?.message || 'Die lokale KI arbeitet …');
      } else if (event.type === 'complete' || event.type === 'cancelled') {
        if (pending.current) completedEarly.current.add(event.id);
        activeId.current = null;
        pending.current = false;
        setBusy(false);
        setStatus(event.type === 'cancelled' ? 'Analyse abgebrochen.' : 'Vorschlag fertig – bitte vor der Verwendung prüfen.');
      } else if (event.type === 'error') {
        if (pending.current) completedEarly.current.add(event.id);
        activeId.current = null;
        pending.current = false;
        setBusy(false);
        setStatus('');
        setError(event.message || 'Die lokale KI konnte die Meldung nicht auswerten.');
      }
    });
  }, []);

  async function runAssistant(event) {
    event.preventDefault();
    if (busy) return;
    setError('');
    setStatus('');
    setCopied(false);

    let requestMessages;
    try {
      requestMessages = buildWorkAssistantMessages({ task, ticket, additionalContext });
    } catch (reason) {
      setError(reason.message || 'Die Eingabe ist ungültig.');
      return;
    }

    const selectedModel = installedModels.includes(model) ? model : installedModels[0];
    if (!health?.ok || !selectedModel) {
      setError('Ollama ist nicht bereit oder es ist kein lokales Modell installiert. Öffne die Einstellungen und prüfe Ollama.');
      return;
    }

    outputRef.current = '';
    setResult('');
    setBusy(true);
    setStatus('Verbindung zur lokalen KI wird aufgebaut …');
    activeId.current = null;
    pending.current = true;

    try {
      const started = await window.tasse.startChat({
        model: selectedModel,
        mode: 'work',
        contextLength: 8192,
        thinking: true,
        maxTokens: 2600,
        messages: requestMessages,
        autoResearch: false,
        pcActionsRequested: false,
      });
      if (completedEarly.current.has(started.id)) {
        completedEarly.current.delete(started.id);
        pending.current = false;
        activeId.current = null;
      } else {
        activeId.current = started.id;
        pending.current = false;
      }
    } catch (reason) {
      pending.current = false;
      activeId.current = null;
      setBusy(false);
      setStatus('');
      setError(reason.message || 'Die lokale KI konnte nicht gestartet werden.');
    }
  }

  async function stopAssistant() {
    const id = activeId.current;
    if (!id) {
      setStatus('Die Anfrage wird noch gestartet. Bitte gleich erneut stoppen.');
      return;
    }
    try {
      await window.tasse.cancelChat(id);
    } catch (reason) {
      setError(reason.message || 'Die Analyse konnte nicht gestoppt werden.');
    }
  }

  async function copyResult() {
    if (!result.trim()) return;
    try {
      await navigator.clipboard.writeText(result);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Kopieren war nicht möglich. Markiere den Text und kopiere ihn manuell.');
    }
  }

  function loadSample() {
    if (busy) return;
    setTicket(SAMPLE_WORK_TICKET);
    setAdditionalContext('');
    setTask('understand');
    setError('');
  }

  function clearForm() {
    if (busy) return;
    setTicket('');
    setAdditionalContext('');
    setResult('');
    outputRef.current = '';
    setError('');
    setStatus('');
  }

  const selectedTask = WORK_ASSISTANT_TASKS.find(item => item.id === task);

  return <section className="work-assistant-page">
    <header className="page-topbar work-assistant-topbar">
      <div>
        <div className="eyebrow">ASSISTENT · ARBEITSPLATZ</div>
        <h1>Arbeitsassistent</h1>
      </div>
      <div className={'connection ' + (health?.ok && installedModels.length ? 'online' : 'offline')}>
        <span className="status-pip" />{health?.ok && installedModels.length ? 'Lokale KI bereit' : 'KI nicht verbunden'}
      </div>
    </header>

    <div className="work-assistant-content">
      <div className="work-assistant-intro">
        <div className="work-assistant-icon"><ClipboardList size={23}/></div>
        <div>
          <h2>Tickets und Arbeitsmeldungen schneller bearbeiten</h2>
          <p>Text einfügen, gewünschte Hilfe auswählen und einen prüfbaren Entwurf von deiner lokalen KI erhalten.</p>
        </div>
      </div>

      <div className="work-privacy-notice" role="note">
        <ShieldCheck size={17}/>
        <div><strong>Datenschutz beachten</strong><span>Die Eingabe wird an Ollama auf diesem PC gesendet. Nutze echte Firmen- oder GSI-Daten nur, wenn eure IT-Richtlinien und die zuständige Stelle das ausdrücklich erlauben. Keine Passwörter oder Zugangsdaten einfügen.</span></div>
      </div>

      <div className="work-assistant-grid">
        <form className="work-ticket-panel" onSubmit={runAssistant}>
          <div className="work-panel-heading"><span><ClipboardList size={15}/> MELDUNG / TICKET</span><button type="button" className="work-text-button" onClick={loadSample} disabled={busy}>Beispiel laden</button></div>
          <label className="work-field-label" htmlFor="work-ticket-text">Tickettext oder Aufgabenbeschreibung</label>
          <textarea
            id="work-ticket-text"
            className="work-ticket-input"
            value={ticket}
            onChange={event => setTicket(event.target.value)}
            placeholder="Füge hier eine anonymisierte Meldung ein …"
            maxLength={20000}
            required
          />
          <div className="work-character-count">{ticket.length.toLocaleString('de-DE')} / 20.000 Zeichen</div>
          <label className="work-field-label" htmlFor="work-additional-context">Zusatzinformationen (optional)</label>
          <textarea
            id="work-additional-context"
            className="work-context-input"
            value={additionalContext}
            onChange={event => setAdditionalContext(event.target.value)}
            placeholder="Zum Beispiel: Was wurde bereits geprüft? Welche Rückmeldung wird benötigt?"
            maxLength={4000}
            rows={3}
          />

          <div className="work-panel-heading work-task-heading"><span><Sparkles size={15}/> WAS SOLL TASSE AI TUN?</span></div>
          <div className="work-task-options" role="group" aria-label="Arbeitsaufgabe">
            {WORK_ASSISTANT_TASKS.map(item => <button
              type="button"
              key={item.id}
              className={'work-task-option' + (task === item.id ? ' active' : '')}
              onClick={() => setTask(item.id)}
              disabled={busy}
              aria-pressed={task === item.id}
            >
              <strong>{item.label}</strong><small>{item.description}</small>
            </button>)}
          </div>

          <div className="work-run-row">
            <label className="work-model-field">Lokales Modell
              <select value={model} onChange={event => {
                setModel(event.target.value);
                try { localStorage.setItem('tasse.workModel', event.target.value); } catch {}
              }} disabled={!installedModels.length || busy}>
                {installedModels.length
                  ? installedModels.map(name => <option key={name} value={name}>{name}</option>)
                  : <option value="">Kein Modell installiert</option>}
              </select>
            </label>
            <div className="work-run-actions">
              <button type="button" className="work-clear-button" onClick={clearForm} disabled={busy}><RotateCcw size={14}/> Leeren</button>
              {busy
                ? <button type="button" className="work-run-button stop" onClick={() => void stopAssistant()}><StopCircle size={15}/> Stoppen</button>
                : <button type="submit" className="work-run-button" disabled={!ticket.trim() || !health?.ok || !installedModels.length}><Play size={14} fill="currentColor"/> Analysieren</button>}
            </div>
          </div>
          {(error || status) && <div className={error ? 'work-feedback error' : 'work-feedback'} role="status">{error ? <AlertTriangle size={14}/> : <LoaderCircle size={14} className={busy ? 'spin' : ''}/>}<span>{error || status}</span></div>}
        </form>

        <section className="work-result-panel" aria-live="polite">
          <div className="work-panel-heading"><span><MessageSquareText size={15}/> ERGEBNIS</span>
            <button type="button" className="work-copy-button" onClick={() => void copyResult()} disabled={!result.trim()}>{copied ? <Check size={14}/> : <Copy size={14}/>} {copied ? 'Kopiert' : 'Kopieren'}</button>
          </div>
          {result.trim()
            ? <div className="work-result-content"><Markdown>{result}</Markdown></div>
            : <div className="work-result-empty">
                <div className="work-result-orb"><Sparkles size={22}/></div>
                <h3>Dein Ergebnis erscheint hier</h3>
                <p>Wähle links eine Aufgabe und starte die Analyse. Tasse AI erstellt nur einen Vorschlag – prüfen und freigeben musst du ihn selbst.</p>
                <div className="work-result-hint"><ArrowRight size={14}/> Beginne am besten mit „Ticket verstehen“.</div>
              </div>}
          {result.trim() && !busy && <div className="work-result-disclaimer"><ShieldCheck size={14}/> KI-Entwurf: Fakten, Zuständigkeit und Richtlinien bitte selbst prüfen.</div>}
        </section>
      </div>

      <div className="work-assistant-footer"><AlertTriangle size={14}/> Noch keine Znuny-/GSI-Anbindung. Der Arbeitsassistent erstellt ausschließlich lokale Textvorschläge und nimmt keine Änderungen an Tickets vor.</div>
    </div>
  </section>;
}

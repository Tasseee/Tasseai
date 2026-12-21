import { useEffect, useMemo, useState } from 'react';
import { Eye, FileText, Files, Pencil, Plus, Save, Trash2, Upload } from 'lucide-react';
import Markdown from '../components/Markdown.jsx';
import { ARTIFACTS_CHANGED_EVENT, createArtifact, createArtifacts, deleteArtifact, listArtifacts, updateArtifact } from '../utils/artifacts-store.mjs';

const EXPORT_FORMATS = ['docx', 'pdf', 'pptx', 'xlsx'];

export default function ArtifactsView() {
  const [items, setItems] = useState(() => listArtifacts());
  const [selectedId, setSelectedId] = useState(() => listArtifacts()[0]?.id || '');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [mode, setMode] = useState('edit');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState('');
  const [importing, setImporting] = useState(false);
  const selected = useMemo(() => items.find(item => item.id === selectedId) || null, [items, selectedId]);

  function refresh() {
    const next = listArtifacts();
    setItems(next);
    setSelectedId(current => next.some(item => item.id === current) ? current : (next[0]?.id || ''));
  }

  useEffect(() => {
    const update = () => refresh();
    window.addEventListener(ARTIFACTS_CHANGED_EVENT, update);
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener(ARTIFACTS_CHANGED_EVENT, update);
      window.removeEventListener('storage', update);
    };
  }, []);

  useEffect(() => {
    setTitle(selected ? selected.title : '');
    setContent(selected ? selected.content : '');
    setMode('edit');
    setNotice('');
    setError('');
  }, [selectedId]);

  function confirmDiscardDraft(action) {
    if (!dirty) return true;
    return window.confirm(`Du hast ungespeicherte Änderungen. Möchtest du sie verwerfen und ${action}?`);
  }
  function selectArtifact(id) {
    if (id === selectedId || !confirmDiscardDraft('einen anderen Entwurf öffnen')) return;
    setSelectedId(id);
  }

  function createNew() {
    if (!confirmDiscardDraft('einen neuen Entwurf erstellen')) return;
    try {
      const item = createArtifact('# Neuer Entwurf\n\nBeginne hier mit deinem Inhalt.', 'Neuer Entwurf');
      refresh();
      setSelectedId(item.id);
      setNotice('Neuer Entwurf wurde lokal angelegt.');
      setError('');
    } catch (reason) { setError(reason.message || 'Der Entwurf konnte nicht angelegt werden.'); }
  }
  function save() {
    if (!selected) return;
    try {
      const updated = updateArtifact(selected.id, { title, content });
      setItems(listArtifacts());
      setTitle(updated.title);
      setNotice('Änderungen lokal gespeichert.');
      setError('');
    } catch (reason) { setError(reason.message || 'Änderungen konnten nicht gespeichert werden.'); }
  }
  function remove() {
    if (!selected || !confirmDiscardDraft('diesen Entwurf löschen') || !window.confirm('Dieses Artefakt wirklich löschen?')) return;
    deleteArtifact(selected.id);
    refresh();
    setNotice('Artefakt gelöscht.');
  }
  async function importCsv() {
    if (!confirmDiscardDraft('CSV-Dateien importieren')) return;
    setImporting(true);
    setError('');
    setNotice('');
    try {
      const attachments = await window.tasse.pickChatFiles();
      const csvFiles = (Array.isArray(attachments) ? attachments : []).filter(file =>
        file && file.kind === 'text' && typeof file.content === 'string'
        && /\.(csv|tsv)$/i.test(String(file.name || '')));
      if (!csvFiles.length) {
        setError('Keine lesbare CSV- oder TSV-Datei ausgewählt. Bitte wähle eine UTF-8-Datei aus.');
        return;
      }
      const created = createArtifacts(csvFiles.map(file => ({ content: file.content, title: file.name || 'Import.csv' })));
      refresh();
      setSelectedId(created[0].id);
      setNotice(created.length + ' CSV-Datei' + (created.length === 1 ? '' : 'en') + ' lokal importiert.');
    } catch (reason) {
      setError(reason.message || 'Die CSV-Datei konnte nicht importiert werden.');
    } finally {
      setImporting(false);
    }
  }

  async function exportAs(format) {
    if (!selected) return;
    setExporting(format);
    setNotice('');
    setError('');
    try {
      const result = await window.tasse.exportArtifact({ title, content, format });
      if (result) setNotice(result.fileName + ' wurde gespeichert.');
    } catch (reason) { setError(reason.message || (format.toUpperCase() + '-Export fehlgeschlagen.')); }
    finally { setExporting(''); }
  }
  const dirty = Boolean(selected && (title !== selected.title || content !== selected.content));
  const previewContent = selected && /\.(csv|tsv)$/i.test(selected.title)
    ? String.fromCharCode(96).repeat(3) + 'csv\n' + content + '\n' + String.fromCharCode(96).repeat(3)
    : content || '*Noch kein Inhalt.*';

  return <section className="artifacts-page">
    <header className="artifacts-header">
      <div>
        <span className="artifacts-eyebrow"><Files size={13}/> DEIN ARBEITSBEREICH</span>
        <h1>Artefakte</h1>
        <p>Texte, Konzepte, Tabellen und Präsentationen lokal bearbeiten und exportieren.</p>
      </div>
      <div className="artifacts-header-actions"><button type="button" onClick={() => void importCsv()} disabled={importing}><Upload size={13}/> {importing ? 'Importiert …' : 'CSV importieren'}</button><button type="button" className="primary-button" onClick={createNew}><Plus size={14}/> Neues Artefakt</button></div>
    </header>
    <div className="artifacts-workspace">
      <aside className="artifacts-library">
        <div className="artifacts-library-heading"><strong>Gespeicherte Artefakte</strong><span>{items.length}</span></div>
        {items.length ? <div className="artifacts-list">{items.map(item => <button type="button" key={item.id} className={'artifact-list-item' + (item.id === selectedId ? ' active' : '')} onClick={() => selectArtifact(item.id)}>
          <FileText size={15}/><span><strong>{item.title}</strong><small>{new Date(item.updatedAt).toLocaleDateString('de-DE')} · {item.content.length.toLocaleString('de-DE')} Zeichen</small></span>
        </button>)}</div> : <div className="artifacts-empty-library"><Files size={24}/><p>Noch keine Artefakte gespeichert.</p><small>Speichere eine Chat-Antwort über „In Artefakten speichern“.</small></div>}
      </aside>
      <main className="artifact-editor">
        {selected ? <>
          <div className="artifact-editor-top">
            <label><span>TITEL</span><input value={title} onChange={event => setTitle(event.target.value)} maxLength={90} placeholder="Titel des Artefakts"/></label>
            <div className="artifact-editor-actions">
              <button type="button" onClick={save} disabled={!dirty}><Save size={13}/> Speichern</button>
              <button type="button" className="danger" onClick={remove}><Trash2 size={13}/> Löschen</button>
            </div>
          </div>
          <div className="artifact-mode-tabs">
            <button type="button" className={mode === 'edit' ? 'active' : ''} onClick={() => setMode('edit')}><Pencil size={12}/> Bearbeiten</button>
            <button type="button" className={mode === 'preview' ? 'active' : ''} onClick={() => setMode('preview')}><Eye size={12}/> Vorschau</button>
          </div>
          {mode === 'edit' ? <textarea className="artifact-text-editor" value={content} onChange={event => setContent(event.target.value)} spellCheck={false} aria-label="Artefakt bearbeiten"/> : <div className="artifact-markdown-preview"><Markdown>{previewContent}</Markdown></div>}
          <footer className="artifact-export-footer">
            <div><strong>Exportieren</strong><small>Lokale Dateierstellung ohne Cloud-Dienst</small></div>
            <div className="artifact-export-buttons">{EXPORT_FORMATS.map(format => <button type="button" key={format} disabled={Boolean(exporting)} onClick={() => void exportAs(format)}>{exporting === format ? 'Erstellt …' : format.toUpperCase()}</button>)}</div>
          </footer>
        </> : <div className="artifact-no-selection"><Files size={30}/><h2>Dein Artefaktbereich</h2><p>Erstelle einen Entwurf oder speichere eine Chat-Antwort, um sie hier weiterzubearbeiten.</p><button type="button" className="primary-button" onClick={createNew}><Plus size={14}/> Erstes Artefakt erstellen</button></div>}
        {(notice || error) && <div className={error ? 'artifact-message error' : 'artifact-message'} role="status">{error || notice}</div>}
      </main>
    </div>
  </section>;
}

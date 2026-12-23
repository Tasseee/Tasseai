import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, ExternalLink, Film, FolderOpen, ImagePlus, RefreshCw, Save, Search, SlidersHorizontal, Sparkles, Square, Video, WandSparkles } from 'lucide-react';
import { buildImagePrompt } from '../utils/chat-workflows.mjs';
import '../integrations.css';
import { INTEGRATIONS_CHANGED_EVENT, readEnabledIntegrations } from '../utils/integration-preferences.mjs';

const STYLES = [
  ['standard', 'Freie Gestaltung'],
  ['realistic', 'Fotorealistisch'],
  ['cinematic', 'Cinematic'],
  ['illustration', 'Illustration'],
  ['anime', 'Anime'],
  ['watercolor', 'Aquarell'],
  ['threeD', '3D-Render'],
  ['product', 'Produktfotografie'],
  ['logo', 'Logo / Icon'],
  ['pixel', 'Pixel-Art'],
  ['blocky', 'Voxel / Blockig'],
];
const FORMATS = [
  ['square', 'Quadrat · 1:1', 768, 768],
  ['landscape', 'Querformat · 16:9', 1024, 576],
  ['portrait', 'Hochformat · 9:16', 576, 1024],
];

export default function ImageStudioView({ onOpenSettings }) {
  const [prompt, setPrompt] = useState('');
  const [negativePrompt, setNegativePrompt] = useState('unscharf, pixelig, textfehler, wasserzeichen');
  const [style, setStyle] = useState('realistic');
  const [format, setFormat] = useState('square');
  const [steps, setSteps] = useState('25');
  const [status, setStatus] = useState(null);
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [image, setImage] = useState('');
  const [imagePrompt, setImagePrompt] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [integrationsStatus, setIntegrationsStatus] = useState({ credentials: {} });
  const [selectedIntegrations, setSelectedIntegrations] = useState(() => readEnabledIntegrations());
  const [cloudMode, setCloudMode] = useState('image');
  const [cloudModel, setCloudModel] = useState('fal-ai/flux/schnell');
  const [cloudPrompt, setCloudPrompt] = useState('');
  const [cloudConsent, setCloudConsent] = useState(false);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudResult, setCloudResult] = useState(null);
  const [cloudError, setCloudError] = useState('');
  const [stockQuery, setStockQuery] = useState('');
  const [stockType, setStockType] = useState('videos');
  const [stockResults, setStockResults] = useState(null);
  const [stockBusy, setStockBusy] = useState(false);
  const [stockError, setStockError] = useState('');
  const serverConnected = Boolean(status?.local);
  const modelReady = status?.modelReady !== false;
  const canGenerate = serverConnected && modelReady;

  const refreshStatus = useCallback(async () => {
    setChecking(true);
    setError('');
    try {
      const result = await window.tasse.imageStatus();
      setStatus(result || { local: false });
      return result;
    } catch (e) {
      setStatus({ local: false, message: e.message || 'Der lokale Bildserver antwortet nicht.' });
      return { local: false };
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  useEffect(() => {
    let active = true;
    const syncSelection = () => setSelectedIntegrations(readEnabledIntegrations());
    window.addEventListener(INTEGRATIONS_CHANGED_EVENT, syncSelection);
    window.addEventListener('storage', syncSelection);
    window.tasse.integrationStatus()
      .then(result => { if (active) setIntegrationsStatus(result || { credentials: {} }); })
      .catch(() => { if (active) setIntegrationsStatus({ credentials: {} }); });
    return () => {
      active = false;
      window.removeEventListener(INTEGRATIONS_CHANGED_EVENT, syncSelection);
      window.removeEventListener('storage', syncSelection);
    };
  }, []);

  async function generate() {
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt || busy || !status?.local) return;
    const selectedFormat = FORMATS.find(item => item[0] === format) || FORMATS[0];
    setBusy(true);
    setError('');
    setNotice('');
    setImage('');
    try {
      const result = await window.tasse.generateImage({
        prompt: buildImagePrompt(cleanPrompt, style),
        negativePrompt,
        width: selectedFormat[2],
        height: selectedFormat[3],
        steps: Number(steps),
        cfgScale: 7,
        seed: -1,
      });
      if (typeof result !== 'string' || !/^data:image\/png;base64,/i.test(result)) {
        throw new Error('Der lokale Bildserver hat kein gültiges PNG zurückgegeben.');
      }
      setImage(result);
      setImagePrompt(cleanPrompt);
      setNotice('Bild fertig – es wurde lokal auf diesem PC erstellt.');
    } catch (e) {
      setError(e.message || 'Das Bild konnte nicht erstellt werden.');
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    try {
      await window.tasse.cancelImage();
      setNotice('Bildgenerierung wurde abgebrochen.');
    } catch (e) {
      setError(e.message || 'Der Bildauftrag konnte nicht abgebrochen werden.');
    }
  }

  async function openImageFolder() {
    setError('');
    try {
      await window.tasse.openGeneratedImagesFolder();
      setNotice('Bilder/Tasse AI wurde im Explorer geöffnet.');
    } catch (e) {
      setError(e.message || 'Der Bilderordner konnte nicht geöffnet werden.');
    }
  }

  async function generateCloudMedia() {
    if (!selectedIntegrations.includes('fal') || !cloudPrompt.trim() || !cloudConsent || cloudBusy || !integrationsStatus.credentials?.fal) return;
    setCloudBusy(true);
    setCloudError('');
    setCloudResult(null);
    setError('');
    setNotice('');
    try {
      const result = await window.tasse.generateFalMedia({
        mode: cloudMode,
        model: cloudModel,
        prompt: cloudPrompt.trim(),
        confirmCostAndPrivacy: true,
      });
      setCloudResult(result);
      setNotice((cloudMode === 'video' ? 'KI-Video' : 'KI-Bild') + ' wurde erzeugt und lokal gespeichert: ' + result.fileName);
    } catch (reason) {
      setCloudError(reason.message || 'Die Cloud-Generierung ist fehlgeschlagen.');
    } finally {
      setCloudBusy(false);
    }
  }

  async function searchStockMedia() {
    if (!selectedIntegrations.includes('pexels') || !stockQuery.trim() || stockBusy || !integrationsStatus.credentials?.pexels) return;
    setStockBusy(true);
    setStockError('');
    setStockResults(null);
    try {
      const result = await window.tasse.searchPexelsMedia({ query: stockQuery.trim(), type: stockType });
      setStockResults(result);
    } catch (reason) {
      setStockError(reason.message || 'Die Pexels-Suche ist fehlgeschlagen.');
    } finally {
      setStockBusy(false);
    }
  }

  async function openCloudFolder() {
    try {
      await window.tasse.openCloudOutputFolder();
    } catch (reason) {
      setCloudError(reason.message || 'Der Cloud-Medienordner konnte nicht geöffnet werden.');
    }
  }

  async function saveImage() {
    if (!image || saving) return;
    setSaving(true);
    setError('');
    try {
      const result = await window.tasse.saveGeneratedImage({ imageData: image, prompt: imagePrompt });
      setNotice('Gespeichert in „Bilder/Tasse AI“: ' + result.fileName);
    } catch (e) {
      setError(e.message || 'Das Bild konnte nicht gespeichert werden.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="image-studio-page">
      <header className="page-topbar">
        <div><div className="eyebrow">KREATIVSTUDIO</div><h1>Bilder erstellen</h1><p className="topbar-subtitle">Lokale Bildgenerierung mit Forge oder Stable Diffusion WebUI.</p></div>
        <div className="topbar-actions">
          <span className={`connection ${canGenerate ? 'online' : 'offline'}`}>{!serverConnected ? 'Bildserver offline' : status?.modelReady === false ? 'Bildmodell fehlt' : status?.modelReady === true ? 'Bildserver bereit' : 'API verbunden'}</span>
          <button className="secondary-button" onClick={() => void refreshStatus()} disabled={checking}><RefreshCw size={13}/>{checking ? 'Prüfe …' : 'Server prüfen'}</button>
        </div>
      </header>

      <div className="image-studio-layout">
        <section className="settings-card image-studio-controls">
          <div className="settings-title">
            <div className="settings-icon purple"><WandSparkles size={18}/></div>
            <div><h2>Dein Bild</h2><p>Beschreibe Motiv, Perspektive, Licht und Stimmung.</p></div>
          </div>
          <label className="image-studio-field">
            <span>Prompt</span>
            <textarea value={prompt} onChange={event => setPrompt(event.target.value)} maxLength={2000} rows={6} placeholder="Zum Beispiel: Ein kleiner Fuchs sitzt in einer gemütlichen Bibliothek, warmes Fensterlicht, detailreiche Illustration …" disabled={busy}/>
            <small>{prompt.length.toLocaleString('de-DE')} / 2.000 Zeichen</small>
          </label>
          <label className="image-studio-field">
            <span>Stil</span>
            <select value={style} onChange={event => setStyle(event.target.value)} disabled={busy}>
              {STYLES.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
            </select>
          </label>
          <div className="image-studio-two-fields">
            <label className="image-studio-field">
              <span>Format</span>
              <select value={format} onChange={event => setFormat(event.target.value)} disabled={busy}>
                {FORMATS.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
              </select>
            </label>
            <label className="image-studio-field">
              <span>Qualität / Schritte</span>
              <select value={steps} onChange={event => setSteps(event.target.value)} disabled={busy}>
                <option value="18">Schnell · 18</option>
                <option value="25">Ausgewogen · 25</option>
                <option value="32">Detail · 32</option>
                <option value="40">Hoch · 40</option>
                <option value="50">Sehr hoch · 50</option>
              </select>
            </label>
          </div>
          <details className="image-studio-advanced">
            <summary><SlidersHorizontal size={13}/> Erweiterte Einstellungen</summary>
            <label className="image-studio-field">
              <span>Negative Prompt <small>Was möglichst nicht im Bild erscheinen soll.</small></span>
              <textarea value={negativePrompt} onChange={event => setNegativePrompt(event.target.value)} rows={3} maxLength={1000} disabled={busy}/>
            </label>
          </details>
          {error && <div className="inline-error" role="alert">{error}</div>}
          {notice && <div className="inline-notice" role="status">{notice}</div>}
          <div className="image-studio-actions">
            <button className="primary-button" onClick={() => void generate()} disabled={!canGenerate || busy || !prompt.trim()}>
              <Sparkles size={15}/>{busy ? 'Erstelle Bild …' : 'Bild erstellen'}
            </button>
            {busy && <button className="secondary-button" onClick={() => void cancel()}><Square size={13}/> Abbrechen</button>}
          </div>
          <p className="settings-footnote">Die Bilder werden lokal über {status?.provider || 'Forge / Stable Diffusion WebUI'} erzeugt. Tasse AI sendet deinen Prompt nicht an einen Cloud-Bilddienst.{status?.modelCount > 0 ? ` ${status.modelCount} Bildmodell(e) erkannt.` : ''} Das Chatmodell Qwen erzeugt selbst keine Bilder; dafür wird ein separates Diffusionsmodell benötigt.</p>
        </section>

        <section className="settings-card image-studio-preview">
          <div className="settings-title">
            <div className="settings-icon blue"><ImagePlus size={18}/></div>
            <div><h2>Vorschau</h2><p>{image ? 'Fertiges Bild' : busy ? 'Dein Bild wird gerade erzeugt …' : 'Dein Ergebnis erscheint hier.'}</p></div>
          </div>
          {image ? (
            <figure className="image-studio-result">
              <img src={image} alt={imagePrompt || 'Lokal erzeugtes Bild'}/>
              <figcaption>{imagePrompt}</figcaption>
            </figure>
          ) : (
            <div className={`image-studio-empty ${busy ? 'working' : ''}`}>
              {busy ? <><div className="image-studio-spinner"><Sparkles size={25}/></div><strong>Dein Bild entsteht</strong><span>Die lokale Bild-KI rendert gerade dein Motiv.</span></> : <><ImagePlus size={42}/><strong>Noch kein Bild erstellt</strong><span>Gib links eine Beschreibung ein und starte die Generierung.</span></>}
            </div>
          )}
          {image && <div className="image-studio-result-actions">
            <button className="approve-button" onClick={() => void saveImage()} disabled={saving}><Save size={13}/>{saving ? 'Speichere …' : 'In Bilder/Tasse AI speichern'}</button>
            <a href={image} download="tasse-ai-bild.png" className="secondary-button">PNG herunterladen</a>
            <button type="button" className="secondary-button" onClick={() => void openImageFolder()}>Bilderordner öffnen</button>
          </div>}
          {(!status?.local || status?.modelReady === false) && <div className="image-studio-offline">
            <strong>{status?.local ? 'Bildmodell fehlt noch' : 'Lokaler Bildserver nicht gefunden'}</strong>
            <p>{status?.message || 'Starte Forge oder Stable Diffusion WebUI mit aktivierter API.'}</p>
            {status?.local ? (
              <ol>
                <li>Eine kompatible SD-Checkpoint-Datei (<code>.safetensors</code> oder <code>.ckpt</code>) herunterladen.</li>
                <li>Die Datei in <code>models/Stable-diffusion</code> im Forge-Ordner legen.</li>
                <li>Forge neu starten und oben „Server prüfen“ auswählen.</li>
              </ol>
            ) : (
              <ol>
                <li>Forge auf diesem PC installieren und einmal starten.</li>
                <li>Die WebUI mit aktivierter <code>--api</code>-Schnittstelle starten.</li>
                <li>Port 7860, 7861 oder 7862 verwenden und oben „Server prüfen“ auswählen.</li>
              </ol>
            )}
            <div className="image-studio-actions">
              {!status?.local && <a className="secondary-button" href="https://github.com/lllyasviel/stable-diffusion-webui-forge" target="_blank" rel="noreferrer">Offizielle Forge-Installation öffnen</a>}
              <button className="quiet-button" onClick={onOpenSettings}>Zu den Einstellungen</button>
            </div>
          </div>}
        </section>
      </div>

      <section className="settings-card cloud-media-studio">
        <div className="settings-title">
          <div className="settings-icon purple"><Film size={18}/></div>
          <div><h2>Cloud-Bild- und Videogenerator</h2><p>Mehrere Bild- und Videomodelle über eine gemeinsame API auswählen.</p></div>
          <span className={integrationsStatus.credentials?.fal ? 'connection online' : 'connection offline'}>{integrationsStatus.credentials?.fal ? 'fal verbunden' : 'API-Key fehlt'}</span>
        </div>
        <div className="cloud-media-grid">
          <div className="integration-tool-card">
            <label className="image-studio-field">
              <span>Generierungsart</span>
              <select value={cloudMode} onChange={event => {
                const nextMode = event.target.value;
                setCloudMode(nextMode);
                setCloudModel(nextMode === 'video' ? 'fal-ai/veo3.1/fast' : 'fal-ai/flux/schnell');
                setCloudResult(null);
              }} disabled={cloudBusy}>
                <option value="image">Bild generieren</option>
                <option value="video">Video generieren</option>
              </select>
            </label>
            <label className="image-studio-field">
              <span>KI-Modell</span>
              <select value={cloudModel} onChange={event => setCloudModel(event.target.value)} disabled={cloudBusy}>
                {cloudMode === 'image' ? <>
                  <option value="fal-ai/flux/schnell">FLUX Schnell · Bild</option>
                  <option value="fal-ai/flux-2">FLUX 2 · Bild</option>
                  <option value="blackforestlabs/flux-3/text-to-image">FLUX 3 · Bild</option>
                </> : <>
                  <option value="fal-ai/veo3.1/fast">Veo 3.1 Fast · Video</option>
                  <option value="fal-ai/veo3.1">Veo 3.1 · Video</option>
                  <option value="fal-ai/ovi">Ovi · Video</option>
                </>}
              </select>
            </label>
            <label className="image-studio-field">
              <span>Prompt</span>
              <textarea rows={5} maxLength={3000} value={cloudPrompt} onChange={event => setCloudPrompt(event.target.value)} placeholder={cloudMode === 'video' ? 'Beschreibe die Szene, Bewegung, Kameraführung und Stimmung …' : 'Beschreibe das Motiv, Licht, Perspektive und Stil …'} disabled={cloudBusy}/>
              <small>{cloudPrompt.length.toLocaleString('de-DE')} / 3.000 Zeichen</small>
            </label>
            <label className="integration-consent">
              <input type="checkbox" checked={cloudConsent} onChange={event => setCloudConsent(event.target.checked)} disabled={cloudBusy}/>
              <span>Ich habe verstanden, dass Prompt und Auftrag an einen Cloud-Dienst gesendet werden und Kosten entstehen können. Die Person, die das API-Konto bezahlt, hat diesen Auftrag freigegeben.</span>
            </label>
            <button type="button" className="primary-button" onClick={() => void generateCloudMedia()} disabled={!selectedIntegrations.includes('fal') || !integrationsStatus.credentials?.fal || !cloudPrompt.trim() || !cloudConsent || cloudBusy}>
              {cloudMode === 'video' ? <Video size={14}/> : <ImagePlus size={14}/>}
              {cloudBusy ? 'Generierung läuft …' : cloudMode === 'video' ? 'Video generieren' : 'Bild generieren'}
            </button>
            {cloudBusy && <small>Der Auftrag läuft in der Cloud. Je nach Modell kann die Erstellung einige Minuten dauern.</small>}
            {cloudError && <p className="virus-total-warning"><AlertTriangle size={13}/>{cloudError}</p>}
            {cloudResult && <div className="integration-success">
              Fertig: {cloudResult.fileName} · {(cloudResult.bytes / 1024 / 1024).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB.
              {cloudResult.inferenceSeconds ? ' Generierungszeit: ' + cloudResult.inferenceSeconds.toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' s.' : ''}
              <div className="cloud-media-actions"><button type="button" className="secondary-button" onClick={() => void openCloudFolder()}><FolderOpen size={12}/> Gespeicherten Ordner öffnen</button></div>
            </div>}
            {!selectedIntegrations.includes('fal') && <small>fal ist aktuell abgewählt. Aktiviere den Dienst unter Einstellungen → Creator-, Workflow- und KI-APIs → Verbindungen auswählen.</small>}
            {selectedIntegrations.includes('fal') && !integrationsStatus.credentials?.fal && <small>Trage deinen fal API-Key unter Einstellungen → Creator-, Workflow- und KI-APIs ein.</small>}
            <small>Cloud-Modelle sind nutzungsabhängig abgerechnet. Vorher Preise und Limits im <a href="https://fal.ai/pricing" target="_blank" rel="noreferrer">fal-Preismodell</a> ansehen.</small>
          </div>
          <div className="cloud-media-preview">
            {cloudResult ? <>
              <strong>{cloudResult.mode === 'video' ? 'Erzeugtes Video' : 'Erzeugtes Bild'} · {cloudResult.model}</strong>
              {cloudResult.mode === 'video'
                ? <video controls playsInline src={cloudResult.previewUrl}/>
                : <img src={cloudResult.previewUrl} alt={cloudPrompt || 'Cloud-generiertes Bild'}/>}
              <small>Eine lokale Kopie liegt unter Bilder/Tasse AI/Cloud. Die Vorschau kommt vom Anbieter-CDN.</small>
            </> : <div className="cloud-empty"><Sparkles size={32}/><strong>Noch kein Cloud-Medium erstellt</strong><span>Wähle links Bild oder Video und beschreibe dein Motiv.</span></div>}
          </div>
        </div>
      </section>

      <section className="settings-card pexels-library">
        <div className="settings-title">
          <div className="settings-icon blue"><Search size={18}/></div>
          <div><h2>Pexels – Bild- und Video-Suche</h2><p>Stock-Fotos und B-Roll für deine Projekte finden.</p></div>
          <span className={integrationsStatus.credentials?.pexels ? 'connection online' : 'connection offline'}>{integrationsStatus.credentials?.pexels ? 'Pexels verbunden' : 'API-Key fehlt'}</span>
        </div>
        <div className="integration-inline-controls">
          <input value={stockQuery} onChange={event => setStockQuery(event.target.value)} placeholder="z. B. gaming, city at night, nature" aria-label="Pexels-Suchbegriff"/>
          <select value={stockType} onChange={event => setStockType(event.target.value)}><option value="videos">Videos / B-Roll</option><option value="photos">Fotos</option></select>
          <button type="button" className="secondary-button" onClick={() => void searchStockMedia()} disabled={!selectedIntegrations.includes('pexels') || !integrationsStatus.credentials?.pexels || !stockQuery.trim() || stockBusy}><Search size={12}/>{stockBusy ? 'Suche …' : 'Suchen'}</button>
        </div>
        {stockError && <p className="virus-total-warning">{stockError}</p>}
        {stockResults && <div className="pexels-card-grid">
          {stockResults.items.map(item => <a className="pexels-card" key={item.id} href={item.pageUrl} target="_blank" rel="noreferrer">
            <img src={item.previewUrl} alt={item.alt || item.photographer || item.userName || 'Pexels-Medium'}/>
            <span>{stockResults.type === 'photos' ? 'Foto' : 'Video'} · {item.photographer || item.userName || 'Pexels-Creator'} · Original öffnen <ExternalLink size={10}/></span>
          </a>)}
          {!stockResults.items.length && <small>Keine Treffer gefunden.</small>}
        </div>}
        <p className="settings-footnote">Bitte die Medien auf Pexels öffnen, Lizenz und Verwendungsrechte prüfen und Creator nennen, wo möglich. <a href="https://www.pexels.com/" target="_blank" rel="noreferrer">Photos and videos provided by Pexels</a>.</p>
      </section>
    </section>
  );
}

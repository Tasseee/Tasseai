import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Cpu, Download, FileUp, HardDrive, RefreshCw, RotateCcw, Save, ShieldCheck, SlidersHorizontal, Trash2, UserRound, Video, Wifi, WifiOff, XCircle } from 'lucide-react';
import { estimateAvailableModelMemoryGiB, estimateModelMemoryGiB, resolveChatInference } from '../utils/inference-performance.mjs';
import { DEFAULT_PERSONALITY, PERSONALITY_CHANGED_EVENT, PERSONALITY_STYLES, readPersonality, savePersonality } from '../utils/personality.mjs';

const UPGRADE_MODEL_NAME = 'qwen3.8:27b-q8_0';
const LEGACY_MODEL_NAME = 'qwen3:4b';
const MODEL_CATALOG = [
  { name: 'embeddinggemma-2:270m', title: 'EmbeddingGemma 2 · 270M', purpose: 'Kleines Zusatzmodell für semantische Projektsuche und besseres Wiederfinden relevanter Dateien', size: 'ca. 304 MB', tier: 'small' },
  { name: UPGRADE_MODEL_NAME, title: 'Qwen3.8 27B · Q8', purpose: 'Empfohlenes Allround-Modell: Reasoning, Coding, Tools und Bildverständnis mit höherer Präzision als Q4', size: 'ca. 30 GB', tier: 'ultra', recommended: true },
  { name: 'qwen3:4b', title: 'Qwen3 4B', purpose: 'Kleines Startmodell für Geräte mit wenig Speicher', size: 'ca. 2,5 GB', tier: 'small' },
  { name: 'dolphin3:8b', title: 'Dolphin 3.0 · Llama 3.1 8B', purpose: 'Allround-Alternative für Coding, Mathe, Agent-Aufgaben und normale Chats · Textmodell', size: 'ca. 4,9 GB', tier: 'medium' },
  { name: 'qwen2.5-coder:3b', title: 'Qwen2.5-Coder 3B', purpose: 'Leichtes Coding-Modell für Rechner mit 6 GB VRAM', size: 'ca. 1,9 GB', tier: 'small' },
  { name: 'starcoder2:3b', title: 'StarCoder2 3B', purpose: 'Codevervollständigung und mehrere Programmiersprachen', size: 'ca. 1,8 GB', tier: 'small' },
  { name: 'deepseek-coder:6.7b', title: 'DeepSeek Coder 6.7B', purpose: 'Größeres Coding-Modell; kann auf 6 GB VRAM teilweise CPU nutzen', size: 'ca. 3,8 GB', tier: 'medium' },
  { name: 'qwen2.5-coder:7b', title: 'Qwen2.5-Coder 7B', purpose: 'Stärkeres Coding-Modell für mittlere bis stärkere Rechner', size: 'ca. 4,7 GB', tier: 'medium' },
  { name: 'qwen3.6:27b', title: 'Qwen3.6 27B', purpose: 'Stärkeres Reasoning und Coding für leistungsfähige Rechner', size: 'ca. 18–19 GB', tier: 'large' },
  { name: 'qwen3.8:27b', title: 'Qwen3.8 27B · Q4', purpose: 'Kompaktere Quantisierung des Allround-Modells', size: 'ca. 18–19 GB', tier: 'large' },
  { name: 'qwen3-coder:30b', title: 'Qwen3-Coder 30B', purpose: 'Spezialisiertes Coding-Modell für Agent-Aufgaben', size: 'ca. 19 GB', tier: 'large' },
  { name: 'qwen3-coder-next:latest', title: 'Qwen3-Coder-Next', purpose: 'Großes Agent-Coding-Modell; nur mit sehr viel freiem Speicher sinnvoll', size: 'ca. 52 GB', tier: 'ultra' },
];

export default function SettingsView({ health, onRefresh, onOpenSetup, onOpenClips }) {
  const [context, setContext] = useState(localStorage.getItem('tasse.context') || '8192');
  const [personality, setPersonality] = useState(readPersonality);
  const [personalityDirty, setPersonalityDirty] = useState(false);

  useEffect(() => {
    const syncPersonality = () => {
      setPersonality(readPersonality());
      setPersonalityDirty(false);
    };
    window.addEventListener(PERSONALITY_CHANGED_EVENT, syncPersonality);
    window.addEventListener('storage', syncPersonality);
    return () => {
      window.removeEventListener(PERSONALITY_CHANGED_EVENT, syncPersonality);
      window.removeEventListener('storage', syncPersonality);
    };
  }, []);

  const [maxTokens, setMaxTokens] = useState(localStorage.getItem('tasse.maxTokens') || '16384');
  const [pulling, setPulling] = useState(null);
  const [pullStatus, setPullStatus] = useState('');
  const [pullPercent, setPullPercent] = useState(0);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busyDelete, setBusyDelete] = useState('');
  const [customModel, setCustomModel] = useState('');
  const [modelQuery, setModelQuery] = useState('');
  const [pullAction, setPullAction] = useState('install');
  const [chatDefaultModel, setChatDefaultModel] = useState(localStorage.getItem('tasse.chatModel') || '');
  const [importModel, setImportModel] = useState('tasse-local:latest');
  const [importing, setImporting] = useState(false);
  const [hardware, setHardware] = useState(null);
  const [performanceProfile, setPerformanceProfile] = useState(
    localStorage.getItem('tasse.performanceProfile') === 'speed' ? 'speed' : 'balanced',
  );
  const [runtimeModels, setRuntimeModels] = useState([]);
  const [benchmarkResult, setBenchmarkResult] = useState(null);
  const [benchmarkBusy, setBenchmarkBusy] = useState(false);
  const [upgradeBusy, setUpgradeBusy] = useState(false);
  const [upgradeVerifying, setUpgradeVerifying] = useState(false);
  const installed = useMemo(() => (health?.models || []).map(model => model.name), [health]);
  const filteredCatalog = useMemo(() => {
    const query = modelQuery.trim().toLocaleLowerCase('de');
    if (!query) return MODEL_CATALOG;
    return MODEL_CATALOG.filter(model => [model.title, model.name, model.purpose, model.tier].some(value => String(value).toLocaleLowerCase('de').includes(query)));
  }, [modelQuery]);
  const activePullId = useRef(null);
  const upgradeRequested = useRef(false);
  const bufferedPullEvents = useRef(new Map());

  const updatePersonality = (field, value) => {
    setPersonality(current => ({ ...current, [field]: value }));
    setPersonalityDirty(true);
  };
  const persistPersonality = () => {
    try {
      const saved = savePersonality(personality);
      setPersonality(saved);
      setPersonalityDirty(false);
      window.dispatchEvent(new Event(PERSONALITY_CHANGED_EVENT));
      setSuccess('Deine KI-Persönlichkeit wurde lokal gespeichert und gilt ab der nächsten Antwort.');
      setError('');
    } catch (reason) {
      setError(reason.message || 'Persönlichkeit konnte nicht gespeichert werden.');
    }
  };
  const resetPersonality = () => {
    setPersonality({ ...DEFAULT_PERSONALITY });
    try {
      savePersonality(DEFAULT_PERSONALITY);
      setPersonalityDirty(false);
      window.dispatchEvent(new Event(PERSONALITY_CHANGED_EVENT));
      setSuccess('Persönlichkeit auf Tasse-AI-Standard zurückgesetzt.');
      setError('');
    } catch (reason) {
      setError(reason.message || 'Persönlichkeit konnte nicht zurückgesetzt werden.');
    }
  };

  const setContextValue = value => {
    setContext(value);
    localStorage.setItem('tasse.context', value);
  };
  const setMaxTokensValue = value => {
    setMaxTokens(value);
    localStorage.setItem('tasse.maxTokens', value);
  };
  const setPerformanceProfileValue = value => {
    const profile = value === 'speed' ? 'speed' : 'balanced';
    setPerformanceProfile(profile);
    localStorage.setItem('tasse.performanceProfile', profile);
    setBenchmarkResult(null);
  };
  const refreshRuntimeModels = async () => {
    const result = await window.tasse.runtimeStatus();
    setRuntimeModels(Array.isArray(result?.models) ? result.models : []);
    return result;
  };
  const runInferenceBenchmark = async () => {
    const selectedModel = localStorage.getItem('tasse.chatModel') || UPGRADE_MODEL_NAME;
    let detectedHardware = hardware;
    if (!detectedHardware) {
      try {
        detectedHardware = await window.tasse.hardware();
        setHardware(detectedHardware);
      } catch {
        setError('Der Geschwindigkeitstest wurde nicht gestartet, weil der verfügbare Speicher nicht erkannt werden konnte.');
        return;
      }
    }
    const target = resolveChatInference({
      profile: performanceProfile,
      selectedModel,
      installedModels: installed,
      hasImages: false,
      contextLength: Number(context),
      hardware: detectedHardware,
    }).model;
    if (!installed.includes(target)) {
      setError('Das ausgewählte Chatmodell ist nicht installiert. Installiere es zuerst im lokalen Modellmanager.');
      return;
    }
    const requiredMemory = estimateModelMemoryGiB(target);
    const availableMemory = estimateAvailableModelMemoryGiB(detectedHardware);
    if (requiredMemory !== null && (availableMemory === null || availableMemory < requiredMemory * 1.2)) {
      const availableText = availableMemory === null
        ? 'keine verlässlichen Werte'
        : availableMemory.toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' GB';
      setError('Geschwindigkeitstest übersprungen: ' + target + ' benötigt geschätzt ' + requiredMemory.toLocaleString('de-DE') + ' GB Modell-Speicher; erkannt sind ' + availableText + '. So wird verhindert, dass ein zu großes Modell den PC unnötig belastet. Nutze das Schnellprofil oder teste ein kleineres installiertes Modell.');
      return;
    }
    setBenchmarkBusy(true);
    setBenchmarkResult(null);
    setError('');
    try {
      const result = await window.tasse.benchmarkModel(target);
      setBenchmarkResult(result);
      await refreshRuntimeModels();
    } catch (e) {
      setError(e.message || 'Der lokale Geschwindigkeitstest ist fehlgeschlagen.');
    } finally {
      setBenchmarkBusy(false);
    }
  };
  const applyRecommendedSettings = () => {
    if (!hardware?.suggestedContext || !hardware?.suggestedMaxTokens) return;
    setContextValue(String(hardware.suggestedContext));
    setMaxTokensValue(String(hardware.suggestedMaxTokens));
    setSuccess('Hardware-Empfehlung übernommen: ' + hardware.suggestedContext.toLocaleString('de-DE') + ' Kontext-Tokens und ' + hardware.suggestedMaxTokens.toLocaleString('de-DE') + ' Antwort-Tokens.');
  };

  function setAsChatDefault(model) {
    if (typeof model !== 'string' || !model.trim() || model.length > 120) return;
    try {
      localStorage.setItem('tasse.chatModel', model);
      setChatDefaultModel(model);
      window.dispatchEvent(new CustomEvent('tasse:chat-model-selected', { detail: { model } }));
      setSuccess(model + ' ist jetzt dein Chat-Standardmodell.');
      setError('');
    } catch (e) {
      setError(e.message || 'Chat-Standardmodell konnte nicht gespeichert werden.');
    }
  }

  const finishUpgrade = useCallback(async () => {
    try {
      setPullStatus('Prüfe Modellinformationen ohne das große Q8-Modell zu laden …');
      const result = await window.tasse.upgradeDefaultModel();
      if (result?.cancelled) {
        setSuccess('Upgrade nicht bestätigt. Deine bisherigen Modelle bleiben erhalten.');
        return;
      }
      setAsChatDefault(UPGRADE_MODEL_NAME);
      localStorage.setItem('tasse.codingModel', 'auto');
      setContextValue('8192');
      setMaxTokensValue('4096');
      setPerformanceProfileValue('speed');
      setSuccess(result.installationVerified
        ? 'Qwen3.8 Q8 wurde lokal gefunden und als Chat-Standard aktiviert. Der schwere Antworttest wurde ausgelassen; dein bisheriges Modell bleibt als Rückfalloption installiert. Das Schnellprofil und 8K-Kontext schonen zunächst deinen PC.'
        : 'Qwen3.8 Q8 wurde als Chat-Standard aktiviert. Das bisherige Modell bleibt installiert.');
    } catch (e) {
      setError(e.message || 'Der lokale Modellwechsel konnte nicht vollständig abgeschlossen werden.');
    } finally {
      upgradeRequested.current = false;
      setUpgradeBusy(false);
      setUpgradeVerifying(false);
      setPulling(null);
      setPullStatus('');
      setPullPercent(0);
      setPullAction('install');
      try { await onRefresh(); } catch {}
    }
  }, [onRefresh]);

  const handlePullEvent = useCallback(event => {
    if (!activePullId.current) {
      const queue = bufferedPullEvents.current.get(event.id) || [];
      bufferedPullEvents.current.set(event.id, [...queue, event].slice(-30));
      return;
    }
    if (event.id !== activePullId.current) return;
    if (event.type === 'progress') {
      const progress = event.progress || {};
      setPullStatus(progress.status || 'Modell wird heruntergeladen …');
      setPullPercent(progress.total > 0 ? Math.min(100, Math.round((progress.completed / progress.total) * 100)) : 0);
    }
    if (event.type === 'complete') {
      activePullId.current = null;
      if (upgradeRequested.current && event.result?.model === UPGRADE_MODEL_NAME) {
        setUpgradeVerifying(true);
        setPullStatus('Download fertig · prüfe Modellinformationen ohne GPU-/RAM-Belastung …');
        setPullPercent(100);
        void finishUpgrade();
      } else {
        const actionWord = pullAction === 'update' ? 'aktualisiert' : 'installiert';
        setSuccess(`Modell ${event.result?.model || ''} wurde lokal ${actionWord}.`);
        setPulling(null); setPullStatus(''); setPullPercent(0); setPullAction('install');
        void onRefresh();
      }
    }
    if (event.type === 'error') {
      setError(event.message || 'Modell-Download fehlgeschlagen.');
      activePullId.current = null;
      upgradeRequested.current = false;
      setUpgradeBusy(false);
      setUpgradeVerifying(false);
      setPulling(null); setPullStatus(''); setPullPercent(0); setPullAction('install');
    }
    if (event.type === 'cancelled') {
      activePullId.current = null;
      upgradeRequested.current = false;
      setUpgradeBusy(false);
      setUpgradeVerifying(false);
      setPulling(null); setPullStatus('Download abgebrochen.'); setPullPercent(0); setPullAction('install');
    }
  }, [finishUpgrade, onRefresh, pullAction]);

  useEffect(() => {
    const handleChatModelChange = event => {
      const model = String(event?.detail?.model || '');
      if (model) setChatDefaultModel(model);
    };
    window.addEventListener('tasse:chat-model-selected', handleChatModelChange);
    return () => window.removeEventListener('tasse:chat-model-selected', handleChatModelChange);
  }, []);
  useEffect(() => window.tasse.onModelEvent(handlePullEvent), [handlePullEvent]);
  useEffect(() => {
    let mounted = true;
    window.tasse.hardware().then(value => { if (mounted) setHardware(value); }).catch(() => {});
    if (health?.ok) {
      window.tasse.runtimeStatus().then(value => {
        if (mounted) setRuntimeModels(Array.isArray(value?.models) ? value.models : []);
      }).catch(() => {});
    }
    return () => { mounted = false; };
  }, [health?.ok]);
  useEffect(() => {
    if (!hardware?.suggestedContext || !hardware?.suggestedMaxTokens) return;
    try {
      if (!localStorage.getItem('tasse.context')) setContextValue(String(hardware.suggestedContext));
      if (!localStorage.getItem('tasse.maxTokens')) setMaxTokensValue(String(hardware.suggestedMaxTokens));
    } catch { /* Settings stay at their safe defaults when storage is unavailable. */ }
  }, [hardware]);

  const applyBufferedEvents = useCallback(id => {
    const queued = bufferedPullEvents.current.get(id) || [];
    bufferedPullEvents.current.delete(id);
    for (const event of queued) handlePullEvent(event);
  }, [handlePullEvent]);

  async function downloadModel(model, action = 'install') {
    setError(''); setSuccess('');
    setPullAction(action);
    setPullStatus(action === 'update' ? 'Prüfe und aktualisiere das lokale Modell …' : 'Verbindung zu Ollama wird aufgebaut …');
    setPullPercent(0);
    try {
      const result = await window.tasse.pullModel(model);
      activePullId.current = result.id;
      setPulling(result.id);
      applyBufferedEvents(result.id);
    } catch (e) {
      setError(e.message || 'Modell-Download konnte nicht gestartet werden.');
      setPullStatus('');
      setPullAction('install');
    }
  }

  async function upgradeDefaultModel() {
    if (!health?.ok || pulling || importing || upgradeBusy) return;
    setError(''); setSuccess('');
    setPullAction('upgrade');
    if (installed.includes(UPGRADE_MODEL_NAME)) {
      setPullStatus('Modell ist bereits installiert · prüfe nur lokale Metadaten …');
      setPullPercent(100);
      setUpgradeBusy(true);
      setUpgradeVerifying(true);
      void finishUpgrade();
      return;
    }
    setPullStatus('Verbinde dich mit Ollama und starte den Modell-Download …');
    setPullPercent(0);
    upgradeRequested.current = true;
    setUpgradeBusy(true);
    setUpgradeVerifying(false);
    try {
      const result = await window.tasse.pullModel(UPGRADE_MODEL_NAME);
      activePullId.current = result.id;
      setPulling(result.id);
      applyBufferedEvents(result.id);
    } catch (e) {
      upgradeRequested.current = false;
      setUpgradeBusy(false);
      setError(e.message || 'Qwen3.8 Q8 konnte nicht heruntergeladen werden.');
      setPullStatus('');
      setPullAction('install');
    }
  }

  async function cancelDownload() {
    if (!pulling || upgradeVerifying) return;
    try { await window.tasse.cancelModelPull(pulling); }
    catch (e) { setError(e.message || 'Download konnte nicht abgebrochen werden.'); }
  }

  async function removeModel(model) {
    if (installed.length <= 1) { setError('Das letzte lokale Modell kann nicht gelöscht werden.'); return; }
    setBusyDelete(model); setError(''); setSuccess('');
    try {
      const result = await window.tasse.deleteModel(model);
      if (result?.cancelled) return;
      setSuccess(`${model} wurde gelöscht.`);
      await onRefresh();
    }
    catch (e) { setError(e.message || 'Modell konnte nicht gelöscht werden.'); }
    finally { setBusyDelete(''); }
  }

  async function importGGUF() {
    const name = importModel.trim();
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,55}(?::[a-zA-Z0-9._-]{1,32})?$/.test(name) || /cloud/i.test(name)) {
      setError('Bitte einen gültigen lokalen Modellnamen eingeben, zum Beispiel mein-coder:latest.');
      return;
    }
    setImporting(true); setError(''); setSuccess('');
    try {
      const result = await window.tasse.importGGUF(name);
      if (result) { setSuccess(`GGUF-Modell ${result.model} wurde in Ollama importiert.`); await onRefresh(); }
    } catch (e) { setError(e.message || 'GGUF-Import fehlgeschlagen.'); }
    finally { setImporting(false); }
  }

  const gpuText = hardware?.gpus?.length
    ? hardware.gpus.map(gpu => `${gpu.name}${gpu.vramGiB ? ` · ${gpu.vramGiB} GB VRAM${gpu.vramFreeGiB !== null && gpu.vramFreeGiB !== undefined ? ` · ${gpu.vramFreeGiB} GB frei` : ''}` : ''}`).join(' / ')
    : 'Keine NVIDIA-GPU über nvidia-smi erkannt';
  const formatPercent = value => Number.isFinite(value) ? `${value.toLocaleString('de-DE', { maximumFractionDigits: 1 })}%` : 'Nicht verfügbar';
  const gpuTelemetry = (hardware?.gpus || []).filter(gpu => gpu.vramUsagePercent !== null || gpu.gpuUtilizationPercent !== null);
  const contextHint = hardware?.suggestedContext || 8192;
  const currentChatModel = chatDefaultModel || localStorage.getItem('tasse.chatModel') || '';

  return (
    <section className="settings-page">
      <header className="page-topbar">
        <div><div className="eyebrow">KONFIGURATION</div><h1>Einstellungen</h1><p className="topbar-subtitle">Lokale Modelle, Kontext, Hardware und Tasse-AI-Werkzeuge.</p></div>
        <div className="topbar-actions">
          <button className="secondary-button" onClick={onOpenClips}><Video size={13}/> Video-Werkzeuge</button>
          <button className="secondary-button" onClick={onOpenSetup}><ShieldCheck size={13}/> Einrichtungs-Assistent</button>
          <button className="secondary-button" onClick={onRefresh}><RefreshCw size={13}/> Status aktualisieren</button>
        </div>
      </header>
      {(error || success) && <div className={error ? 'inline-error' : 'inline-notice'} role="status">{error || success}<button onClick={() => { setError(''); setSuccess(''); }} aria-label="Meldung schließen"><XCircle size={14}/></button></div>}
      <div className="settings-layout">
        <section className="settings-card personality-settings-card">
          <div className="settings-title">
            <div className="settings-icon purple"><UserRound size={18}/></div>
            <div><h2>KI-Persönlichkeit</h2><p>Lege fest, wie Tasse AI mit dir spricht. Die Einstellungen bleiben lokal auf diesem PC.</p></div>
            <span className="connection online">Dein Stil</span>
          </div>
          <div className="personality-settings-grid">
            <label className="personality-field">
              <strong>Persönlicher Stil</strong>
              <select value={personality.style} onChange={event => updatePersonality('style', event.target.value)}>
                {PERSONALITY_STYLES.map(style => <option value={style.id} key={style.id}>{style.label}</option>)}
              </select>
              <small>{PERSONALITY_STYLES.find(style => style.id === personality.style)?.description || 'Eigene Antwortweise festlegen.'}</small>
            </label>
            <label className="personality-field">
              <strong>Wie soll Tasse AI dich ansprechen?</strong>
              <input value={personality.address} maxLength={40} onChange={event => updatePersonality('address', event.target.value)} placeholder="Zum Beispiel: Boss, Chef oder Vorname"/>
              <small>Wird nur gelegentlich und passend verwendet.</small>
            </label>
          </div>
          <label className="personality-field personality-custom-field">
            <strong>Eigene Anweisungen für deinen Stil</strong>
            <textarea value={personality.customInstructions} maxLength={1200} rows={4} onChange={event => updatePersonality('customInstructions', event.target.value)} placeholder="Zum Beispiel: Erkläre komplizierte Dinge mit Gaming-Beispielen. Sei locker, aber bei Code sehr genau. Schreibe auf Deutsch und nutze kurze Absätze."/>
            <small>{personality.customInstructions.length.toLocaleString('de-DE')} / 1.200 Zeichen · Zum Beispiel Ton, Humor, Länge, Erklärstil und bevorzugte Formulierungen.</small>
          </label>
          {personality.style === 'tsundere' && <p className="personality-note"><strong>So klingt die Tsundere-Stimme:</strong> „Hmpf. Der Fehler ist nur gut versteckt. Zeig mir den Ausschnitt, ich sehe ihn mir an.“ Und nach einem Erfolg: „Okay, das hast du sauber gelöst. Der entscheidende Schritt war genau richtig.“ Erst etwas abweisend, dann sichtbar unterstützend – ohne Beleidigungen oder Romantik.</p>}
          <div className="personality-actions">
            <button type="button" className="quiet-button" onClick={resetPersonality}><RotateCcw size={12}/> Standard wiederherstellen</button>
            <button type="button" className="approve-button" onClick={persistPersonality}><Save size={13}/> {personalityDirty ? 'Persönlichkeit speichern' : 'Einstellungen speichern'}</button>
          </div>
          <p className="settings-footnote">Die Persönlichkeit beeinflusst Chat und Arbeitsassistent ab der nächsten Antwort. Sicherheits- und Datenschutzregeln bleiben immer aktiv. Geschäftliche Antwortentwürfe bleiben professionell.</p>
        </section>

        <section className="settings-card">
          <div className="settings-title">
            <div className="settings-icon purple"><Cpu size={18}/></div>
            <div><h2>Lokale KI-Runtime</h2><p>Ollama läuft ausschließlich auf diesem Computer.</p></div>
            <span className={`connection ${health?.ok ? 'online' : 'offline'}`}>{health?.ok ? <Wifi size={14}/> : <WifiOff size={14}/>} {health?.ok ? 'Verbunden' : 'Nicht verbunden'}</span>
          </div>
          {!health?.ok && <div className="setup-alert"><p>Der lokale Ollama-Dienst ist nicht erreichbar. Starte Tasse AI erneut über Start-TasseAI.cmd.</p></div>}
          <div className="setting-row">
            <div><strong>Modell-Kontext</strong><small>Gewünschte Größe für Eingabe plus Antwort. Das tatsächlich verfügbare Fenster wird zusätzlich durch das installierte Modell und Ollama begrenzt; diese Einstellung kann ein kleineres Modell nicht erweitern.</small></div>
            <select value={context} onChange={event => setContextValue(event.target.value)}>
              <option value="4096">4.096 Tokens – sparsam</option>
              <option value="8192">8.192 Tokens – mittlerer Speicherbedarf</option>
              <option value="16384">16.384 Tokens – stärkere Hardware</option>
              <option value="32768">32.768 Tokens – viel RAM/VRAM erforderlich</option>
              <option value="65536">65.536 Tokens – High-End-Hardware</option>
              <option value="98304">98.304 Tokens – sehr viel RAM/VRAM</option>
              <option value="131072">131.072 Tokens – großer Kontext</option>
              <option value="262144">262.144 Tokens – nur mit kompatiblem Modell</option>
            </select>
          </div>
          <div className="setting-row">
            <div><strong>Maximales Antwortbudget</strong><small>Obergrenze statt fester Verbrauch. Tasse AI schätzt zuerst die Aufgabe, reserviert Platz für Prompt und Kontext und nutzt das verbleibende Budget. Kurze Alltagsfragen bleiben kompakt; Coding, Recherche und komplexe Aufgaben erhalten deutlich mehr Spielraum. Größere Werte benötigen mehr Arbeitsspeicher und das Modell darf früher stoppen.</small></div>
            <select value={maxTokens} onChange={event => setMaxTokensValue(event.target.value)}>
              <option value="512">512 Tokens · sehr kurz</option>
              <option value="1024">1.024 Tokens · kurze Antworten</option>
              <option value="2048">2.048 Tokens</option>
              <option value="4096">4.096 Tokens</option>
              <option value="8192">8.192 Tokens · Standard</option>
              <option value="16384">16.384 Tokens · hoher Speicherbedarf</option>
              <option value="24576">24.576 Tokens · sehr hoher Speicherbedarf</option>
              <option value="32768">32.768 Tokens · viel Speicher</option>
              <option value="49152">49.152 Tokens · sehr viel Speicher</option>
              <option value="65536">65.536 Tokens · High-End</option>
            </select>
          </div>
          <div className="setting-row">
            <div><strong>Inferenzprofil</strong><small>Das Schnellprofil berücksichtigt den aktuell freien RAM-/VRAM-Speicher. Es kann Q4 oder ein kleineres bereits installiertes Modell verwenden und begrenzt den Kontext auf maximal 8.192 Tokens. Für Bildanfragen und Aufgaben mit ausdrücklich gründlichem Reasoning bleibt das ausgewählte Qualitätsmodell erhalten.</small></div>
            <select value={performanceProfile} onChange={event => setPerformanceProfileValue(event.target.value)}>
              <option value="balanced">Ausgewogen · ausgewähltes Modell und Kontext</option>
              <option value="speed">Schneller · Q4 bevorzugen, Kontext maximal 8K</option>
            </select>
          </div>
          {performanceProfile === 'speed' && (
            <p className="settings-footnote">Die automatische Auswahl nutzt nur bereits installierte Modelle und lädt nichts ungefragt herunter. Die Speicherwerte sind konservative Näherungen; bei unbekannten Modell-Tags bleibt deine Auswahl erhalten.</p>
          )}
          <div className="hardware-recommendation-row">
            <div><strong>Tokens pro Sekunde messen</strong><small>Optionaler Belastungstest. Tasse AI prüft zuerst den geschätzten freien RAM-/VRAM-Speicher und gibt das Modell nach der Messung wieder frei.</small></div>
            <button className="quiet-button" onClick={runInferenceBenchmark} disabled={!health?.ok || !installed.length || benchmarkBusy}>
              <RefreshCw size={12}/>{benchmarkBusy ? 'Misst …' : 'Geschwindigkeit testen'}
            </button>
          </div>
          {benchmarkResult && (
            <p className="settings-footnote">
              {benchmarkResult.model}: <strong>{benchmarkResult.outputTokensPerSecond.toLocaleString('de-DE')} Tokens/s</strong>
              {benchmarkResult.promptTokensPerSecond !== null && (' · Prompt: ' + benchmarkResult.promptTokensPerSecond.toLocaleString('de-DE') + ' Tokens/s')}
              {benchmarkResult.warmupLoadDurationMs !== null && (' · Modellstart: ' + (benchmarkResult.warmupLoadDurationMs / 1000).toLocaleString('de-DE') + ' s')}
              . Gemessen bei 2K Kontext; echte Gespräche können je nach Länge und Aufgabe abweichen.
            </p>
          )}
          <div className="hardware-recommendation-row">
            <div><strong>Aktuelle GPU-Auslastung des Modells</strong><small>Ein CPU-Anteil kann die Token-Geschwindigkeit deutlich begrenzen.</small></div>
            <button className="quiet-button" onClick={() => refreshRuntimeModels().catch(e => setError(e.message))} disabled={!health?.ok}>
              <RefreshCw size={12}/> Aktualisieren
            </button>
          </div>
          {runtimeModels.length ? runtimeModels.map(item => (
            <div className="setting-row" key={item.name}>
              <div><strong>{item.name}</strong><small>{item.processor}{item.contextLength ? ' · ' + item.contextLength.toLocaleString('de-DE') + ' Kontext' : ''}</small></div>
              {item.gpuSharePercent !== null && <strong>{item.gpuSharePercent.toLocaleString('de-DE')} % GPU</strong>}
            </div>
          )) : <p className="settings-footnote">Aktuell ist kein laufendes Ollama-Modell gemeldet. Starte einen Chat und aktualisiere danach den Status.</p>}
          <div className="privacy-card"><ShieldCheck size={17}/><div><strong>Keine externen LLM-APIs</strong><p>Chat, Coding und Agenten laufen über Ollama auf 127.0.0.1. Deep Research nutzt öffentliche Websuche; es wird kein Cloud-KI-Modell aufgerufen.</p></div></div>
        </section>

        <section className="settings-card">
          <div className="settings-title"><div className="settings-icon blue"><HardDrive size={18}/></div><div><h2>Lokaler Modellmanager</h2><p>Modelle herunterladen, prüfen, importieren und entfernen.</p></div><span className="connection online">{installed.length} installiert</span></div>
          <div className="hardware-recommendation-row model-upgrade-card">
            <div>
              <strong>Großes Modell-Upgrade · Qwen3.8 27B Q8</strong>
              <p>Ca. 30 GB Download · 27B-Parameter-Modell mit Q8-Quantisierung, Text- und Bildeingabe. Nach dem Download prüft Tasse AI nur die lokalen Modellinformationen – ohne die 30-GB-Gewichte für einen Antworttest in RAM/VRAM zu laden.</p>
              <small>Das bisherige Modell bleibt als Rückfalloption installiert. Q8 ist speicherintensiv; der Start erfolgt vorsichtshalber mit Schnellprofil und 8K-Kontext. Einen Geschwindigkeitstest kannst du separat starten.</small>
            </div>
            <button className="approve-button" onClick={upgradeDefaultModel} disabled={!health?.ok || Boolean(pulling) || importing || upgradeBusy}>
              <Download size={13}/>{upgradeBusy ? 'Upgrade läuft …' : installed.includes(UPGRADE_MODEL_NAME) ? 'Modell sicher übernehmen' : 'Installieren & übernehmen'}
            </button>
          </div>
          <div className="model-search-row">
            <input value={modelQuery} onChange={event => setModelQuery(event.target.value)} placeholder="Modelle suchen · z. B. Coding, Qwen, 8B …" aria-label="Modellkatalog durchsuchen"/>
            <span>{filteredCatalog.length} / {MODEL_CATALOG.length}</span>
          </div>
          <div className="model-catalog">
            {filteredCatalog.map(model => {
              const isInstalled = installed.includes(model.name);
              return <article className={`model-option ${model.tier === 'ultra' ? 'model-option-ultra' : model.tier === 'large' ? 'model-option-large' : ''}`} key={model.name}>
                <div className="model-info"><div className="model-name">{model.title} {model.recommended && <span className="installed"><CheckCircle2 size={12}/> Startmodell</span>} {isInstalled && <span className="installed"><CheckCircle2 size={12}/> Installiert</span>}</div><p>{model.purpose}</p><small>{model.name} · {model.size}</small></div>
                {isInstalled ? <button className="quiet-button" onClick={() => removeModel(model.name)} disabled={busyDelete === model.name || installed.length <= 1 || upgradeBusy}><Trash2 size={12}/> {busyDelete === model.name ? 'Lösche …' : 'Entfernen'}</button> : <button className="approve-button" onClick={() => downloadModel(model.name)} disabled={!health?.ok || Boolean(pulling) || importing || upgradeBusy}><Download size={12}/> Herunterladen</button>}
              </article>;
            })}
          </div>
          {(pulling || upgradeBusy) && <div className="model-download-progress"><div className="download-status"><span>{pullStatus || 'Download läuft …'}</span><strong>{pullPercent ? `${pullPercent}%` : ''}</strong></div><div className="progress-track"><i style={{ width: `${pullPercent}%` }}/></div><button className="quiet-button" onClick={cancelDownload} disabled={!pulling || upgradeVerifying}>Download abbrechen</button></div>}
          <div className="custom-model-form">
            <input value={customModel} onChange={event => setCustomModel(event.target.value)} placeholder="Lokaler Ollama-Tag, z. B. qwen2.5-coder:3b" aria-label="Eigenen Ollama-Modellnamen" maxLength={120}/>
            <button className="secondary-button" disabled={!health?.ok || Boolean(pulling) || upgradeBusy || !customModel.trim()} onClick={() => downloadModel(customModel.trim())}><Download size={13}/> Modell herunterladen</button>
          </div>
          <div className="gguf-import-row">
            <div><strong>GGUF-Datei lokal importieren</strong><small>Hilfreich, wenn Ollamas Registry-Download blockiert ist. Die Datei bleibt an ihrem Speicherort.</small></div>
            <div className="gguf-import-controls"><input value={importModel} onChange={event => setImportModel(event.target.value)} aria-label="Name des importierten Modells" maxLength={100}/><button className="secondary-button" disabled={importing || Boolean(pulling) || upgradeBusy || !health?.ok} onClick={importGGUF}><FileUp size={13}/>{importing ? 'Import läuft …' : 'GGUF auswählen'}</button></div>
          </div>
          {installed.length > 0 && <div className="installed-model-list">
            <strong>Auf diesem PC installierte Modelle</strong>
            {installed.map(name => <div className="installed-model-row" key={name}>
              <span className="installed-model-name">{name}{name === currentChatModel && <small>Chat-Standard</small>}</span>
              <div className="installed-model-actions">
                {name !== currentChatModel && <button className="quiet-button" onClick={() => setAsChatDefault(name)} disabled={Boolean(pulling) || upgradeBusy}>Als Chat-Standard</button>}
                <button className="quiet-button" onClick={() => downloadModel(name, 'update')} disabled={Boolean(pulling) || upgradeBusy || importing || busyDelete === name}><RefreshCw size={12}/> Aktualisieren</button>
                <button className="quiet-button" disabled={installed.length <= 1 || busyDelete === name || Boolean(pulling)} onClick={() => removeModel(name)}><Trash2 size={12}/> {busyDelete === name ? 'Lösche …' : 'Entfernen'}</button>
              </div>
            </div>)}
          </div>}
          <p className="settings-footnote">Modelle werden lokal auf deinem PC gespeichert. Der Download benötigt Internet, die spätere Inferenz läuft lokal. GGUF-Import verwendet Ollama create statt eines Registry-Pulls.</p>
        </section>

        <section className="settings-card hardware-card">
          <div className="settings-title"><div className="settings-icon green"><SlidersHorizontal size={18}/></div><div><h2>Automatische Hardwareerkennung</h2><p>Das Profil wird anhand des verfügbaren RAMs und VRAMs ermittelt.</p></div><button className="quiet-button" onClick={() => window.tasse.hardware().then(setHardware).catch(e => setError(e.message))}><RefreshCw size={12}/> Erkennen</button></div>
          {hardware && <div className="hardware-recommendation-row"><div><strong>Empfohlen: {contextHint.toLocaleString('de-DE')} Kontext · {(hardware.suggestedMaxTokens || 4096).toLocaleString('de-DE')} Antwort-Tokens</strong><small>Die Werte werden erst nach deinem Klick aktiviert.</small></div><button className="approve-button" onClick={applyRecommendedSettings}>Empfehlung übernehmen</button></div>}
          <div className="hardware-grid">
            <div><span>Grafikkarte</span><strong>{gpuText}</strong>
              {gpuTelemetry.map(gpu => <div className="hardware-telemetry" key={gpu.name}>
                {gpu.vramUsagePercent !== null && <><small>VRAM belegt · {formatPercent(gpu.vramUsagePercent)}</small><div className="hardware-meter"><i style={{ width: `${Math.max(0, Math.min(100, gpu.vramUsagePercent))}%` }}/></div></>}
                {gpu.gpuUtilizationPercent !== null && <small>GPU-Auslastung · {formatPercent(gpu.gpuUtilizationPercent)}</small>}
              </div>)}
            </div>
            <div><span>Arbeitsspeicher</span><strong>{hardware ? `${hardware.ramUsedGiB} / ${hardware.ramGiB} GB belegt · ${hardware.ramFreeGiB} GB frei` : 'Wird erkannt …'}</strong>
              {hardware?.ramUsagePercent !== null && hardware?.ramUsagePercent !== undefined && <div className="hardware-telemetry"><small>RAM-Auslastung · {formatPercent(hardware.ramUsagePercent)}</small><div className="hardware-meter"><i style={{ width: `${Math.max(0, Math.min(100, hardware.ramUsagePercent))}%` }}/></div></div>}
            </div>
            <div><span>Prozessor</span><strong>{hardware ? `${hardware.cpuModel} · ${hardware.logicalCores} Threads` : 'Wird erkannt …'}</strong></div>
            <div><span>Empfohlener Kontext</span><strong>{contextHint.toLocaleString('de-DE')} Tokens</strong><small>{(hardware?.suggestedMaxTokens || 4096).toLocaleString('de-DE')} Antwort-Tokens</small></div>
          </div>
          <p className="settings-footnote">Die Empfehlung berücksichtigt den erkannten System-RAM und NVIDIA-VRAM. Größere Modelle und Kontextfenster benötigen ausreichend freien Speicher und können sonst deutlich langsamer werden. Nach einem Hardware-Upgrade kannst du das Profil neu erkennen lassen.</p>
        </section>
      </div>
    </section>
  );
}

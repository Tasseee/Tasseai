import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Generating from '../components/Generating.jsx';
import { AlertCircle, CheckCircle2, Clapperboard, Film, FolderOpen, Play, RefreshCw, Scissors, Settings2, Square, Upload, Video, Eye, Captions, Download } from 'lucide-react';

const PROFILE_OPTIONS = [
  { id: 'universal', label: 'Universal' },
  { id: 'gaming', label: 'Gaming / Minecraft' },
  { id: 'podcast', label: 'Podcast / Stream' },
  { id: 'reaction', label: 'Reaction' },
  { id: 'tutorial', label: 'Tutorial / Wissen' },
];
const TOOL_OPTIONS = [
  { id: 'ffmpeg', label: 'FFmpeg', help: 'Video schneiden und umwandeln' },
  { id: 'ffprobe', label: 'FFprobe', help: 'Video prüfen und Zeitlänge lesen' },
  { id: 'whisperCli', label: 'whisper-cli.exe', help: 'Lokale Spracherkennung von whisper.cpp' },
  { id: 'whisperModel', label: 'Whisper-Modell', help: 'Mehrsprachige lokale Transkription' },
  { id: 'ytDlp', label: 'yt-dlp', help: 'YouTube- und Twitch-Videolinks herunterladen' },
];

function formatDuration(seconds) {
  const value = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(value / 3600);
  const m = Math.floor((value % 3600) / 60);
  const s = value % 60;
  return h ? h + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0')
    : m + ':' + String(s).padStart(2, '0');
}

export default function ClipStudioView({ health }) {
  const [tools, setTools] = useState(null);
  const [video, setVideo] = useState(null);
  const [profile, setProfile] = useState('universal');
  const [clipCount, setClipCount] = useState('5');
  const [minDuration, setMinDuration] = useState('20');
  const [maxDuration, setMaxDuration] = useState('60');
  const [format, setFormat] = useState('vertical');
  const [jobId, setJobId] = useState('');
  const [candidates, setCandidates] = useState([]);
  const [candidateEdits, setCandidateEdits] = useState({});
  const [videoAnalysis, setVideoAnalysis] = useState(null);
  const [includeStreamerCam, setIncludeStreamerCam] = useState(true);
  const [effectPreset, setEffectPreset] = useState('auto');
  const [selected, setSelected] = useState([]);
  const [exports, setExports] = useState([]);
  const [outputDirectory, setOutputDirectory] = useState('');
  const [progress, setProgress] = useState('');
  const [busy, setBusy] = useState(false);
  const [analysisRunning, setAnalysisRunning] = useState(false);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [visualEnabled, setVisualEnabled] = useState(() => (health?.models || []).some(item => /vision|qwen.*vl|\bvl\b|moondream|llava|gemma4/i.test(item.name)));
  const [visualPreferenceTouched, setVisualPreferenceTouched] = useState(false);
  const [simpleMode, setSimpleMode] = useState(true);
  const [visionModel, setVisionModel] = useState('qwen2.5vl:3b');
  const [frameInterval, setFrameInterval] = useState('5');
  const [burnSubtitles, setBurnSubtitles] = useState(true);
  const [visionPullId, setVisionPullId] = useState('');
  const [visionPullStatus, setVisionPullStatus] = useState('');
  const [knownModels, setKnownModels] = useState(() => (health?.models || []).map(item => item.name));
  const [sourceUrl, setSourceUrl] = useState('');
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [downloadId, setDownloadId] = useState('');
  const [downloadInfo, setDownloadInfo] = useState(null);
  const autoLinkPipelineRef = useRef(false);
  const autoExportRef = useRef(false);
  const downloadIdRef = useRef('');
  const visionModels = useMemo(() => knownModels.filter(name => /vision|qwen.*vl|\bvl\b|moondream|llava|gemma4/i.test(name)), [knownModels]);
  const visionModelReady = knownModels.includes(visionModel);
  const model = useMemo(() => {
    const models = (health && health.models) || [];
    return models.find(item => item.name === 'qwen3:4b')?.name || models[0]?.name || 'qwen3:4b';
  }, [health]);
  const modelReady = Boolean(health?.ok && health.models?.some(item => item.name === model));

  const refreshTools = useCallback(async () => {
    try { setTools(await window.tasse.clipStatus()); }
    catch (e) { setError(e.message || 'Clip-Werkzeuge konnten nicht geprüft werden.'); }
  }, []);

  useEffect(() => { refreshTools(); }, [refreshTools]);
  useEffect(() => {
    const names = (health?.models || []).map(item => item.name);
    const availableVisionModels = names.filter(name => /vision|qwen.*vl|\bvl\b|moondream|llava|gemma4/i.test(name));
    setKnownModels(names);
    if (!visualPreferenceTouched) setVisualEnabled(availableVisionModels.length > 0);
    setVisionModel(current => current === 'qwen2.5vl:3b' && !names.includes(current) && availableVisionModels[0]
      ? availableVisionModels[0] : current);
  }, [health?.models, visualPreferenceTouched]);
  useEffect(() => window.tasse.onModelEvent(event => {
    if (!visionPullId || event.id !== visionPullId) return;
    if (event.type === 'progress') {
      const progressValue = event.progress || {};
      setVisionPullStatus(progressValue.status || progressValue.digest || 'Vision-Modell wird geladen …');
    }
    if (event.type === 'complete') {
      setVisionPullId('');
      setVisionPullStatus('');
      window.tasse.health().then(result => {
        if (result?.models) setKnownModels(result.models.map(item => item.name));
      }).catch(() => undefined);
    }
    if (event.type === 'error' || event.type === 'cancelled') {
      setVisionPullId('');
      setVisionPullStatus('');
      if (event.type === 'error') setError((event.message || 'Vision-Modell konnte nicht installiert werden.') + ' Du kannst ein passendes Vision-GGUF auch über Einstellungen → Modellmanager importieren.');
    }
  }), [visionPullId]);



  const installVisionModel = async () => {
    if (visionPullId) return;
    setError('');
    setVisionPullStatus('Vision-Modell-Download wird gestartet …');
    try {
      const result = await window.tasse.pullModel(visionModel);
      setVisionPullId(result.id);
    } catch (e) {
      setVisionPullStatus('');
      setError((e.message || 'Vision-Modell konnte nicht installiert werden.') + ' Du kannst ein passendes Vision-GGUF auch über Einstellungen → Modellmanager importieren.');
    }
  };

  const startAnalysisForVideo = useCallback(async (nextVideo, automatic = false) => {
    if (!nextVideo?.path || !tools?.ready) throw new Error('Das Video oder die Clip-Werkzeuge sind noch nicht bereit.');
    if (!modelReady) throw new Error('Ollama oder das lokale Textmodell ist noch nicht bereit.');
    setVideo(nextVideo);
    setError(''); setWarning(''); setCandidates([]); setCandidateEdits({}); setVideoAnalysis(null); setSelected([]); setExports([]);
    setJobId('');
    setAnalysisRunning(true);
    setProgress(automatic ? 'Video geladen. Die lokale Highlight-Analyse startet …' : 'Analyse wird gestartet …');
    if (automatic) autoExportRef.current = true;
    const result = await window.tasse.startClipAnalysis({
      videoPath: nextVideo.path,
      model,
      profile,
      clipCount: automatic ? 5 : Number(clipCount),
      minDuration: automatic ? 20 : Number(minDuration),
      maxDuration: automatic ? 60 : Number(maxDuration),
      contextLength: 4096,
      visual: visualEnabled && (!automatic || visionModelReady),
      visionModel,
      frameInterval: Number(frameInterval),
    });
    setJobId(result.jobId);
    return result;
  }, [tools?.ready, modelReady, model, profile, clipCount, minDuration, maxDuration, visualEnabled, visionModel, visionModelReady, frameInterval]);

  const chooseVideo = async () => {
    setError(''); setWarning(''); setExports([]); setCandidates([]); setCandidateEdits({}); setVideoAnalysis(null); setSelected([]); setJobId('');
    try {
      const result = await window.tasse.pickClipVideo();
      if (result) setVideo(result);
    } catch (e) { setError(e.message || 'Video konnte nicht geöffnet werden.'); }
  };

  const startAnalysis = async () => {
    if (!video || !tools?.ready || busy) return;
    setBusy(true);
    autoLinkPipelineRef.current = false;
    autoExportRef.current = false;
    try { await startAnalysisForVideo(video, false); }
    catch (e) { setError(e.message || 'Analyse konnte nicht gestartet werden.'); setBusy(false); setAnalysisRunning(false); setProgress(''); }
  };

  const startLinkPipeline = async () => {
    if (busy || !sourceUrl.trim()) return;
    if (!rightsConfirmed) {
      setError('Bestätige bitte, dass du das Video selbst erstellt hast oder die erforderlichen Nutzungsrechte besitzt.');
      return;
    }
    if (!tools?.ready) {
      setError('Die Clip-Werkzeuge einschließlich yt-dlp sind noch nicht vollständig eingerichtet. Starte Start-TasseAI.cmd erneut und prüfe danach den Werkzeugstatus.');
      return;
    }
    if (!modelReady) {
      setError('Ollama oder das lokale Textmodell ist noch nicht bereit.');
      return;
    }
    setError(''); setWarning(''); setDownloadInfo(null); setCandidates([]); setExports([]); setOutputDirectory('');
    setVideo(null); setJobId(''); setDownloadId(''); downloadIdRef.current = '';
    autoLinkPipelineRef.current = true;
    autoExportRef.current = false;
    setBusy(true); setAnalysisRunning(false);
    setProgress('Videolink und verfügbare Qualität werden geprüft …');
    try {
      const result = await window.tasse.downloadClipUrl({ url: sourceUrl.trim(), rightsConfirmed: true });
      if (autoLinkPipelineRef.current && result?.downloadId) {
        downloadIdRef.current = result.downloadId;
        setDownloadId(result.downloadId);
      }
    } catch (e) {
      autoLinkPipelineRef.current = false;
      autoExportRef.current = false;
      downloadIdRef.current = '';
      setDownloadId('');
      setBusy(false);
      setProgress('');
      setError(e.message || 'Video-Download konnte nicht gestartet werden.');
    }
  };

  const cancelDownload = async () => {
    const id = downloadIdRef.current;
    if (!id) return;
    try { await window.tasse.cancelClipDownload(id); }
    catch (e) { setError(e.message || 'Download konnte nicht abgebrochen werden.'); }
  };

  const cancelAnalysis = async () => {
    if (!jobId) return;
    try { await window.tasse.cancelClipAnalysis(jobId); }
    catch (e) { setError(e.message || 'Analyse konnte nicht abgebrochen werden.'); }
  };

  useEffect(() => window.tasse.onClipEvent(event => {
    const type = String(event.type || '');
    if (type.startsWith('download-')) {
      if (!autoLinkPipelineRef.current) return;
      if (downloadIdRef.current && event.jobId && event.jobId !== downloadIdRef.current) return;
      if (!downloadIdRef.current && event.jobId) {
        downloadIdRef.current = event.jobId;
        setDownloadId(event.jobId);
      }
      if (type === 'download-progress') setProgress(event.message || 'Video wird heruntergeladen …');
      if (type === 'download-info') {
        setDownloadInfo(event);
        setProgress(event.message || 'Video gefunden. Download wird vorbereitet …');
      }
      if (type === 'download-complete') {
        downloadIdRef.current = '';
        setDownloadId('');
        setDownloadInfo(event);
        setVideo(event.video || null);
        setProgress('Download abgeschlossen. Jetzt werden automatisch TikTok-Clips erstellt …');
        void startAnalysisForVideo(event.video, true).catch(error => {
          autoLinkPipelineRef.current = false;
          autoExportRef.current = false;
          setError(error.message || 'Automatische Analyse konnte nicht gestartet werden.');
          setBusy(false); setAnalysisRunning(false); setProgress('');
        });
      }
      if (type === 'download-error' || type === 'download-cancelled') {
        autoLinkPipelineRef.current = false;
        autoExportRef.current = false;
        downloadIdRef.current = '';
        setDownloadId('');
        setBusy(false); setAnalysisRunning(false);
        setProgress('');
        if (type === 'download-error') setError(event.message || 'Video-Download fehlgeschlagen.');
        else setProgress(event.message || 'Download abgebrochen.');
      }
      return;
    }

    if (jobId && event.jobId && event.jobId !== jobId) return;
    if (type === 'progress' || type === 'export-progress') setProgress(event.message || 'Verarbeitung läuft …');
    if (type === 'warning') setWarning(event.message || 'Ein Teil der Analyse war nicht verfügbar.');
    if (type === 'complete') {
      const nextCandidates = Array.isArray(event.candidates) ? event.candidates : [];
      setVideoAnalysis({ ...(event.videoAnalysis || {}), cameraInset: event.cameraInset || null });
      setCandidates(nextCandidates);
      setSelected(nextCandidates.map(item => item.id));
      setAnalysisRunning(false);
      if (event.warning) setWarning(event.warning);
      if (autoLinkPipelineRef.current && autoExportRef.current) {
        if (!nextCandidates.length) {
          autoLinkPipelineRef.current = false; autoExportRef.current = false;
          setBusy(false); setError('Es wurden keine passenden Highlights gefunden. Das Video ist heruntergeladen, aber es konnten keine Clips erstellt werden.');
          setProgress('');
          return;
        }
        setProgress(nextCandidates.length + ' Highlights gefunden. TikTok-Clips werden jetzt exportiert …');
        void window.tasse.autoExportClips({
          jobId: event.jobId,
          clipIds: nextCandidates.map(item => item.id),
          format: 'vertical',
          burnSubtitles: true,
          edits: {},
          includeStreamerCam: true,
          effectPreset: 'auto',
        }).then(result => {
          setExports(result?.clips || []);
          setOutputDirectory(result?.outputDirectory || '');
          const exportWarnings = [...new Set((result?.clips || []).flatMap(item => [item.subtitleWarning, item.cameraOverlayWarning]).filter(Boolean))];
          if (exportWarnings.length) setWarning(exportWarnings.join(' '));
          setProgress((result?.clips || []).length + ' TikTok-Clips wurden erstellt. Du findest sie im Ausgabeordner.');
          autoLinkPipelineRef.current = false; autoExportRef.current = false;
          setBusy(false); setAnalysisRunning(false);
        }).catch(error => {
          autoLinkPipelineRef.current = false; autoExportRef.current = false;
          setBusy(false); setAnalysisRunning(false);
          setError(error.message || 'Der automatische Clip-Export ist fehlgeschlagen.');
        });
      } else {
        setProgress('Analyse abgeschlossen.');
        setBusy(false);
      }
    }
    if (type === 'error') {
      autoLinkPipelineRef.current = false; autoExportRef.current = false;
      setError(event.message || 'Clip-Analyse fehlgeschlagen.');
      setBusy(false); setAnalysisRunning(false); setProgress('');
    }
    if (type === 'cancelled') {
      autoLinkPipelineRef.current = false; autoExportRef.current = false;
      setBusy(false); setAnalysisRunning(false); setProgress('Analyse abgebrochen.');
    }
    if (type === 'export-complete') setOutputDirectory(event.outputDirectory || '');
  }), [jobId, startAnalysisForVideo]);

  const toggleSelected = id => setSelected(current => current.includes(id)
    ? current.filter(value => value !== id) : [...current, id]);
  const updateCandidate = (id, field, value) => setCandidateEdits(current => ({
    ...current,
    [id]: { ...(current[id] || {}), [field]: value },
  }));
  const candidateValue = (item, field) => {
    if (candidateEdits[item.id]?.[field] !== undefined) return candidateEdits[item.id][field];
    return field === 'hashtags' ? (item.hashtags || []).join(' ') : item[field];
  };

  const exportSelected = async () => {
    if (!jobId || !selected.length || busy) return;
    setBusy(true); setError(''); setProgress('Export wird vorbereitet …'); setOutputDirectory('');
    try {
      const result = await window.tasse.exportClips({ jobId, clipIds: selected, format, burnSubtitles, edits: candidateEdits, includeStreamerCam, effectPreset });
      if (result) {
        setExports(result.clips || []);
        setOutputDirectory(result.outputDirectory || '');
        const exportWarnings = [...new Set((result.clips || []).flatMap(item => [item.subtitleWarning, item.cameraOverlayWarning]).filter(Boolean))];
        if (exportWarnings.length) setWarning(exportWarnings.join(' '));
        setProgress((result.clips || []).length + ' Clips wurden exportiert.');
      } else setProgress('Export abgebrochen.');
    } catch (e) { setError(e.message || 'Clip-Export fehlgeschlagen.'); }
    finally { setBusy(false); }
  };

  const openOutput = async () => {
    if (!outputDirectory) return;
    try { await window.tasse.openClipOutput(outputDirectory); }
    catch (e) { setError(e.message || 'Exportordner konnte nicht geöffnet werden.'); }
  };

  const openTikTok = async () => {
    try { await window.tasse.openTikTokUpload(); }
    catch (e) { setError(e.message || 'TikTok konnte nicht geöffnet werden.'); }
  };

  return <section className="clip-page">
    <header className="page-topbar clip-page-topbar">
      <div><div className="eyebrow">VIDEO-ASSISTENT</div><h1>Video-Clips</h1><p className="topbar-subtitle">Wähle ein Video. Tasse AI findet spannende Stellen und macht fertige Kurzvideos daraus.</p></div>
      <div className="clip-header-actions">
        <button className="secondary-button" onClick={() => setSimpleMode(value => !value)}>{simpleMode ? <Settings2 size={13}/> : <CheckCircle2 size={13}/>} {simpleMode ? 'Mehr Einstellungen' : 'Einfache Ansicht'}</button>
        {!simpleMode && <button className="secondary-button" onClick={refreshTools} disabled={busy}><RefreshCw size={13}/> Werkzeuge prüfen</button>}
      </div>
    </header>

    <div className="clip-content">
      <section className="clip-card clip-setup">
        <div className="clip-card-heading"><div className="clip-heading-icon"><Clapperboard size={18}/></div><div><h2>Schritt 1 · Video auswählen</h2><p>Du brauchst nur dein Video. Den Rest erledigt Tasse AI.</p></div></div>
        <div className="clip-source-row">
          <div className="clip-source-info"><Video size={20}/><div><strong>{video ? video.name : 'Welches Video sollen wir bearbeiten?'}</strong><small>{video ? formatDuration(video.duration) + ' · ' + video.width + ' × ' + video.height : 'Unterstützt MP4, MOV, MKV, WebM und weitere Formate.'}</small></div></div>
          <button className="primary-button" onClick={chooseVideo} disabled={busy}><FolderOpen size={14}/> {video ? 'Anderes Video wählen' : 'Video auswählen'}</button>
        </div>
        <div className="clip-url-import">
          <div className="clip-card-heading"><div className="clip-heading-icon"><Upload size={17}/></div><div><h3>Oder einen YouTube- / Twitch-Link einfügen</h3><p>Tasse AI lädt das Video herunter, findet Highlights und exportiert daraus automatisch bis zu 5 TikTok-Clips.</p></div></div>
          <label className="clip-url-label" htmlFor="clip-source-url">Videolink</label>
          <input
            id="clip-source-url"
            className="clip-url-input"
            type="url"
            inputMode="url"
            autoComplete="url"
            maxLength={2048}
            placeholder="https://www.youtube.com/watch?v=… oder https://www.twitch.tv/videos/…"
            value={sourceUrl}
            onChange={event => { setSourceUrl(event.target.value); setRightsConfirmed(false); }}
            disabled={busy}
          />
          <label className="clip-rights-confirm">
            <input type="checkbox" checked={rightsConfirmed} onChange={event => setRightsConfirmed(event.target.checked)} disabled={busy}/>
            <span>Ich habe das Video selbst erstellt oder eine ausdrückliche Erlaubnis, und der Download ist nach den Regeln der Plattform zulässig.</span>
          </label>
          <div className="clip-url-actions">
            <button className="primary-button" onClick={startLinkPipeline} disabled={busy || !sourceUrl.trim() || !rightsConfirmed || !tools?.ready || !modelReady}>
              <Scissors size={14}/>{busy && autoLinkPipelineRef.current ? 'Video wird verarbeitet …' : 'Link laden & TikTok-Clips erstellen'}
            </button>
            {downloadId && <button className="secondary-button" onClick={cancelDownload}><Square size={13}/> Download abbrechen</button>}
          </div>
          {downloadInfo && <small className="clip-download-info">
            {downloadInfo.title || downloadInfo.sourceTitle || 'Video'}{downloadInfo.duration ? ' · ' + formatDuration(downloadInfo.duration) : ''}
            {Number.isFinite(Number(downloadInfo.estimatedSize)) ? ' · ca. ' + Number(downloadInfo.estimatedSize).toFixed(2) + ' GB' : ''}
            {downloadInfo.estimateExact === false ? ' · geschätzt' : ''}
          </small>}
          <small className="clip-footnote">Unterstützt öffentliche Einzelvideos, Twitch-VODs und Twitch-Clips, soweit der Download nach Plattformregeln zulässig ist. Keine Livestreams, Playlists, privaten Videos oder Umgehung von Login, DRM oder Bezahlschranken. Die Analyse läuft lokal ohne Cloud-KI. TikTok veröffentlicht nichts automatisch. Ergebnisse landen unter Videos\\TasseAI-Clips. Die heruntergeladene Quelle bleibt in %LOCALAPPDATA%\\TasseAI\\downloads, damit du später erneut exportieren kannst; lösche sie bei Bedarf manuell.</small>
          {busy && autoLinkPipelineRef.current && <div className="clip-url-progress" role="status"><Generating label={progress || 'Video wird verarbeitet …'}/></div>}
        </div>
        <div className={`clip-ready-line ${tools?.ready ? 'ready' : 'needs-setup'}`}>
          <span className="clip-ready-dot"/>
          <span>{tools?.ready ? 'Clip Studio ist vollständig eingerichtet und startklar.' : 'Die automatische Clip-Einrichtung ist noch nicht vollständig.'}</span>
          <button className="quiet-button" onClick={refreshTools} disabled={busy}><RefreshCw size={12}/> Status prüfen</button>
        </div>
        {!simpleMode && <div className="clip-tool-setup">
          <p>Du musst nichts herunterladen oder auswählen. Tasse AI richtet diese Programme beim Start über Start-TasseAI.cmd automatisch ein und prüft sie bei jedem Start.</p>
          <div className="clip-tools-grid">
            {TOOL_OPTIONS.map(tool => {
              const item = tools?.tools?.[tool.id];
              return <div className="clip-tool" key={tool.id}>
                <div><span className={item?.available ? 'clip-tool-dot ok' : 'clip-tool-dot'}/><strong>{tool.label}</strong><small>{item?.available ? 'Installiert und gefunden' : 'Wird beim nächsten App-Start automatisch eingerichtet'}</small></div>
                <span className="clip-tool-state">{item?.available ? 'Bereit' : 'Wartet'}</span>
              </div>;
            })}
          </div>
          <p className="clip-footnote">Die Programme liegen im lokalen Tasse-AI-Ordner deines Windows-Benutzers. Bereits korrekt installierte Dateien werden nicht erneut heruntergeladen.</p>
        </div>}
      </section>

      <section className="clip-card">
        <div className="clip-card-heading"><div className="clip-heading-icon"><Scissors size={18}/></div><div><h2>Schritt 2 · Highlights finden</h2><p>Die KI sucht automatisch spannende Momente. Du kannst die Ergebnisse danach selbst auswählen.</p></div></div>
        {simpleMode && <div className="clip-simple-explainer"><strong>Empfohlene Einstellungen sind schon gewählt.</strong><span>5 Clips · Hochformat für TikTok und Shorts · Untertitel eingeschaltet · passende Bild-Effekte</span><span>Streamer-Kamera wird erkannt und bei sicherer Erkennung extra im Hochformat platziert.</span></div>}
        {!simpleMode && <div className="clip-options">
          <label><span>Profil</span><select value={profile} onChange={e => setProfile(e.target.value)}>{PROFILE_OPTIONS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
          <label><span>Anzahl der Clips</span><select value={clipCount} onChange={e => setClipCount(e.target.value)}>{['3', '5', '8', '12', '20'].map(x => <option key={x} value={x}>{x} Highlights</option>)}</select></label>
          <label><span>Minimale Länge</span><select value={minDuration} onChange={e => setMinDuration(e.target.value)}>{['15', '20', '30'].map(x => <option key={x} value={x}>{x} Sekunden</option>)}</select></label>
          <label><span>Maximale Länge</span><select value={maxDuration} onChange={e => setMaxDuration(e.target.value)}>{['45', '60', '75', '90'].map(x => <option key={x} value={x}>{x} Sekunden</option>)}</select></label>
          <label><span>Exportformat</span><select value={format} onChange={e => setFormat(e.target.value)}><option value="vertical">9:16 · 1080 × 1920</option><option value="original">Originalformat</option></select></label>
        </div>}
        {!simpleMode && <div className="clip-enhanced-options">
          <label className="clip-check-option">
            <input type="checkbox" checked={visualEnabled} onChange={e => { setVisualPreferenceTouched(true); setVisualEnabled(e.target.checked); }}/>
            <span><Eye size={14}/><strong>Visuelle Highlights erkennen</strong><small>Bildinhalte, Spielereignisse und sichtbare Wendungen lokal analysieren</small></span>
          </label>
          <label className="clip-check-option">
            <input type="checkbox" checked={burnSubtitles} onChange={e => setBurnSubtitles(e.target.checked)}/>
            <span><Captions size={14}/><strong>Untertitel ins Video einbrennen</strong><small>Untertitel bleiben direkt sichtbar; SRT wird zusätzlich gespeichert</small></span>
          </label>
          <label className="clip-check-option">
            <input type="checkbox" checked={includeStreamerCam} onChange={e => setIncludeStreamerCam(e.target.checked)} disabled={!videoAnalysis?.cameraDetected || format === 'original'}/>
            <span><Video size={14}/><strong>Streamer-Kamera extra einblenden</strong><small>{format === 'original' ? 'Die separate Kamera-Platzierung funktioniert nur im Hochformat.' : videoAnalysis?.cameraDetected ? 'Erkannt bei ' + videoAnalysis.cameraInset.location + ' · wird im Hochformat größer unten platziert' : 'Wird nur aktiv, wenn die Bildanalyse eine echte Kamera-Kachel sicher erkennt'}</small></span>
          </label>
          <label className="clip-check-option">
            <span><Film size={14}/><strong>Automatische Video-Effekte</strong><small>Farbe, Kontrast, Schärfe und dezente Vignette passend zum Videothema</small></span>
            <select value={effectPreset} onChange={e => setEffectPreset(e.target.value)}>
              <option value="auto">Automatisch passend</option>
              <option value="gaming">Gaming</option>
              <option value="podcast">Podcast / Stream</option>
              <option value="reaction">Reaction</option>
              <option value="tutorial">Tutorial</option>
              <option value="vlog">Vlog</option>
              <option value="none">Ohne Farb-Effekte</option>
            </select>
          </label>
          {visualEnabled && <div className="clip-vision-settings">
            <label><span>Lokales Vision-Modell</span><select value={visionModel} onChange={e => setVisionModel(e.target.value)}>
              {[...new Set([visionModel, ...visionModels, 'qwen2.5vl:3b'])].map(name => <option key={name} value={name}>{name}{knownModels.includes(name) ? ' · installiert' : ' · nicht installiert'}</option>)}
            </select></label>
            <label><span>Bildabstand</span><select value={frameInterval} onChange={e => setFrameInterval(e.target.value)}>
              <option value="2">2 Sekunden · genauer, langsamer</option>
              <option value="5">5 Sekunden · empfohlen</option>
              <option value="8">8 Sekunden · schneller</option>
              <option value="12">12 Sekunden · grob</option>
            </select></label>
            {visionModelReady ? <small>Lokales Vision-Modell ist installiert.</small> : <small>Benötigt Ollama 0.7.0 oder neuer. Das Modell benötigt ca. 3,2 GB Download.</small>}
            {!visionModelReady && <button className="secondary-button" onClick={installVisionModel} disabled={Boolean(visionPullId) || busy}>
              <Download size={13}/>{visionPullId ? 'Vision-Modell wird geladen …' : 'Vision-Modell installieren · ca. 3,2 GB'}
            </button>}
            {visionPullStatus && <small className="clip-vision-progress">{visionPullStatus}</small>}
          </div>}
        </div>}
        <div className="clip-action-row">
          <span className="clip-model-note">{modelReady ? 'KI bereit' : 'Die lokale KI ist gerade nicht verbunden.'}{visualEnabled ? ' · Bildanalyse aktiv' : ' · Sprach- und Untertitelanalyse'}</span>{!modelReady && <span className="clip-model-note">Starte Ollama oder prüfe die Einstellungen.</span>}
          {analysisRunning && jobId
            ? <button className="stop-agent" onClick={cancelAnalysis}><Square size={12}/> Analyse stoppen</button>
            : <button className="primary-button clip-main-action" disabled={!video || !tools?.ready || !modelReady || (visualEnabled && !visionModelReady) || busy} onClick={startAnalysis}><Play size={14}/> {busy ? 'Bitte kurz warten …' : 'Highlights für mich finden'}</button>}
        </div>
        {progress && <div className="clip-progress clip-generating"><Generating label={progress} /></div>}
        {videoAnalysis && <div className="clip-context-card">
          <div><strong>Worum geht es in deinem Video?</strong><p>{videoAnalysis.summary || 'Der Inhalt wurde grob analysiert.'}</p>
          {videoAnalysis.category && <small>Erkanntes Thema: {videoAnalysis.category === 'gaming' ? 'Gaming' : videoAnalysis.category === 'podcast' ? 'Podcast / Stream' : videoAnalysis.category === 'reaction' ? 'Reaction' : videoAnalysis.category === 'tutorial' ? 'Tutorial' : videoAnalysis.category === 'vlog' ? 'Vlog' : 'Allgemein'}</small>}
          {videoAnalysis.topics?.length > 0 && <small>Themen: {videoAnalysis.topics.join(' · ')}</small>}
          {videoAnalysis.visualSummary && <small>Im Bild erkannt: {videoAnalysis.visualSummary}</small>}
          {videoAnalysis.warning && <small>{videoAnalysis.warning}</small>}</div>
          <div className="clip-camera-status">
            {videoAnalysis.cameraDetected
              ? <><CheckCircle2 size={15}/><span><strong>Streamer-Kamera erkannt</strong><small>{videoAnalysis.cameraLocation || 'Position gefunden'} · wird beim Hochformat-Export extra eingeblendet</small></span></>
              : videoAnalysis.cameraWarning
                ? <><AlertCircle size={15}/><span><strong>Kamera-Erkennung nicht verfügbar</strong><small>Die Analyse konnte die Kamera-Position nicht zuverlässig prüfen.</small></span></>
                : videoAnalysis.cameraChecked
                  ? <><AlertCircle size={15}/><span><strong>Keine klare Streamer-Kamera gefunden</strong><small>Der normale Bildausschnitt bleibt erhalten.</small></span></>
                  : <><Eye size={15}/><span><strong>Bildanalyse nicht aktiviert</strong><small>Für Kamera-Erkennung wird ein lokales Vision-Modell benötigt.</small></span></>}
          </div>
        </div>}
        {warning && <div className="clip-warning"><AlertCircle size={14}/>{warning}</div>}
        {candidates.length > 0 && <div className="clip-results">
          <div className="clip-results-heading"><strong>{candidates.length} Highlights erkannt</strong><span>{simpleMode ? 'Die spannendsten Vorschläge zuerst' : 'Nach redaktionellem Potenzial sortiert'}</span></div>
          {candidates.map((item, index) => <article className="clip-candidate" key={item.id}>
            <input aria-label={`Clip ${index + 1} auswählen`} type="checkbox" checked={selected.includes(item.id)} onChange={() => toggleSelected(item.id)}/>
            <div className="clip-candidate-main">
              <div className="clip-candidate-title"><strong>{index + 1}. {candidateValue(item, 'title')}</strong><span>{simpleMode ? (item.source === 'visual' ? 'Im Bild erkannt' : 'Im Ton erkannt') : item.score + '/100 · ' + (item.source === 'visual' ? 'Bild' : 'Sprache')}</span></div>
              <small>{formatDuration(Number(candidateValue(item, 'start')))} – {formatDuration(Number(candidateValue(item, 'end')))} · {formatDuration(Number(candidateValue(item, 'end')) - Number(candidateValue(item, 'start')))}</small>
              <p>{item.reason}</p>{item.source === 'visual' && <small className="clip-visual-label">{simpleMode ? 'Auch anhand des Bildes erkannt' : 'Visuell erkannt' + (item.eventType ? ' · ' + item.eventType : '')}</small>}
              <div className="clip-caption-preview">{candidateValue(item, 'caption')} {String(candidateValue(item, 'hashtags')).split(/[\s,]+/).filter(Boolean).map(tag => '#' + tag.replace(/^#+/, '')).join(' ')}</div>
              <details className="clip-candidate-editor">
                <summary>Clip bearbeiten</summary>
                <div className="clip-editor-fields">
                  <label><span>Start (Sekunden)</span><input type="number" min="0" max={video?.duration || undefined} step="0.5" value={candidateValue(item, 'start')} onChange={event => updateCandidate(item.id, 'start', event.target.value)}/></label>
                  <label><span>Ende (Sekunden)</span><input type="number" min="0" max={video?.duration || undefined} step="0.5" value={candidateValue(item, 'end')} onChange={event => updateCandidate(item.id, 'end', event.target.value)}/></label>
                  <label className="clip-editor-wide"><span>Titel</span><input type="text" maxLength="100" value={candidateValue(item, 'title')} onChange={event => updateCandidate(item.id, 'title', event.target.value)}/></label>
                  <label className="clip-editor-wide"><span>Beschreibung</span><textarea rows="2" maxLength="500" value={candidateValue(item, 'caption')} onChange={event => updateCandidate(item.id, 'caption', event.target.value)}/></label>
                  <label className="clip-editor-wide"><span>Hashtags (mit Leerzeichen trennen)</span><input type="text" value={candidateValue(item, 'hashtags')} onChange={event => updateCandidate(item.id, 'hashtags', event.target.value)}/></label>
                </div>
                <small>Die Änderungen werden erst beim Export verwendet. Ungültige Zeitbereiche werden abgelehnt.</small>
              </details>
            </div>
          </article>)}
          <div className="clip-export-row">
            <span>{selected.length} von {candidates.length} ausgewählt</span>
            <button className="primary-button" disabled={!selected.length || busy} onClick={exportSelected}><Download size={13}/> {selected.length} Clips erstellen und speichern</button>
          </div>
        </div>}
      </section>

      {exports.length > 0 && <section className="clip-card">
        <div className="clip-card-heading"><div className="clip-heading-icon"><CheckCircle2 size={18}/></div><div><h2>3. Fertige Clips</h2><p>Videodateien, Cover, Untertitel und Beschreibung liegen im Exportordner.</p></div><div className="clip-header-actions"><button className="secondary-button" onClick={openOutput}><FolderOpen size={13}/> Clips ansehen</button><button className="primary-button" onClick={openTikTok}><Upload size={13}/> TikTok öffnen</button></div></div>
        <div className="clip-export-grid">
          {exports.map(item => <article className="clip-export-item" key={item.id}>
            <div className="clip-export-cover"><Film size={24}/><span>Cover gespeichert</span></div>
            <strong>{item.title}</strong>
            <p>{item.caption}</p>
            <small>{item.hashtags.map(tag => '#' + tag).join(' ')}</small>
            <div className="clip-file-links"><span>MP4</span><span>Cover JPG</span>{item.srtUrl && <span>SRT</span>}<span>Beschreibung TXT</span>{item.cameraOverlayApplied && <span>Streamer-Cam</span>}<span>Effekte: {item.effectPreset === 'auto' ? item.effectCategory : item.effectPreset}</span></div>
          </article>)}
        </div>
      </section>}

      <details className="clip-help-details"><summary><AlertCircle size={14}/> Noch Fragen? Was macht Tasse AI mit meinem Video?</summary><p>Dein Video wird lokal auf diesem Computer analysiert. Die KI findet mögliche Höhepunkte, aber garantiert keine Aufrufe. Prüfe jeden Clip vor dem Veröffentlichen und verwende nur Videos, die du bearbeiten und hochladen darfst. TikTok wird nur geöffnet – du entscheidest selbst, ob du etwas veröffentlichst.</p></details>
      {error && <div className="inline-error"><AlertCircle size={14}/>{error}</div>}
    </div>
  </section>;
}

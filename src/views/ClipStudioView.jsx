import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Generating from '../components/Generating.jsx';
import { AUTO_TIKTOK_CLIP_COUNT, resolveClipCount } from '../utils/clip-workflow.mjs';
import { AlertCircle, CheckCircle2, Clapperboard, Film, FolderOpen, Play, RefreshCw, Scissors, Settings2, Square, Upload, Video, Eye, Captions, Download, ExternalLink, Copy } from 'lucide-react';

const PROFILE_OPTIONS = [
  { id: 'universal', label: 'Universal' },
  { id: 'gaming', label: 'Gaming / Minecraft' },
  { id: 'podcast', label: 'Podcast / Stream' },
  { id: 'reaction', label: 'Reaction' },
  { id: 'tutorial', label: 'Tutorial / Wissen' },
  { id: 'creator', label: 'Creator / Vlog' },
  { id: 'funny', label: 'Funny / Comedy' },
  { id: 'vlog', label: 'Vlog / Erlebnis' },
];
const TOOL_OPTIONS = [
  { id: 'ffmpeg', label: 'FFmpeg', help: 'Video schneiden und umwandeln' },
  { id: 'ffprobe', label: 'FFprobe', help: 'Video prüfen und Zeitlänge lesen' },
  { id: 'whisperCli', label: 'whisper-cli.exe', help: 'Lokale Spracherkennung von whisper.cpp' },
  { id: 'whisperModel', label: 'Whisper-Modell', help: 'Mehrsprachige lokale Transkription' },
];

function formatDuration(seconds) {
  const value = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(value / 3600);
  const m = Math.floor((value % 3600) / 60);
  const s = value % 60;
  return h ? h + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0')
    : m + ':' + String(s).padStart(2, '0');
}

const PIPELINE_STEPS = [
  'Link & Video laden',
  'KI-Analyse & Highlights',
  'TikTok-Schnitt, Kamera & Effekte',
  'Untertitel, Caption & Cover',
];

function getPipelineStep(status) {
  const value = String(status || '').toLocaleLowerCase('de');
  if (/cover|caption|hashtags|postpaket|untertitel/.test(value)) return 3;
  if (/clip\s+\d+\/|clips? werden|render|export|bild-effekt|hochformat|schnitt/.test(value)) return 2;
  if (/audio|whisper|transkript|highlight|visuell|bild(er)?|analyse|analysiert|ordnet|bewertet|gesamtvergleich/.test(value)) return 1;
  return 0;
}

export default function ClipStudioView({ health, onRefresh }) {
  const [tools, setTools] = useState(null);  const [ollamaSnapshot, setOllamaSnapshot] = useState(health || { ok: false, models: [] });
  const [ollamaChecking, setOllamaChecking] = useState(false);
  const [ollamaCheckStatus, setOllamaCheckStatus] = useState('');
  const [clipTextModelChoice, setClipTextModelChoice] = useState(() => {
    try { return localStorage.getItem('tasse.clipTextModel') || localStorage.getItem('tasse.chatModel') || 'qwen3:4b'; }
    catch { return 'qwen3:4b'; }
  });
  const [video, setVideo] = useState(null);
  const [profile, setProfile] = useState('universal');
  const [clipCount, setClipCount] = useState(String(AUTO_TIKTOK_CLIP_COUNT));
  const [minDuration, setMinDuration] = useState('20');
  const [maxDuration, setMaxDuration] = useState('60');
  const [format, setFormat] = useState('vertical');
  const [framing, setFraming] = useState('blur');
  const [subtitleStyle, setSubtitleStyle] = useState('tiktok');
  const [renderQuality, setRenderQuality] = useState('balanced');
  const [exportFps, setExportFps] = useState('source');
  const [normalizeAudio, setNormalizeAudio] = useState(true);
  const [jumpCuts, setJumpCuts] = useState(true);
  const [autoTikTok, setAutoTikTok] = useState(true);
  const [autoBroll, setAutoBroll] = useState(true);
  const [brollResults, setBrollResults] = useState([]);
  const [brollByClip, setBrollByClip] = useState({});
  const [brollBusy, setBrollBusy] = useState(false);
  const [musicTracks, setMusicTracks] = useState([]);
  const [musicQuery, setMusicQuery] = useState('instrumental background music');
  const [musicId, setMusicId] = useState('');
  const [musicBusy, setMusicBusy] = useState(false);
  const [musicVolume, setMusicVolume] = useState('16');
  const [beatSync, setBeatSync] = useState(true);
  const [editorClipId, setEditorClipId] = useState('');
  const [previewPosition, setPreviewPosition] = useState(0);
  const previewRef = useRef(null);
  const autoBrollSearchRef = useRef(new Set());
  const autoMusicSearchRef = useRef(new Set());
  const [jobId, setJobId] = useState('');
  const [candidates, setCandidates] = useState([]);
  const [candidateStats, setCandidateStats] = useState(null);
  const [feedbackVotes, setFeedbackVotes] = useState({});
  const [candidateEdits, setCandidateEdits] = useState({});
  const [videoAnalysis, setVideoAnalysis] = useState(null);
  const [includeStreamerCam, setIncludeStreamerCam] = useState(true);
  const [effectPreset, setEffectPreset] = useState('auto');
  const [zoomPreset, setZoomPreset] = useState('slow-in');
  const [selected, setSelected] = useState([]);
  const [exports, setExports] = useState([]);
  const [outputDirectory, setOutputDirectory] = useState('');
  const [progress, setProgress] = useState('');
  const [transcriptionProgress, setTranscriptionProgress] = useState(null);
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
  const [linkPrepared, setLinkPrepared] = useState(false);
  const [youtApiKeyDraft, setYoutApiKeyDraft] = useState('');
  const [youtApiBusy, setYoutApiBusy] = useState(false);
  const [youtUsageConfirmed, setYoutUsageConfirmed] = useState(false);
  const [youtDownloadId, setYoutDownloadId] = useState('');
  const completedYoutDownloadsRef = useRef(new Set());
  const autoLinkPipelineRef = useRef(false);
  const autoExportRef = useRef(false);
  const visionModels = useMemo(() => knownModels.filter(name => /vision|qwen.*vl|\bvl\b|moondream|llava|gemma4/i.test(name)), [knownModels]);
  const visionModelReady = knownModels.includes(visionModel);
  const textModels = Array.isArray(ollamaSnapshot?.models) ? ollamaSnapshot.models : (health?.models || []);
  const model = useMemo(() => {
    const names = textModels.map(item => item.name);
    if (names.includes(clipTextModelChoice)) return clipTextModelChoice;
    const chatDefault = (() => { try { return localStorage.getItem('tasse.chatModel') || ''; } catch { return ''; } })();
    if (names.includes(chatDefault)) return chatDefault;
    return names.includes('qwen3:4b') ? 'qwen3:4b' : names[0] || clipTextModelChoice;
  }, [textModels, clipTextModelChoice]);
  const modelReady = Boolean(ollamaSnapshot?.ok && textModels.some(item => item.name === model));

  const checkOllamaConnection = async () => {
    if (ollamaChecking) return;
    setOllamaChecking(true);
    setOllamaCheckStatus('Prüfe Ollama und das ausgewählte Textmodell …');
    try {
      const snapshot = await window.tasse.health();
      setOllamaSnapshot(snapshot || { ok: false, models: [] });
      const names = (snapshot?.models || []).map(item => item.name);
      setKnownModels(names);
      if (!snapshot?.ok) setOllamaCheckStatus('Ollama antwortet unter http://127.0.0.1:11434 nicht. Starte Ollama unter Windows und prüfe erneut.');
      else if (!names.includes(model)) setOllamaCheckStatus('Ollama läuft, aber das gewählte Textmodell „' + model + '“ ist nicht installiert. Öffne Einstellungen → Modellmanager.');
      else setOllamaCheckStatus('Verbindung erfolgreich: ' + model + ' ist installiert und erreichbar.');
      if (typeof onRefresh === 'function') await onRefresh();
    } catch (error) {
      setOllamaCheckStatus(error.message || 'Ollama konnte nicht geprüft werden.');
    } finally {
      setOllamaChecking(false);
    }
  };

  const refreshTools = useCallback(async () => {
    try {
      const next = await window.tasse.clipStatus();
      setTools(next);
      setYoutUsageConfirmed(Boolean(next?.youtApi?.usageConfirmed));
    } catch (e) { setError(e.message || 'Clip-Werkzeuge konnten nicht geprüft werden.'); }
  }, []);

  useEffect(() => { refreshTools(); }, [refreshTools]);  useEffect(() => {
    if (!health) return;
    setOllamaSnapshot(health);
    setKnownModels((health.models || []).map(item => item.name));
  }, [health]);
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

  const saveYoutApiKey = async () => {
    if (!youtApiKeyDraft.trim() || youtApiBusy) return;
    setYoutApiBusy(true);
    setError('');
    try {
      const next = await window.tasse.saveYoutApiKey(youtApiKeyDraft.trim());
      setTools(current => ({ ...(current || {}), youtApi: next }));
      setYoutApiKeyDraft('');
      setProgress('Yout-API-Schlüssel wurde verschlüsselt auf diesem PC gespeichert.');
    } catch (e) {
      setError(e.message || 'Yout-API-Schlüssel konnte nicht gespeichert werden.');
    } finally { setYoutApiBusy(false); }
  };

  const removeYoutApiKey = async () => {
    if (youtApiBusy) return;
    setYoutApiBusy(true);
    setError('');
    try {
      const next = await window.tasse.removeYoutApiKey();
      setTools(current => ({ ...(current || {}), youtApi: next }));
      setYoutUsageConfirmed(false);
      setProgress('Der gespeicherte Yout-API-Schlüssel wurde entfernt.');
    } catch (e) {
      setError(e.message || 'Yout-API-Schlüssel konnte nicht entfernt werden.');
    } finally { setYoutApiBusy(false); }
  };

  const setYoutUsageConsent = async checked => {
    setYoutUsageConfirmed(checked);
    setError('');
    try {
      const next = await window.tasse.setYoutUsageConfirmation(checked);
      setTools(current => ({ ...(current || {}), youtApi: next }));
    } catch (e) {
      setYoutUsageConfirmed(!checked);
      setError(e.message || 'Yout-Nutzungsbestätigung konnte nicht gespeichert werden.');
    }
  };

  const cancelSourceDownload = async () => {
    try {
      if (youtDownloadId) await window.tasse.cancelYoutDownload(youtDownloadId);
      else await window.tasse.stopClipDownloadWatch();
      setProgress('Download wird abgebrochen …');
    } catch (e) {
      setError(e.message || 'Download konnte nicht abgebrochen werden.');
    }
  };

  const startAnalysisForVideo = useCallback(async (nextVideo, automatic = false, sourceUrlForCaptions = '') => {
    if (!nextVideo?.path || !tools?.ready) throw new Error('Das Video oder die Clip-Werkzeuge sind noch nicht bereit.');
    const freshHealth = await window.tasse.health();
    setOllamaSnapshot(freshHealth || { ok: false, models: [] });
    setKnownModels((freshHealth?.models || []).map(item => item.name));
    if (!freshHealth?.ok) throw new Error('Ollama ist unter http://127.0.0.1:11434 nicht erreichbar. Starte Ollama unter Windows und klicke danach auf „Ollama prüfen“.');
    if (!(freshHealth.models || []).some(item => item.name === model)) {
      throw new Error('Das ausgewählte Textmodell „' + model + '“ ist nicht installiert. Öffne Einstellungen → Modellmanager und installiere es oder wähle ein installiertes Modell aus.');
    }
    if (visualEnabled && !(freshHealth.models || []).some(item => item.name === visionModel)) {
      throw new Error('Das ausgewählte Vision-Modell „' + visionModel + '“ ist nicht installiert. Installiere es oder schalte „Visuelle Highlights erkennen“ aus.');
    }
    if (typeof onRefresh === 'function') await onRefresh();
    setVideo(nextVideo);
    setError(''); setWarning(''); setCandidates([]); setCandidateStats(null); setCandidateEdits({}); setVideoAnalysis(null); setSelected([]); setExports([]); setFeedbackVotes({});
    setTranscriptionProgress(null);
    setJobId('');
    setAnalysisRunning(true);
    setProgress(automatic ? 'Video geladen. Die lokale Highlight-Analyse startet …' : 'Analyse wird gestartet …');
    if (automatic) autoExportRef.current = autoTikTok;
    const result = await window.tasse.startClipAnalysis({
      videoPath: nextVideo.path,
      sourceUrl: sourceUrlForCaptions || undefined,
      model,
      profile,
      clipCount: resolveClipCount(clipCount, automatic),
      minDuration: automatic ? 20 : Number(minDuration),
      maxDuration: automatic ? 60 : Number(maxDuration),
      contextLength: Number(localStorage.getItem('tasse.context') || 4096),
      maxTokens: Number(localStorage.getItem('tasse.maxTokens') || 4096),
      visual: visualEnabled && (!automatic || visionModelReady),
      visionModel,
      frameInterval: Number(frameInterval),
    });
    setJobId(result.jobId);
    return result;
  }, [tools?.ready, modelReady, model, profile, clipCount, minDuration, maxDuration, visualEnabled, visionModel, visionModelReady, frameInterval, autoTikTok, onRefresh]);

  const chooseVideo = async () => {
    setError(''); setWarning(''); setExports([]); setCandidates([]); setCandidateStats(null); setCandidateEdits({}); setVideoAnalysis(null); setSelected([]); setJobId(''); setFeedbackVotes({});
    try {
      const result = await window.tasse.pickClipVideo();
      if (!result) return;
      if (autoLinkPipelineRef.current && linkPrepared) {
        setBusy(true);
        setLinkPrepared(false);
        setProgress('Datei ausgewählt. Die lokale Highlight-Analyse startet …');
        try {
          await startAnalysisForVideo(result, true, sourceUrl.trim());
        } catch (error) {
          autoLinkPipelineRef.current = false;
          autoExportRef.current = false;
          setError(error.message || 'Automatische Analyse konnte nicht gestartet werden.');
          setBusy(false); setAnalysisRunning(false); setProgress('');
        }
      } else {
        setVideo(result);
      }
    } catch (e) { setError(e.message || 'Video konnte nicht geöffnet werden.'); }
  };

  const startAnalysis = async () => {
    if (!video || !tools?.ready || busy) return;
    setBusy(true);
    setLinkPrepared(false);
    autoLinkPipelineRef.current = autoTikTok;
    autoExportRef.current = autoTikTok;
    try { await startAnalysisForVideo(video, false); }
    catch (e) { setError(e.message || 'Analyse konnte nicht gestartet werden.'); setBusy(false); setAnalysisRunning(false); setProgress(''); }
  };

  const startLinkPipeline = async () => {
    if (busy || !sourceUrl.trim()) return;
    if (!rightsConfirmed) {
      setError('Bestätige bitte, dass du die schriftliche Erlaubnis des Creators hast und der gewählte Downloadweg für dieses Video erlaubt ist.');
      return;
    }
    if (!tools?.ready) {
      setError('Die lokalen Clip-Werkzeuge sind noch nicht vollständig eingerichtet. Starte Start-TasseAI.cmd erneut und prüfe danach den Werkzeugstatus.');
      return;
    }
    if (!modelReady) {
      setError('Ollama oder das lokale Textmodell ist noch nicht bereit.');
      return;
    }
    setError(''); setWarning(''); setCandidates([]); setExports([]); setOutputDirectory('');
    setVideo(null); setJobId(''); setLinkPrepared(false);
    autoLinkPipelineRef.current = false;
    autoExportRef.current = false;
    setYoutDownloadId('');
    completedYoutDownloadsRef.current.clear();
    setProgress('Videolink wird geprüft und der Download-Ordner wird vorbereitet …');
    autoLinkPipelineRef.current = true;
    autoExportRef.current = false;
    setBusy(true);
    try {
      const result = await window.tasse.openClipSourcePage({
        url: sourceUrl.trim(),
        rightsConfirmed: true,
        useYoutApi: Boolean(tools?.youtApi?.enabled),
      });
      if (result?.downloadId && !completedYoutDownloadsRef.current.has(result.downloadId)) {
        setYoutDownloadId(result.downloadId);
      }
      setLinkPrepared(true);
      setProgress((result?.message || 'Die offizielle Download-Seite wurde geöffnet.') + (result?.downloadDirectory ? ' Download-Ordner: ' + result.downloadDirectory : '') + (result?.monitorWarning ? ' ' + result.monitorWarning : ''));
    } catch (e) {
      autoLinkPipelineRef.current = false;
      autoExportRef.current = false;
      setLinkPrepared(false);
      setBusy(false);
      setProgress('');
      setError(e.message || 'Der Video-Download konnte nicht gestartet werden.');
    }
  };

  const cancelAnalysis = async () => {
    if (!jobId) return;
    try { await window.tasse.cancelClipAnalysis(jobId); }
    catch (e) { setError(e.message || 'Analyse konnte nicht abgebrochen werden.'); }
  };

  useEffect(() => window.tasse.onClipDownloadEvent(event => {
    const type = String(event.type || '');
    if (type === 'download-progress') {
      setProgress(event.message || 'MP4 wird im Hintergrund geladen …');
      return;
    }
    if (type === 'cancelled') {
      if (event.downloadId) completedYoutDownloadsRef.current.add(event.downloadId);
      setYoutDownloadId('');
      autoLinkPipelineRef.current = false;
      autoExportRef.current = false;
      setLinkPrepared(false);
      setBusy(false);
      setProgress('Download abgebrochen.');
      return;
    }
    if (type === 'waiting') {
      setProgress(event.message || 'Warte auf den Video-Download im Windows-Downloads-Ordner …');
    }
    if (type === 'candidate-rejected') {
      setWarning('Eine neue Datei wurde nicht als lesbares Video erkannt. Tasse AI wartet weiter auf die richtige Datei.');
    }
    if (type === 'timeout') {
      setBusy(false);
      setProgress('Kein fertiger Download erkannt. Du kannst die Datei über „Falls nicht erkannt“ manuell auswählen.');
    }
    if (type === 'error') {
      if (event.downloadId) completedYoutDownloadsRef.current.add(event.downloadId);
      setYoutDownloadId('');
      setBusy(false);
      setWarning(event.message || 'Der Download ist fehlgeschlagen. Du kannst die Datei auch manuell auswählen.');
    }
    if (type === 'complete' && autoLinkPipelineRef.current && event.video?.path) {
      if (event.downloadId) completedYoutDownloadsRef.current.add(event.downloadId);
      setYoutDownloadId('');
      setBusy(true);
      setLinkPrepared(false);
      setProgress('Download abgeschlossen und geprüft. Die lokale Highlight-Analyse startet …');
      void startAnalysisForVideo(event.video, true, event.source?.url || sourceUrl.trim()).catch(error => {
        autoLinkPipelineRef.current = false;
        autoExportRef.current = false;
        setBusy(false);
        setAnalysisRunning(false);
        setProgress('');
        setError(error.message || 'Das heruntergeladene Video konnte nicht analysiert werden.');
      });
    }
  }), [startAnalysisForVideo, sourceUrl]);

  useEffect(() => window.tasse.onClipEvent(event => {
    const type = String(event.type || '');
    if (jobId && event.jobId && event.jobId !== jobId) return;
    if (type === 'transcription-progress') {
      setTranscriptionProgress({ percent: event.percent, currentSeconds: event.currentSeconds, duration: event.duration });
      setProgress(event.message || 'Whisper transkribiert das Video lokal …');
      return;
    }
    if (type === 'progress' || type === 'export-progress') {
      if (type === 'progress' && event.stage === 'transcription') setTranscriptionProgress({ percent: 0, currentSeconds: 0, duration: event.duration || 0 });
      else if (type === 'progress') setTranscriptionProgress(null);
      setProgress(event.message || 'Verarbeitung läuft …');
    }
    if (type === 'warning') setWarning(event.message || 'Ein Teil der Analyse war nicht verfügbar.');
    if (type === 'complete') {
      setTranscriptionProgress(null);
      const nextCandidates = Array.isArray(event.candidates) ? event.candidates : [];
      setVideoAnalysis({ ...(event.videoAnalysis || {}), cameraInset: event.cameraInset || null, subtitleSource: event.subtitleSource || event.videoAnalysis?.subtitleSource || null });
      setCandidates(nextCandidates);
      setCandidateStats(event.candidateStats || null);
      setSelected(nextCandidates.map(item => item.id));
      setEditorClipId(nextCandidates[0]?.id || '');
      setPreviewPosition(Number(nextCandidates[0]?.start) || 0);
      setAnalysisRunning(false);
      if (event.warning) setWarning(event.warning);
      if (autoLinkPipelineRef.current && autoExportRef.current) {
        if (!nextCandidates.length) {
          autoLinkPipelineRef.current = false; autoExportRef.current = false;
          setBusy(false); setError('Es wurden keine passenden Highlights gefunden. Die ausgewählte Datei ist bereit, aber es konnten keine Clips erstellt werden.');
          setProgress('');
          return;
        }
        const autoCandidates = nextCandidates.slice(0, AUTO_TIKTOK_CLIP_COUNT);
        setProgress(autoCandidates.length + ' Highlights gefunden. Die drei besten TikTok-Clips werden jetzt exportiert …');
        void (async () => {
          const nextBrollByClip = { ...brollByClip };
          const searchedBroll = [];
          const mediaSearchWarnings = [];
          if (autoBroll) {
            for (const item of autoCandidates) {
              if (nextBrollByClip[item.id]) continue;
              const searchKey = event.jobId + ':' + item.id;
              autoBrollSearchRef.current.add(searchKey);
              const query = [item.title, item.caption, item.reason].filter(Boolean).join(' ').slice(0, 100);
              try {
                const suggestions = await window.tasse.searchClipBroll(query);
                if (Array.isArray(suggestions) && suggestions.length) {
                  nextBrollByClip[item.id] = suggestions[0].id;
                  searchedBroll.push(...suggestions);
                }
              } catch (searchError) {
                mediaSearchWarnings.push(searchError.message || 'Die automatische B-Roll-Suche war nicht verfügbar.');
              }
            }
            if (searchedBroll.length) {
              setBrollResults(current => {
                const unique = new Map(current.map(item => [item.id, item]));
                for (const item of searchedBroll) unique.set(item.id, item);
                return [...unique.values()].slice(0, 80);
              });
              setBrollByClip(nextBrollByClip);
            }
          }
          setProgress(nextCandidates.length + ' Highlights gefunden. Lizenz-Medien und TikTok-Export werden vorbereitet …');
          const result = await window.tasse.autoExportClips({
            jobId: event.jobId,
            clipIds: autoCandidates.map(item => item.id),
            format: 'vertical',
            framing,
            subtitleStyle,
            renderQuality,
            frameRate: exportFps,
            normalizeAudio,
            burnSubtitles,
            edits: {},
            includeStreamerCam,
            effectPreset,
            zoomPreset,
            jumpCuts,
            musicId,
            musicVolume: Number(musicVolume),
            beatSync,
            brollByClip: nextBrollByClip,
          });
          setExports(result?.clips || []);
          setOutputDirectory(result?.outputDirectory || '');
          const exportWarnings = [...new Set([...(result?.clips || []).flatMap(item =>
            [item.subtitleWarning, item.cameraOverlayWarning, item.musicWarning, item.brollWarning]
          ), ...mediaSearchWarnings].filter(Boolean))];
          if (exportWarnings.length) setWarning(exportWarnings.join(' '));
          setProgress((result?.clips || []).length + ' TikTok-Clips wurden erstellt. Du findest sie im Ausgabeordner.');
          autoLinkPipelineRef.current = false; autoExportRef.current = false;
          setBusy(false); setAnalysisRunning(false);
        })().catch(error => {
          autoLinkPipelineRef.current = false; autoExportRef.current = false;
          setBusy(false); setAnalysisRunning(false);
          setError(error.message || 'Der automatische Clip-Export ist fehlgeschlagen.');
        });
      } else {
        autoLinkPipelineRef.current = false;
        autoExportRef.current = false;
        setProgress('Analyse abgeschlossen.');
        setBusy(false);
      }
    }
    if (type === 'error') {
      setTranscriptionProgress(null);
      autoLinkPipelineRef.current = false; autoExportRef.current = false;
      setError(event.message || 'Clip-Analyse fehlgeschlagen.');
      setBusy(false); setAnalysisRunning(false); setProgress('');
    }
    if (type === 'cancelled') {
      setTranscriptionProgress(null);
      autoLinkPipelineRef.current = false; autoExportRef.current = false;
      setBusy(false); setAnalysisRunning(false); setProgress('Analyse abgebrochen.');
    }
    if (type === 'export-complete') setOutputDirectory(event.outputDirectory || '');
  }), [jobId, startAnalysisForVideo, framing, subtitleStyle, renderQuality, exportFps, normalizeAudio, burnSubtitles, includeStreamerCam, effectPreset, zoomPreset, jumpCuts, musicId, musicVolume, beatSync, brollByClip, autoBroll]);

  const toggleSelected = id => setSelected(current => current.includes(id)
    ? current.filter(value => value !== id) : [...current, id]);
  const rateCandidate = async (item, accepted) => {
    if (feedbackVotes[item.id]) return;
    try {
      await window.tasse.rateClipCandidate({
        profile,
        source: item.source === 'visual' ? 'visual' : 'transcript',
        eventType: item.eventType || 'other',
        accepted,
      });
      setFeedbackVotes(current => ({ ...current, [item.id]: accepted ? 'kept' : 'rejected' }));
      setProgress(accepted ? 'Dein positives Clip-Feedback wurde lokal gespeichert.' : 'Dein Clip-Feedback wurde lokal gespeichert.');
    } catch (e) { setError(e.message || 'Clip-Feedback konnte nicht gespeichert werden.'); }
  };
  const updateCandidate = (id, field, value) => setCandidateEdits(current => ({
    ...current,
    [id]: { ...(current[id] || {}), [field]: value },
  }));
  const candidateValue = (item, field) => {
    if (candidateEdits[item.id]?.[field] !== undefined) return candidateEdits[item.id][field];
    return field === 'hashtags' ? (item.hashtags || []).join(' ') : item[field];
  };
  const editorCandidate = candidates.find(item => item.id === editorClipId) || candidates[0] || null;
  const selectedBroll = brollResults.find(item => item.id === brollByClip[editorCandidate?.id]) || null;
  const searchBrollForClip = useCallback(async item => {
    if (!item?.id || !jobId || brollBusy) return;
    const query = [candidateValue(item, 'title'), candidateValue(item, 'caption'), candidateValue(item, 'reason')]
      .filter(Boolean).join(' ').slice(0, 100);
    setBrollBusy(true);
    try {
      const results = await window.tasse.searchClipBroll(query);
      setBrollResults(Array.isArray(results) ? results : []);
      setBrollByClip(current => {
        if (!autoBroll || current[item.id]) return current;
        return results?.length ? { ...current, [item.id]: results[0].id } : current;
      });
    } catch (e) {
      setWarning(e.message || 'Die offene B-Roll-Suche war nicht verfügbar.');
    } finally { setBrollBusy(false); }
  }, [jobId, brollBusy, autoBroll, candidateEdits]);
  const searchMusicLibrary = useCallback(async (query = musicQuery) => {
    setMusicBusy(true);
    try {
      const results = await window.tasse.searchClipMusic(query || 'instrumental background music');
      setMusicTracks(Array.isArray(results) ? results : []);
    } catch (e) {
      setWarning(e.message || 'Die lizenzierte Musikbibliothek war nicht verfügbar.');
    } finally { setMusicBusy(false); }
  }, [musicQuery]);
  const editorStart = editorCandidate ? Number(candidateValue(editorCandidate, 'start')) : 0;
  const editorEnd = editorCandidate ? Number(candidateValue(editorCandidate, 'end')) : 0;
  const editorCoverTime = editorCandidate
    ? Number(candidateValue(editorCandidate, 'coverTime') ?? (editorStart + editorEnd) / 2)
    : 0;
  const previewSubtitleCue = editorCandidate?.subtitleCues?.find(cue =>
    previewPosition >= cue.start && previewPosition < cue.end
  );
  const editorClipLength = Math.max(0.1, editorEnd - editorStart);
  const editorProgress = Math.max(0, Math.min(1, (previewPosition - editorStart) / editorClipLength));
  const previewZoom = zoomPreset === 'slow-in' ? 1 + 0.10 * editorProgress
    : zoomPreset === 'slow-out' ? 1.10 - 0.10 * editorProgress
      : zoomPreset === 'punch-in' ? (editorProgress < 0.22 ? 1 + 0.12 * editorProgress / 0.22 : 1.12) : 1;

  useEffect(() => {
    if (!jobId || !editorCandidate || !autoBroll) return;
    const key = jobId + ':' + editorCandidate.id;
    if (autoBrollSearchRef.current.has(key)) return;
    autoBrollSearchRef.current.add(key);
    void searchBrollForClip(editorCandidate);
  }, [jobId, editorCandidate?.id, autoBroll, searchBrollForClip]);

  useEffect(() => {
    if (!jobId || !videoAnalysis?.category || autoMusicSearchRef.current.has(jobId)) return;
    autoMusicSearchRef.current.add(jobId);
    const query = 'instrumental background music ' + videoAnalysis.category;
    setMusicQuery(query);
    void searchMusicLibrary(query);
  }, [jobId, videoAnalysis?.category, searchMusicLibrary]);

  useEffect(() => {
    const element = previewRef.current;
    if (!element || !video?.previewUrl || !editorCandidate) return;
    const seek = () => {
      const safeTime = Math.max(0, Math.min(Math.max(0, element.duration - 0.05), editorStart));
      element.currentTime = safeTime;
      setPreviewPosition(safeTime);
    };
    if (element.readyState >= 1) seek();
  }, [video?.previewUrl, editorClipId]);

  const seekPreview = value => {
    const duration = Number(video?.duration) || 0;
    const safeTime = Math.max(0, Math.min(Math.max(0, duration - 0.05), Number(value) || 0));
    const element = previewRef.current;
    if (element) {
      try { element.currentTime = safeTime; } catch {}
    }
    setPreviewPosition(safeTime);
  };

  const updateEditorTrim = (field, rawValue) => {
    if (!editorCandidate || !video) return;
    const value = Number(rawValue);
    if (!Number.isFinite(value)) return;
    const duration = Number(video.duration) || 0;
    let start = editorStart;
    let end = editorEnd;
    if (field === 'start') {
      start = Math.max(0, Math.min(Math.max(0, duration - 3), value));
      if (end - start < 3) end = Math.min(duration, start + 3);
      updateCandidate(editorCandidate.id, 'start', String(Number(start.toFixed(3))));
      if (end !== editorEnd) updateCandidate(editorCandidate.id, 'end', String(Number(end.toFixed(3))));
      seekPreview(start);
    } else {
      end = Math.max(Math.min(duration, start + 3), Math.min(duration, value));
      updateCandidate(editorCandidate.id, 'end', String(Number(end.toFixed(3))));
      seekPreview(end);
    }
  };

  const openInEditor = item => {
    setEditorClipId(item.id);
    setSelected(current => current.includes(item.id) ? current : [...current, item.id]);
    seekPreview(Number(candidateValue(item, 'start')) || item.start || 0);
  };

  const capturePreviewMark = field => {
    if (!editorCandidate) return;
    updateEditorTrim(field, previewPosition);
  };

  const handlePreviewTime = event => {
    const element = event.currentTarget;
    const current = Number(element.currentTime) || 0;
    if (editorCandidate && !element.paused && current >= editorEnd) {
      element.pause();
      element.currentTime = Math.max(editorStart, editorEnd);
      setPreviewPosition(Math.max(editorStart, editorEnd));
      return;
    }
    setPreviewPosition(current);
  };

  const exportSelected = async () => {
    if (!jobId || !selected.length || busy) return;
    setBusy(true); setError(''); setProgress('Export wird vorbereitet …'); setOutputDirectory('');
    try {
      const result = await window.tasse.exportClips({ jobId, clipIds: selected, format, framing, subtitleStyle, renderQuality, frameRate: exportFps, normalizeAudio, burnSubtitles, edits: candidateEdits, includeStreamerCam, effectPreset, zoomPreset, jumpCuts, musicId, musicVolume: Number(musicVolume), beatSync, brollByClip });
      if (result) {
        setExports(result.clips || []);
        setOutputDirectory(result.outputDirectory || '');
        const exportWarnings = [...new Set((result.clips || []).flatMap(item => [item.subtitleWarning, item.cameraOverlayWarning, item.musicWarning, item.brollWarning]).filter(Boolean))];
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

  const copyPostDetails = async item => {
    const tags = Array.isArray(item.hashtags) ? item.hashtags.map(tag => '#' + String(tag).replace(/^#+/, '')).join(' ') : '';
    const postText = [item.caption || item.title, tags].filter(Boolean).join('\n\n');
    try {
      await navigator.clipboard.writeText(postText);
      setProgress('Caption und Hashtags für „' + item.title + '“ wurden kopiert.');
    } catch (e) {
      setError(e.message || 'Caption und Hashtags konnten nicht kopiert werden.');
    }
  };

  const prepareTikTokUpload = async item => {
    await copyPostDetails(item);
    await openOutput();
    await openTikTok();
    setProgress('TikTok ist geöffnet. Wähle die MP4 aus dem Ausgabeordner, stelle die Sichtbarkeit auf „Nur du“ und bestätige den Upload selbst.');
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
          <button className="primary-button" onClick={chooseVideo} disabled={busy}><FolderOpen size={14}/> {linkPrepared ? 'Heruntergeladenes Video auswählen' : video ? 'Anderes Video wählen' : 'Video auswählen'}</button>
        </div>
        <div className="clip-url-import">
          <div className="clip-card-heading"><div className="clip-heading-icon"><Upload size={17}/></div><div><h3>YouTube-, Twitch- oder Vimeo-Link verwenden</h3><p>YouTube öffnet Yout.com mit deinem Link. Twitch öffnet Clipsey passend für VODs oder Clips. Sobald die MP4 im Downloads-Ordner liegt, analysiert und schneidet Tasse AI sie automatisch.</p></div></div>
          <label className="clip-url-label" htmlFor="clip-source-url">Videolink</label>
          <input
            id="clip-source-url"
            className="clip-url-input"
            type="url"
            inputMode="url"
            autoComplete="url"
            maxLength={2048}
            placeholder="YouTube-, Twitch- oder Vimeo-Videolink einfügen"
            value={sourceUrl}
            onChange={event => { setSourceUrl(event.target.value); setRightsConfirmed(false); setLinkPrepared(false); autoLinkPipelineRef.current = false; autoExportRef.current = false; void window.tasse.stopClipDownloadWatch().catch(() => undefined); }}
            disabled={busy}
          />
          <label className="clip-rights-confirm">
            <input type="checkbox" checked={rightsConfirmed} onChange={event => {
              const checked = event.target.checked;
              setRightsConfirmed(checked);
              if (!checked) {
                setLinkPrepared(false);
                autoLinkPipelineRef.current = false;
                autoExportRef.current = false;
                void window.tasse.stopClipDownloadWatch().catch(() => undefined);
              }
            }} disabled={busy}/>
            <span>Ich habe die schriftliche Erlaubnis des Creators und nutze nur einen für dieses Video und meinen Account erlaubten Downloadweg.</span>
          </label>
          <div className="clip-url-actions">
            <button className="primary-button" onClick={startLinkPipeline} disabled={busy || !sourceUrl.trim() || !rightsConfirmed || !tools?.ready || !modelReady}>
              <ExternalLink size={14}/> Link prüfen & Download starten
            </button>
          </div>
          <div className="clip-yout-api">
            <div className="clip-yout-api-heading">
              <strong>Hintergrund-Download ohne Browser</strong>
              <span className={tools?.youtApi?.enabled ? 'enabled' : ''}>{tools?.youtApi?.enabled ? 'Aktiviert' : 'Optional'}</span>
            </div>
            <div className="clip-yout-api-key-row">
              <input
                type="password"
                autoComplete="new-password"
                maxLength={1024}
                placeholder={tools?.youtApi?.configured ? 'API-Schlüssel ist verschlüsselt gespeichert' : 'Yout-API-Schlüssel (optional)'}
                value={youtApiKeyDraft}
                onChange={event => setYoutApiKeyDraft(event.target.value)}
                disabled={youtApiBusy || busy}
              />
              <button className="secondary-button" onClick={saveYoutApiKey} disabled={youtApiBusy || busy || !youtApiKeyDraft.trim()}>
                {youtApiBusy ? 'Speichert …' : 'Schlüssel sicher speichern'}
              </button>
              {tools?.youtApi?.configured && <button className="quiet-button" onClick={removeYoutApiKey} disabled={youtApiBusy || busy}>Entfernen</button>}
            </div>
            <label className="clip-yout-api-consent">
              <input
                type="checkbox"
                checked={youtUsageConfirmed}
                onChange={event => { void setYoutUsageConsent(event.target.checked); }}
                disabled={!tools?.youtApi?.configured || youtApiBusy || busy}
              />
              <span>Der Yout-Kontoinhaber hat Yout die konkrete Nutzung (Streamer-Clips, Ingame-Belohnung und Veröffentlichung mit Creator-Erlaubnis) geschildert und die Nutzung als nicht-kommerziell bestätigen lassen. Der Kontoinhaber stimmt außerdem möglichen API-Credits zu.</span>
            </label>
            <small>Yout beschränkt die Nutzung auf private, nicht-kommerzielle Zwecke; die API verbraucht Credits. Nur der Kontoinhaber bzw. ein Erziehungsberechtigter sollte den Schlüssel und mögliche Kosten einrichten. Ohne bestätigte Freigabe bleibt der normale Browser-Download aktiv. <a href="https://yout.com/terms/" target="_blank" rel="noreferrer">Yout-Bedingungen</a> · <a href="https://yout.com/api/" target="_blank" rel="noreferrer">API-Doku</a> · <a href="https://yout.com/pricing/api/" target="_blank" rel="noreferrer">API-Preise</a></small>
          </div>
          <small className="clip-footnote">{tools?.youtApi?.enabled ? 'Der freigegebene Yout-API-Modus lädt YouTube- und Twitch-Videos im Hintergrund als MP4. Nach erfolgreicher Prüfung startet Tasse AI die lokale Analyse, den Schnitt und den Export automatisch.' : 'Ohne Yout-API-Freigabe öffnet Tasse AI Yout.com für YouTube oder Clipsey für Twitch. Starte dort den Download und speichere die Datei in Windows-Downloads; Tasse AI erkennt sie und beginnt danach automatisch mit Analyse, Schnitt und Export.'} Keine Login-, DRM- oder Bezahlschranken-Umgehung. Die Veröffentlichung auf TikTok bleibt manuell.</small>
          {(linkPrepared || busy) && <div className="clip-pipeline-progress" role="status" aria-live="polite">
            <div className="clip-pipeline-current">
              <strong><Clapperboard size={14}/> Was Tasse AI gerade macht</strong>
              <Generating label={progress || 'Workflow wird vorbereitet …'}/>
            </div>
            <div className="clip-pipeline-steps">
              {PIPELINE_STEPS.map((step, index) => {
                const activeStep = getPipelineStep(progress);
                const complete = index < activeStep;
                const active = index === activeStep;
                return <div className={'clip-pipeline-step' + (complete ? ' done' : '') + (active ? ' active' : '')} key={step}>
                  <span>{complete ? <CheckCircle2 size={12}/> : index + 1}</span><small>{step}</small>
                </div>;
              })}
            </div>
            {youtDownloadId && <button className="secondary-button" onClick={cancelSourceDownload} disabled={busy}>Hintergrunddownload abbrechen</button>}
            {linkPrepared && !busy && <button className="secondary-button" onClick={chooseVideo} disabled={busy}><FolderOpen size={14}/> Falls nicht erkannt: Datei manuell auswählen</button>}
          </div>}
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
        <div className="clip-card-heading"><div className="clip-heading-icon"><Scissors size={18}/></div><div><h2>Schritt 2 · Highlights finden</h2><p>Die KI sucht spannende Momente. Auf Wunsch schneidet TasseAI danach direkt mehrere fertige TikTok-Clips.</p></div></div>
        {simpleMode && <div className="clip-simple-explainer"><strong>Empfohlene Einstellungen sind schon gewählt.</strong><span>{clipCount} Clips · Hochformat 9:16 · Untertitel mit Wort-Hervorhebung · Szenen- und Pausenerkennung</span>
          <span>Bei Link-Downloads erstellt Tasse AI automatisch die drei bestbewerteten Clips. Weniger als drei gibt es nur, wenn nicht genug starke Momente gefunden werden.</span><span>Streamer-Kamera wird erkannt und bei sicherer Erkennung extra im Hochformat platziert.</span></div>}
        <div className="clip-count-control">
          <label htmlFor="clip-count"><strong>Wie viele TikTok-Clips möchtest du?</strong><small>Tasse AI bewertet alle erkannten Kandidaten und wählt die besten mit mindestens 60/100 aus. Wenn es weniger gute Momente gibt, werden entsprechend weniger Clips erstellt.</small></label>
          <select id="clip-count" value={clipCount} onChange={event => setClipCount(event.target.value)} disabled={busy}>
            {[1, 3, 5, 8, 12, 20].map(value => <option key={value} value={String(value)}>{value} {value === 1 ? 'Clip' : 'Clips'}</option>)}
          </select>
        </div>
        {!simpleMode && <div className="clip-options">
          <label><span>Profil</span><select value={profile} onChange={e => setProfile(e.target.value)}>{PROFILE_OPTIONS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
          <label><span>Minimale Länge</span><select value={minDuration} onChange={e => setMinDuration(e.target.value)}>{['15', '20', '30'].map(x => <option key={x} value={x}>{x} Sekunden</option>)}</select></label>
          <label><span>Maximale Länge</span><select value={maxDuration} onChange={e => setMaxDuration(e.target.value)}>{['45', '60', '75', '90'].map(x => <option key={x} value={x}>{x} Sekunden</option>)}</select></label>
          <label><span>Exportformat</span><select value={format} onChange={e => setFormat(e.target.value)}><option value="vertical">9:16 · TikTok / Reels / Shorts</option><option value="square">1:1 · Instagram</option><option value="landscape">16:9 · YouTube</option><option value="original">Originalformat</option></select></label>
        </div>}
        {!simpleMode && <div className="clip-enhanced-options">
          <label className="clip-check-option">
            <input type="checkbox" checked={visualEnabled} onChange={e => { setVisualPreferenceTouched(true); setVisualEnabled(e.target.checked); }}/>
            <span><Eye size={14}/><strong>Visuelle Highlights erkennen</strong><small>Bildinhalte, Spielereignisse und sichtbare Wendungen lokal analysieren</small></span>
          </label>
          <label className="clip-check-option">
            <input type="checkbox" checked={burnSubtitles} onChange={e => setBurnSubtitles(e.target.checked)}/>
            <span><Captions size={14}/><strong>Untertitel ins Video einbrennen</strong><small>Vorhandene YouTube-Untertitel werden übernommen; sonst transkribiert Whisper. Wenn Whisper einzelne Wort-Zeitstempel liefert, werden sie verwendet; sonst schätzt Tasse AI die Wortzeiten aus den Sprachsegmenten. SRT wird zusätzlich gespeichert.</small></span>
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
              <option value="cinematic">Cinematic</option><option value="warm">Warm</option>
              <option value="mono">Schwarz-Weiß</option><option value="vintage">Vintage</option>
              <option value="none">Ohne Farb-Effekte</option>
            </select>
          </label>
          {visualEnabled && <div className="clip-vision-settings">
            <label><span>Lokales Vision-Modell</span><select value={visionModel} onChange={e => setVisionModel(e.target.value)}>
              {[...new Set([visionModel, ...visionModels, 'qwen2.5vl:3b'])].map(name => <option key={name} value={name}>{name}{knownModels.includes(name) ? ' · installiert' : ' · nicht installiert'}</option>)}
            </select></label>
            <label><span>Bildabstand</span><select value={frameInterval} onChange={e => setFrameInterval(e.target.value)}>
              <option value="1">1 Sekunde · sehr genau, rechenintensiv</option>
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
        <div className="clip-model-control">
          <label htmlFor="clip-text-model"><span>Lokales Textmodell für die Videoanalyse</span>
            <select id="clip-text-model" value={model} onChange={event => {
              setClipTextModelChoice(event.target.value);
              try { localStorage.setItem('tasse.clipTextModel', event.target.value); } catch {}
              setOllamaCheckStatus('');
            }} disabled={busy || !textModels.length}>
              {textModels.map(item => <option key={item.name} value={item.name}>{item.name}</option>)}
              {!textModels.length && <option value={model}>{model} · Verbindung nicht verfügbar</option>}
            </select>
          </label>
          <button type="button" className="secondary-button" onClick={checkOllamaConnection} disabled={ollamaChecking || busy}>
            <RefreshCw size={13}/> {ollamaChecking ? 'Prüfe …' : 'Ollama prüfen'}
          </button>
          <small className={modelReady ? 'is-ready' : 'is-offline'}>{modelReady ? 'Ollama verbunden · Textmodell installiert' : 'Ollama oder Textmodell noch nicht bereit'}</small>
          {ollamaCheckStatus && <small role="status" aria-live="polite">{ollamaCheckStatus}</small>}
        </div>
        <div className="clip-action-row">
          <label className="clip-export-toggle"><input type="checkbox" checked={autoTikTok} onChange={event => setAutoTikTok(event.target.checked)} disabled={busy || analysisRunning}/><span><strong>Nach der Analyse automatisch TikToks schneiden</strong><small>Alle guten Treffer als 9:16-Clips exportieren. Du prüfst die Clips vor dem Posten selbst.</small></span></label>
          <span className="clip-model-note">{modelReady ? 'KI bereit' : 'Die lokale KI ist gerade nicht verbunden.'}{visualEnabled ? ' · Bildanalyse aktiv' : ' · Sprach- und Untertitelanalyse'}</span>{!modelReady && <span className="clip-model-note">Starte Ollama oder prüfe die Einstellungen.</span>}
          {analysisRunning && jobId
            ? <button className="stop-agent" onClick={cancelAnalysis}><Square size={12}/> Analyse stoppen</button>
            : <button className="primary-button clip-main-action" disabled={!video || !tools?.ready || !modelReady || (visualEnabled && !visionModelReady) || busy} onClick={startAnalysis}><Play size={14}/> {busy ? 'Bitte kurz warten …' : autoTikTok ? 'Video analysieren & TikToks schneiden' : 'Highlights für mich finden'}</button>}
        </div>
        {progress && <div className="clip-progress clip-generating"><Generating label={progress} /></div>}
        {transcriptionProgress && analysisRunning && <div className="clip-transcription-progress" role="status" aria-live="polite">
          <div className="clip-transcription-heading"><strong>Whisper-Transkription</strong><span>{Math.round(Number(transcriptionProgress.percent) || 0)}%</span></div>
          <div className="clip-transcription-track" role="progressbar" aria-label="Transkriptionsfortschritt" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(Number(transcriptionProgress.percent) || 0)}><i style={{ width: Math.max(0, Math.min(100, Number(transcriptionProgress.percent) || 0)) + '%' }}/></div>
          <p>Aktuelle Stelle: <strong>{formatDuration(transcriptionProgress.currentSeconds)} / {formatDuration(transcriptionProgress.duration)}</strong>. Die Zeitposition wird aus dem echten Whisper-Fortschritt abgeleitet.</p>
        </div>}
        {videoAnalysis && <div className="clip-context-card">
          <div><strong>Worum geht es in deinem Video?</strong><p>{videoAnalysis.summary || 'Der Inhalt wurde grob analysiert.'}</p>
          {videoAnalysis.category && <small>Erkanntes Thema: {videoAnalysis.category === 'gaming' ? 'Gaming' : videoAnalysis.category === 'podcast' ? 'Podcast / Stream' : videoAnalysis.category === 'reaction' ? 'Reaction' : videoAnalysis.category === 'tutorial' ? 'Tutorial' : videoAnalysis.category === 'vlog' ? 'Vlog' : 'Allgemein'}</small>}
          {videoAnalysis.topics?.length > 0 && <small>Themen: {videoAnalysis.topics.join(' · ')}</small>}
          {videoAnalysis.subtitleSource && <small>Untertitelquelle: {videoAnalysis.subtitleSource.type === 'youtube' ? 'Vorhandene YouTube-Untertitel (' + videoAnalysis.subtitleSource.language + ') übernommen' : 'Lokal mit Whisper transkribiert'}{videoAnalysis.subtitleSource.isAutoGenerated && videoAnalysis.subtitleSource.type === 'youtube' ? ' · automatisch erzeugt' : ''}</small>}
          {videoAnalysis.wordAlignmentSource && <small>{videoAnalysis.wordAlignmentExact ? 'Wort-Zeitstempel: einzelne Whisper-Wortzeiten (modellbasiert)' : 'Wort-Zeitstempel: aus Satzzeiten angenähert'}</small>}
          {videoAnalysis.beatGrid?.bpm && <small>Beat-Analyse: ca. {videoAnalysis.beatGrid.bpm} BPM · {Math.round((videoAnalysis.beatGrid.confidence || 0) * 100)} % Zuverlässigkeit</small>}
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
          <div className="clip-results-heading"><strong>{candidates.length} beste Highlights</strong><span>Nach Eignung sortiert · beste zuerst</span></div>
          {candidateStats && <p className="clip-candidate-summary">{candidateStats.scored} Kandidaten bewertet · {candidateStats.reranked || 0} davon im Gesamtvergleich nachbewertet · {candidateStats.qualified} erreichten mindestens 60/100 · {candidateStats.selected} beste Clips ausgewählt.{candidateStats.audioSecondsAnalysed ? ` · Audio-Dynamik lokal für ${candidateStats.audioSecondsAnalysed} Sekunden ausgewertet.` : ''}{candidateStats.selected < candidateStats.requested ? ' Es gab nicht genug ausreichend starke Momente für die gewünschte Anzahl.' : ''}</p>}
          {editorCandidate && video?.previewUrl && <section className="clip-edit-workspace">
            <div className="clip-edit-workspace-heading">
              <div><strong><Scissors size={15}/> Schnittplatz</strong><small>Spiele das Original ab, setze In-/Out-Punkte und kontrolliere das Coverbild. Deine Änderungen werden erst beim Export gerendert.</small></div>
              <select aria-label="Clip im Schnittplatz wählen" value={editorCandidate.id} onChange={event => {
                const item = candidates.find(candidate => candidate.id === event.target.value);
                if (item) openInEditor(item);
              }}>
                {candidates.map((item, index) => <option key={item.id} value={item.id}>{index + 1}. {candidateValue(item, 'title')}</option>)}
              </select>
            </div>
            <div className="clip-edit-workspace-grid">
              <div className="clip-edit-preview-column">
                <div className="clip-video-preview">
                  <video ref={previewRef} src={video.previewUrl} controls preload="metadata"
                    onLoadedMetadata={() => seekPreview(editorStart)}
                    onTimeUpdate={handlePreviewTime}
                    style={{ transform: `scale(${previewZoom.toFixed(3)})`, transformOrigin: 'center center' }}
                    aria-label="Lokale Videovorschau"/>
                  {burnSubtitles && previewSubtitleCue && <div className={'clip-preview-caption-overlay clip-caption-' + subtitleStyle} aria-live="off">{previewSubtitleCue.text}</div>}
                </div>
                <div className="clip-preview-meta"><span>Originalvorschau</span><strong>{formatDuration(previewPosition)} / {formatDuration(video.duration)}</strong></div>
                <small className="clip-preview-note">Die Vorschau zeigt den gewählten Zoom-Verlauf live. Farblook, Zielformat und eingebrannte Untertitel werden beim Export gerendert.</small>
              </div>
              <div className="clip-trim-panel">
                <div className="clip-trim-title"><strong>{candidateValue(editorCandidate, 'title')}</strong><span>{formatDuration(Math.max(0, editorEnd - editorStart))} Schnittlänge</span></div>
                <div className="clip-trim-ruler"><span>00:00</span><span>{formatDuration(video.duration / 2)}</span><span>{formatDuration(video.duration)}</span></div>
                <div className="clip-caption-timeline" aria-label="Untertitel-Timeline">
                  {(editorCandidate.subtitleCues || []).map((cue, index) => <i key={index} style={{
                    left: (Math.max(0, cue.start - editorStart) / editorClipLength * 100) + '%',
                    width: (Math.max(0.3, cue.end - cue.start) / editorClipLength * 100) + '%',
                  }}/>)}
                  <b style={{ left: (Math.max(0, Math.min(1, (previewPosition - editorStart) / editorClipLength)) * 100) + '%' }}/>
                </div>
                <small className="clip-caption-timeline-note">{(editorCandidate.subtitleCues || []).length} zeitlich passende Untertitel im Schnittbereich</small>
                <div className="clip-trim-controls">
                  <label><span>IN · Start</span><input type="number" min="0" max={Math.max(0, editorEnd - 3)} step="0.1" value={Number(editorStart.toFixed(1))} onChange={event => updateEditorTrim('start', event.target.value)}/></label>
                  <label><span>OUT · Ende</span><input type="number" min={Math.min(video.duration, editorStart + 3)} max={video.duration} step="0.1" value={Number(editorEnd.toFixed(1))} onChange={event => updateEditorTrim('end', event.target.value)}/></label>
                  <label><span>Coverbild</span><input type="number" min={editorStart} max={editorEnd} step="0.1" value={Number(editorCoverTime.toFixed(1))} onChange={event => updateCandidate(editorCandidate.id, 'coverTime', event.target.value)}/></label>
                </div>
                <div className="clip-trim-sliders">
                  <label><span>Schnittstart feinjustieren</span><input type="range" min="0" max={Math.max(0, editorEnd - 3)} step="0.1" value={Math.min(editorStart, Math.max(0, editorEnd - 3))} onChange={event => updateEditorTrim('start', event.target.value)}/></label>
                  <label><span>Schnittende feinjustieren</span><input type="range" min={Math.min(video.duration, editorStart + 3)} max={video.duration} step="0.1" value={Math.min(editorEnd, video.duration)} onChange={event => updateEditorTrim('end', event.target.value)}/></label>
                </div>
                <div className="clip-trim-actions">
                  <button type="button" className="secondary-button" onClick={() => seekPreview(editorStart)}>Zum IN-Punkt</button>
                  <button type="button" className="secondary-button" onClick={() => seekPreview(editorEnd)}>Zum OUT-Punkt</button>
                </div>
                <div className="clip-trim-actions">
                  <button type="button" className="quiet-button" onClick={() => capturePreviewMark('start')}>Abspielkopf als IN setzen</button>
                  <button type="button" className="quiet-button" onClick={() => capturePreviewMark('end')}>Abspielkopf als OUT setzen</button>
                </div>
              </div>
            </div>
            <div className="clip-export-settings">
              <div className="clip-export-settings-heading"><strong>Export & Look</strong><small>Plattformformat, Bildausschnitt, Untertitel und Renderqualität</small></div>
              <label><span>Zielformat</span><select value={format} onChange={event => setFormat(event.target.value)}>
                <option value="vertical">9:16 · TikTok / Reels / Shorts</option>
                <option value="square">1:1 · Instagram Quadrat</option>
                <option value="landscape">16:9 · YouTube</option>
                <option value="original">Originalformat</option>
              </select></label>
              <label><span>Bildausschnitt</span><select value={framing} onChange={event => setFraming(event.target.value)} disabled={format === 'original'}>
                <option value="blur">Auto-Fit mit weichem Hintergrund</option>
                <option value="crop">Personenfokus / formatfüllend beschneiden</option>
                <option value="fit">Ganzes Bild mit Balken zeigen</option>
              </select></label>
              <label><span>Bewegung / Zoom</span><select value={zoomPreset} onChange={event => setZoomPreset(event.target.value)}>
                <option value="none">Kein Zoom</option>
                <option value="slow-in">Sanfter Zoom-in</option>
                <option value="slow-out">Sanfter Zoom-out</option>
                <option value="punch-in">Kurzer Punch-in</option>
              </select></label>
              <label><span>Untertitel-Design</span><select value={subtitleStyle} onChange={event => setSubtitleStyle(event.target.value)} disabled={!burnSubtitles}>
                <option value="tiktok">Creator Bold · groß & deutlich</option>
                <option value="clean">Clean · dezent und klar</option>
                <option value="boxed">Boxed · dunkler Textbalken</option>
              </select></label>
              <label><span>Renderqualität</span><select value={renderQuality} onChange={event => setRenderQuality(event.target.value)}>
                <option value="draft">Schnell · kleinere Datei</option>
                <option value="balanced">Ausgewogen · empfohlen</option>
                <option value="high">Maximal · langsam, beste Details</option>
              </select></label>
              <label><span>Bildrate</span><select value={exportFps} onChange={event => setExportFps(event.target.value)}>
                <option value="source">Quelle beibehalten</option>
                <option value="30">30 FPS</option>
                <option value="60">60 FPS</option>
              </select></label>
              <label><span>Farblook</span><select value={effectPreset} onChange={event => setEffectPreset(event.target.value)}>
                <option value="auto">Automatisch passend</option>
                <option value="gaming">Gaming</option><option value="podcast">Podcast / Stream</option>
                <option value="reaction">Reaction</option><option value="tutorial">Tutorial</option>
                <option value="vlog">Vlog</option><option value="cinematic">Cinematic</option>
                <option value="warm">Warm</option><option value="mono">Schwarz-Weiß</option><option value="vintage">Vintage</option>
                <option value="none">Ohne Farb-Effekte</option>
              </select></label>
              <label className="clip-export-toggle"><input type="checkbox" checked={burnSubtitles} onChange={event => setBurnSubtitles(event.target.checked)}/><span><strong>Untertitel einbrennen</strong><small>Immer sichtbar, zusätzlich als SRT exportiert</small></span></label>
              <label className="clip-export-toggle"><input type="checkbox" checked={normalizeAudio} onChange={event => setNormalizeAudio(event.target.checked)}/><span><strong>Sprachlautstärke angleichen</strong><small>Verhindert starke Lautstärkesprünge zwischen Clips</small></span></label>
              <label className="clip-export-toggle"><input type="checkbox" checked={jumpCuts} onChange={event => setJumpCuts(event.target.checked)}/><span><strong>Lange Pausen automatisch schneiden</strong><small>Erkennt längere Lücken zwischen Transkript-Passagen und hält Bild, Ton und Untertitel synchron.</small></span></label>
              <div className="clip-media-library">
                <div className="clip-media-library-heading"><strong>B-Roll automatisch suchen</strong><small>Zusätzliche Videos aus Wikimedia Commons, nur mit geprüften CC0-, Public-Domain- oder CC-BY-Lizenzen.</small><small>Für die Suche werden Titel und Suchbegriffe an Wikimedia Commons gesendet; dein Videoinhalt bleibt lokal.</small></div>
                <label className="clip-export-toggle"><input type="checkbox" checked={autoBroll} onChange={event => setAutoBroll(event.target.checked)}/><span><strong>B-Roll-Vorschläge automatisch finden</strong><small>Die Suche nutzt Titel und Beschreibung des aktuell geöffneten Clips. Du kannst den Vorschlag abwählen.</small></span></label>
                <div className="clip-media-row"><select value={brollByClip[editorCandidate?.id] || ''} onChange={event => editorCandidate && setBrollByClip(current => ({ ...current, [editorCandidate.id]: event.target.value }))} disabled={!editorCandidate || !brollResults.length}><option value="">Kein B-Roll für diesen Clip</option>{brollResults.map(item => <option value={item.id} key={item.id}>{item.title} · {item.license}</option>)}</select><button type="button" className="secondary-button" onClick={() => editorCandidate && searchBrollForClip(editorCandidate)} disabled={!editorCandidate || brollBusy}>{brollBusy ? 'Suche …' : 'Erneut suchen'}</button></div>
                {selectedBroll && <small className="clip-media-credit">Ausgewählt: {selectedBroll.title} · {selectedBroll.creator} · {selectedBroll.license}. Quelle und Lizenz werden im Export dokumentiert.</small>}
              </div>
              <div className="clip-media-library">
                <div className="clip-media-library-heading"><strong>Lizenzierte Musikbibliothek</strong><small>Openverse-Suche. TasseAI übernimmt nur CC0, Public Domain und CC BY; Namensnennung wird bei CC BY im Export gespeichert.</small><small>Suchbegriffe gehen an Openverse; dein Video wird dafür nicht hochgeladen.</small></div>
                <div className="clip-media-row"><input type="text" value={musicQuery} maxLength="120" onChange={event => setMusicQuery(event.target.value)} placeholder="z. B. instrumental upbeat"/><button type="button" className="secondary-button" onClick={() => searchMusicLibrary(musicQuery)} disabled={musicBusy}>{musicBusy ? 'Suche …' : 'Musik suchen'}</button></div>
                <label><span>Musiktitel</span><select value={musicId} onChange={event => setMusicId(event.target.value)}><option value="">Keine Hintergrundmusik</option>{musicTracks.map(item => <option value={item.id} key={item.id}>{item.title} — {item.creator} · {item.license}</option>)}</select></label>
                {musicId && <small className="clip-media-credit">{musicTracks.find(item => item.id === musicId)?.usage || 'Offene Lizenz'} · Lizenzdaten und Urheber werden im Exportpaket mitgespeichert.</small>}
                <label><span>Musik-Lautstärke · {musicVolume}%</span><input type="range" min="4" max="30" step="1" value={musicVolume} onChange={event => setMusicVolume(event.target.value)} disabled={!musicId}/></label>
                <label className="clip-export-toggle"><input type="checkbox" checked={beatSync} onChange={event => setBeatSync(event.target.checked)} disabled={!musicId && !videoAnalysis?.beatGrid?.bpm}/><span><strong>Übergänge am Beat ausrichten</strong><small>{musicId ? 'Das Tempo der ausgewählten Musik wird beim Export lokal erkannt; Cutaways rasten nur bei sicherem Beat-Raster ein.' : videoAnalysis?.beatGrid?.bpm ? 'Erkanntes Quelltempo: ca. ' + videoAnalysis.beatGrid.bpm + ' BPM · B-Roll-Cutaways rasten auf nahe Beats ein.' : 'Wähle Musik oder warte auf ein zuverlässiges Beat-Raster im Quellvideo.'}</small></span></label>
              </div>
              <label className="clip-export-toggle"><input type="checkbox" checked={includeStreamerCam} onChange={event => setIncludeStreamerCam(event.target.checked)} disabled={format !== 'vertical' || framing !== 'blur' || !videoAnalysis?.cameraDetected}/><span><strong>Facecam extra platzieren</strong><small>{videoAnalysis?.cameraDetected ? 'Erkannte Webcam wird als eigenes Feld im Hochformat platziert.' : 'Nur bei sicher erkannter Streamer-Kamera verfügbar.'}</small></span></label>
            </div>
          </section>}
          {candidates.map((item, index) => <article className="clip-candidate" key={item.id}>
            <input aria-label={`Clip ${index + 1} auswählen`} type="checkbox" checked={selected.includes(item.id)} onChange={() => toggleSelected(item.id)}/>
            <div className="clip-candidate-main">
              <div className="clip-candidate-title"><strong>{item.rank || index + 1}. {candidateValue(item, 'title')}</strong><span>{item.score}/100 · Eignung</span></div>
              <div className="clip-candidate-score" aria-label={`Eignung ${item.score} von 100`}>
                <div className="clip-candidate-score-head"><span>Highlight-Eignung</span><strong>{item.score >= 90 ? 'Top' : item.score >= 80 ? 'Sehr gut' : item.score >= 70 ? 'Gut' : 'Geeignet'} · {item.score}/100</strong></div>
                <div className="clip-candidate-score-track"><i style={{ width: `${Math.max(0, Math.min(100, Number(item.score) || 0))}%` }}/></div>
                <small>Bewertet: Hook · Kontext · Payoff · Tempo · Eigenständigkeit</small>
              </div>
              {item.scoreFactors && <details className="clip-score-breakdown">
                <summary>Bewertung im Detail</summary>
                <div>
                  {[
                    ['Hook', 'hook'],
                    ['Kontext', 'context'],
                    ['Pointe / Ergebnis', 'payoff'],
                    ['Tempo', 'pacing'],
                    ['Eigenständig', 'standalone'],
                  ].map(([label, key]) => <span key={key}><small>{label}</small><strong>{item.scoreFactors[key]}/100</strong></span>)}
                  {Number.isFinite(item.scoreSignals?.audio) && <span><small>Audio-Dynamik · 18 % Gewichtung</small><strong>{item.scoreSignals.audio}/100</strong></span>}
                </div>
                {item.scoreNote && <p>{item.scoreNote}</p>}
              </details>}
              {item.audioSignal && <details className="clip-audio-signal">
                <summary>Gemessene Audio-Dynamik · {item.audioSignal.score}/100</summary>
                <p>Lokale Lautstärkeanalyse: durchschnittlicher Pegelanstieg {item.audioSignal.energyRiseDb} dB, stärkster Ausschlag bei {formatDuration(item.audioSignal.strongestSecond)}.{item.audioSignal.silenceBefore ? ' Davor wurde eine kurze Ruhephase gemessen.' : ''}</p>
                <small>Das misst Pegelspitzen und Ruhe-zu-laut-Wechsel, erkennt aber nicht automatisch Schreien, Lachen oder Emotionen.</small>
              </details>}
              <small>{formatDuration(Number(candidateValue(item, 'start')))} – {formatDuration(Number(candidateValue(item, 'end')))} · {formatDuration(Number(candidateValue(item, 'end')) - Number(candidateValue(item, 'start')))}</small>
              <p>{item.reason}</p>{item.source === 'visual' && <small className="clip-visual-label">{simpleMode ? 'Auch anhand des Bildes erkannt' : 'Visuell erkannt' + (item.eventType ? ' · ' + item.eventType : '')}</small>}
              <div className="clip-caption-preview">{candidateValue(item, 'caption')} {String(candidateValue(item, 'hashtags')).split(/[\s,]+/).filter(Boolean).map(tag => '#' + tag.replace(/^#+/, '')).join(' ')}</div>
              <div className="clip-feedback-actions">
                <button type="button" className="quiet-button clip-open-editor" onClick={() => openInEditor(item)}><Scissors size={12}/> Im Schnittplatz öffnen</button>
                {feedbackVotes[item.id]
                  ? <small>{feedbackVotes[item.id] === 'kept' ? 'Als guter Vorschlag lokal gemerkt.' : 'Als unpassend lokal gemerkt.'}</small>
                  : <><button type="button" className="quiet-button" onClick={() => rateCandidate(item, true)}>Guter Vorschlag</button><button type="button" className="quiet-button" onClick={() => rateCandidate(item, false)}>Nicht interessant</button></>}
              </div>
              <details className="clip-candidate-editor">
                <summary>Clip bearbeiten</summary>
                <div className="clip-editor-fields">
                  <label><span>Start (Sekunden)</span><input type="number" min="0" max={video?.duration || undefined} step="0.5" value={candidateValue(item, 'start')} onChange={event => updateCandidate(item.id, 'start', event.target.value)}/></label>
                  <label><span>Ende (Sekunden)</span><input type="number" min="0" max={video?.duration || undefined} step="0.5" value={candidateValue(item, 'end')} onChange={event => updateCandidate(item.id, 'end', event.target.value)}/></label>
                  <label className="clip-editor-wide"><span>Titel</span><input type="text" maxLength="100" value={candidateValue(item, 'title')} onChange={event => updateCandidate(item.id, 'title', event.target.value)}/></label>
                  <label className="clip-editor-wide"><span>Beschreibung</span><textarea rows="2" maxLength="500" value={candidateValue(item, 'caption')} onChange={event => updateCandidate(item.id, 'caption', event.target.value)}/></label>
                  <label className="clip-editor-wide"><span>Hashtags (mit Leerzeichen trennen)</span><input type="text" value={candidateValue(item, 'hashtags')} onChange={event => updateCandidate(item.id, 'hashtags', event.target.value)}/></label>
                  <label className="clip-editor-wide"><span>Cover-Bildzeitpunkt (Sekunden)</span><input type="number" min={candidateValue(item, 'start')} max={candidateValue(item, 'end')} step="0.1" value={Number.isFinite(Number(candidateValue(item, 'coverTime'))) ? candidateValue(item, 'coverTime') : Number(((Number(candidateValue(item, 'start')) + Number(candidateValue(item, 'end'))) / 2).toFixed(1))} onChange={event => updateCandidate(item.id, 'coverTime', event.target.value)}/></label>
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
            <div className="clip-export-cover">{item.coverUrl ? <img src={item.coverUrl} alt={'Cover für ' + item.title} loading="lazy"/> : <><Film size={24}/><span>Cover gespeichert</span></>}</div>
            {Number.isFinite(item.coverAtSeconds) && <small className="clip-cover-time">Cover-Frame: {formatDuration(item.coverAtSeconds)}</small>}
            <strong>{item.title}</strong>
            <p>{item.caption}</p>
            <small>{item.hashtags.map(tag => '#' + tag).join(' ')}</small>
            <div className="clip-post-actions"><button type="button" className="quiet-button clip-copy-post" onClick={() => copyPostDetails(item)}><Copy size={12}/> Caption + Hashtags kopieren</button><button type="button" className="secondary-button clip-prepare-post" onClick={() => prepareTikTokUpload(item)}><Upload size={12}/> TikTok-Upload vorbereiten</button></div>
            <div className="clip-file-links"><span>MP4</span><span>{item.outputLabel || 'Originalformat'}</span><span>Cover JPG</span>{item.srtUrl && <span>SRT</span>}{item.burnedInSubtitles && <span>Untertitel eingebrannt</span>}{item.jumpCutsApplied && <span>{item.jumpCutCount} Pausen gekürzt · {Number(item.removedSilenceSeconds).toFixed(1)} s</span>}{item.smartReframeApplied && <span>Personenfokus</span>}{item.cameraOverlayApplied && <span>Streamer-Cam</span>}{item.wordAlignmentSource === 'whisper-word' ? <span>Whisper-Wortzeiten</span> : <span>Wortzeiten angenähert</span>}{item.musicApplied && <span>Musik: {item.musicTitle} · {item.musicLicense}</span>}{item.brollApplied && <span>B-Roll: {item.brollTitle} · {item.brollLicense}</span>}{item.brollBeatSynced && <span>Beat-Sync</span>}<span>{item.renderQuality === 'high' ? 'High Quality' : item.renderQuality === 'draft' ? 'Schnell-Export' : 'Balanced'}</span></div>
          </article>)}
        </div>
      </section>}

      <details className="clip-help-details"><summary><AlertCircle size={14}/> Noch Fragen? Was macht Tasse AI mit meinem Video?</summary><p>Dein Video wird lokal auf diesem Computer analysiert. Die KI findet mögliche Höhepunkte, aber garantiert keine Aufrufe. Prüfe jeden Clip vor dem Veröffentlichen und verwende nur Videos, die du bearbeiten und hochladen darfst. TikTok wird nur geöffnet – du entscheidest selbst, ob du etwas veröffentlichst.</p></details>
      {error && <div className="inline-error"><AlertCircle size={14}/>{error}</div>}
    </div>
  </section>;
}

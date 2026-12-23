import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Cpu, Download, BookOpen, ExternalLink, FileSearch, FileUp, Github, Globe, HardDrive, Languages, RefreshCw, RotateCcw, Save, Search, Send, ShieldCheck, SlidersHorizontal, Trash2, UploadCloud, UserRound, Video, Wifi, WifiOff, XCircle } from 'lucide-react';
import '../integrations.css';
import { getIntegrationConnectionState, INTEGRATION_PROVIDERS, INTEGRATIONS_CHANGED_EVENT, readAutoCheckIntegrations, readEnabledIntegrations, writeAutoCheckIntegrations, writeEnabledIntegrations } from '../utils/integration-preferences.mjs';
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
  { name: 'qwen2.5-coder:1.5b', title: 'Qwen2.5-Coder 1.5B', purpose: 'Sehr kleines Coding-Modell für Autovervollständigung und einfache Codefragen', size: 'ca. 1,1 GB', tier: 'small' },
  { name: 'qwen2.5-coder:14b', title: 'Qwen2.5-Coder 14B', purpose: 'Coding, Refactoring und komplexere Codeerklärungen', size: 'ca. 9 GB', tier: 'large' },
  { name: 'qwen2.5-coder:32b', title: 'Qwen2.5-Coder 32B', purpose: 'Starkes Coding-Modell für leistungsfähige Rechner', size: 'ca. 20 GB', tier: 'ultra' },
  { name: 'qwen3:8b', title: 'Qwen3 8B', purpose: 'Allround-Chat mit Reasoning und Werkzeugaufrufen', size: 'ca. 5,2 GB', tier: 'medium' },
  { name: 'qwen3:14b', title: 'Qwen3 14B', purpose: 'Mehr Reasoning- und Wissensleistung für anspruchsvolle Aufgaben', size: 'ca. 9 GB', tier: 'large' },
  { name: 'qwen3:30b', title: 'Qwen3 30B', purpose: 'Stärkeres Reasoning und Agent-Aufgaben', size: 'ca. 19 GB', tier: 'large' },
  { name: 'qwen2.5:7b', title: 'Qwen2.5 7B', purpose: 'Mehrsprachiger Allround-Chat für mittlere Hardware', size: 'ca. 4,7 GB', tier: 'medium' },
  { name: 'qwen2.5:14b', title: 'Qwen2.5 14B', purpose: 'Allround-Modell mit größerem Wissens- und Reasoning-Potenzial', size: 'ca. 9 GB', tier: 'large' },
  { name: 'llama3.2:1b', title: 'Llama 3.2 1B', purpose: 'Sehr schnelles kleines Chatmodell für schwächere PCs', size: 'ca. 1,3 GB', tier: 'small' },
  { name: 'llama3.2:3b', title: 'Llama 3.2 3B', purpose: 'Kompaktes Chatmodell für Alltag und kurze Antworten', size: 'ca. 2 GB', tier: 'small' },
  { name: 'llama3.1:8b', title: 'Llama 3.1 8B', purpose: 'Allround-Chat mit gutem Verhältnis aus Größe und Qualität', size: 'ca. 4,9 GB', tier: 'medium' },
  { name: 'deepseek-r1:7b', title: 'DeepSeek R1 7B', purpose: 'Reasoning-Modell für Mathe, Logik und Schritt-für-Schritt-Aufgaben', size: 'ca. 4,7 GB', tier: 'medium' },
  { name: 'deepseek-r1:14b', title: 'DeepSeek R1 14B', purpose: 'Stärkeres Reasoning für komplexere Aufgaben', size: 'ca. 9 GB', tier: 'large' },
  { name: 'deepseek-r1:32b', title: 'DeepSeek R1 32B', purpose: 'Großes Reasoning-Modell für leistungsfähige PCs', size: 'ca. 20 GB', tier: 'ultra' },
  { name: 'deepseek-coder-v2:16b', title: 'DeepSeek Coder V2 16B', purpose: 'Coding, Code-Analyse und komplexere Programmieraufgaben', size: 'ca. 8,9 GB', tier: 'large' },
  { name: 'codegemma:2b', title: 'CodeGemma 2B', purpose: 'Leichtes Codevervollständigungs- und Coding-Modell', size: 'ca. 1,6 GB', tier: 'small' },
  { name: 'codegemma:7b', title: 'CodeGemma 7B', purpose: 'Codegenerierung, Codeverständnis und Vervollständigung', size: 'ca. 5 GB', tier: 'medium' },
  { name: 'codellama:7b', title: 'CodeLlama 7B', purpose: 'Kompaktes spezialisiertes Programmiermodell', size: 'ca. 3,8 GB', tier: 'medium' },
  { name: 'codellama:13b', title: 'CodeLlama 13B', purpose: 'Größeres Modell für Codegenerierung und Erklärungen', size: 'ca. 7,4 GB', tier: 'large' },
  { name: 'starcoder2:7b', title: 'StarCoder2 7B', purpose: 'Codevervollständigung und viele Programmiersprachen', size: 'ca. 4 GB', tier: 'medium' },
  { name: 'starcoder2:15b', title: 'StarCoder2 15B', purpose: 'Größere Codevervollständigung für stärkere Hardware', size: 'ca. 9 GB', tier: 'large' },
  { name: 'gemma3:4b', title: 'Gemma 3 4B', purpose: 'Kompaktes Chatmodell mit Bildverständnis', size: 'ca. 3,3 GB', tier: 'small' },
  { name: 'gemma3:12b', title: 'Gemma 3 12B', purpose: 'Allround-Chat und Bildverständnis', size: 'ca. 8,1 GB', tier: 'large' },
  { name: 'gemma3:27b', title: 'Gemma 3 27B', purpose: 'Größeres Chat- und Vision-Modell', size: 'ca. 17 GB', tier: 'ultra' },
  { name: 'phi4:14b', title: 'Phi-4 14B', purpose: 'Reasoning, Mathematik und technische Fragen', size: 'ca. 9,1 GB', tier: 'large' },
  { name: 'mistral:7b', title: 'Mistral 7B', purpose: 'Allround-Chatmodell mit moderatem Speicherbedarf', size: 'ca. 4,4 GB', tier: 'medium' },
  { name: 'mistral-nemo:12b', title: 'Mistral Nemo 12B', purpose: 'Allround-Chat mit großem Kontextfenster', size: 'ca. 7,1 GB', tier: 'large' },
  { name: 'gpt-oss:20b', title: 'GPT-OSS 20B', purpose: 'Reasoning und Werkzeugaufgaben auf mittlerer bis starker Hardware', size: 'ca. 13 GB', tier: 'large' },
  { name: 'qwen3-vl:8b', title: 'Qwen3-VL 8B', purpose: 'Bildverständnis und visuelle Fragen', size: 'ca. 6 GB', tier: 'medium' },
  { name: 'llava:7b', title: 'LLaVA 7B', purpose: 'Bilder beschreiben und visuelle Fragen beantworten', size: 'ca. 4,7 GB', tier: 'medium' },
  { name: 'llava:13b', title: 'LLaVA 13B', purpose: 'Größeres Vision-Modell für Bildverständnis', size: 'ca. 8 GB', tier: 'large' },
  { name: 'nomic-embed-text:latest', title: 'Nomic Embed Text', purpose: 'Embedding-Modell für semantische Suche und Dokumentenabruf', size: 'ca. 274 MB', tier: 'small' },
  { name: 'bge-m3:latest', title: 'BGE-M3', purpose: 'Mehrsprachige Embeddings für semantische Suche', size: 'ca. 1,2 GB', tier: 'small' },
  { name: 'mxbai-embed-large:latest', title: 'MxBai Embed Large', purpose: 'Hochwertige Text-Embeddings für semantischen Abruf', size: 'ca. 670 MB', tier: 'small' },
  { name: 'embeddinggemma:latest', title: 'EmbeddingGemma', purpose: 'Kompaktes Embedding-Modell für lokale Textsuche', size: 'ca. 622 MB', tier: 'small' },
];

function modelParameterBillions(model) {
  if (Number.isFinite(Number(model?.parametersB)) && Number(model.parametersB) > 0) return Number(model.parametersB);
  const text = [model?.name, model?.title, model?.purpose].join(' ').toLowerCase();
  const matches = [...text.matchAll(/(?:^|[^a-z0-9])(\d+(?:\.\d+)?)\s*([bm])(?:$|[^a-z])/gi)];
  const values = matches.map(match => match[2].toLowerCase() === 'm' ? Number(match[1]) / 1000 : Number(match[1]))
    .filter(value => Number.isFinite(value) && value > 0 && value <= 10000);
  return values.length ? Math.max(...values) : null;
}

function modelCategories(model) {
  const content = [model?.name, model?.title, model?.purpose, ...(Array.isArray(model?.categories) ? model.categories : [])]
    .join(' ').toLowerCase();
  const categories = new Set(Array.isArray(model?.categories) ? model.categories : []);
  if (/\b(code|coding|coder|programming|starcoder)\b/.test(content)) categories.add('coding');
  if (/\b(vision|visual|image|multimodal|llava|qwen3-vl|gemma3)\b/.test(content)) categories.add('vision');
  if (/\b(embedding|embed)\b/.test(content)) categories.add('embedding');
  if (/\b(reasoning|reasoner|thinking|deepseek-r1|phi4)\b/.test(content)) categories.add('reasoning');
  if (/\b(tool|tools|agent|agents|function calling|dolphin)\b/.test(content)) categories.add('tools');
  if (!categories.size) categories.add('chat');
  return [...categories];
}

function metricValue(value) {
  const match = String(value || '').trim().toUpperCase().replace(/,/g, '').match(/^(\d+(?:\.\d+)?)\s*([KMB])?$/);
  if (!match) return 0;
  const multiplier = match[2] === 'K' ? 1000 : match[2] === 'M' ? 1000000 : match[2] === 'B' ? 1000000000 : 1;
  return Number(match[1]) * multiplier;
}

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
  const [modelCategory, setModelCategory] = useState('all');
  const [modelSort, setModelSort] = useState('popular');
  const [catalogRefreshNonce, setCatalogRefreshNonce] = useState(0);
  const [remoteCatalog, setRemoteCatalog] = useState([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogStatus, setCatalogStatus] = useState('');
  const [benchmarkHistory, setBenchmarkHistory] = useState(() => {
    try {
      const stored = JSON.parse(localStorage.getItem('tasse.modelBenchmarks') || '{}');
      return stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
    } catch { return {}; }
  });
  const [virusTotalStatus, setVirusTotalStatus] = useState({ keyConfigured: false, secureStorageAvailable: false });
  const [integrationsStatus, setIntegrationsStatus] = useState({ credentials: {}, secureStorageAvailable: false });
  const [selectedIntegrations, setSelectedIntegrations] = useState(() => readEnabledIntegrations());
  const [autoCheckIntegrations, setAutoCheckIntegrations] = useState(() => readAutoCheckIntegrations());
  const [integrationSetupBusy, setIntegrationSetupBusy] = useState(false);
  const [integrationSetupSummary, setIntegrationSetupSummary] = useState('');
  const [integrationKeys, setIntegrationKeys] = useState({
    pexels: '', deepl: '', notion: '', discord: '', huggingface: '',
    twitchClientId: '', twitchClientSecret: '', tiktokAccessToken: '', fal: '', github: '',
  });
  const [integrationBusy, setIntegrationBusy] = useState('');
  const [integrationError, setIntegrationError] = useState('');
  const [integrationNotice, setIntegrationNotice] = useState('');
  const [pexelsQuery, setPexelsQuery] = useState('');
  const [pexelsType, setPexelsType] = useState('photos');
  const [pexelsResults, setPexelsResults] = useState(null);
  const [deeplText, setDeeplText] = useState('');
  const [deeplTarget, setDeeplTarget] = useState('DE');
  const [deeplResult, setDeeplResult] = useState('');
  const [discordMessage, setDiscordMessage] = useState('');
  const [notionTitle, setNotionTitle] = useState('Tasse AI Notiz');
  const [notionMarkdown, setNotionMarkdown] = useState('');
  const [notionResult, setNotionResult] = useState(null);
  const [hfQuery, setHfQuery] = useState('text-generation');
  const [hfResults, setHfResults] = useState([]);
  const [twitchLogin, setTwitchLogin] = useState('');
  const [twitchResults, setTwitchResults] = useState(null);
  const [githubRepository, setGithubRepository] = useState('Tasseee/Tasseai');
  const [githubRuns, setGithubRuns] = useState([]);
  const [tiktokUploadConsent, setTiktokUploadConsent] = useState(false);
  const [tiktokResult, setTiktokResult] = useState(null);
  const [threatIntelStatus, setThreatIntelStatus] = useState({ keys: { abusech: false, safeBrowsing: false, urlscan: false }, secureStorageAvailable: false });
  const [threatIntelKeys, setThreatIntelKeys] = useState({ abusech: '', safeBrowsing: '', urlscan: '' });
  const [threatHashReport, setThreatHashReport] = useState(null);
  const [securityUrl, setSecurityUrl] = useState('');
  const [securityUrlConsent, setSecurityUrlConsent] = useState(false);
  const [urlIntelReport, setUrlIntelReport] = useState(null);
  const [urlscanVisibility, setUrlscanVisibility] = useState('private');
  const [urlscanConsent, setUrlscanConsent] = useState(false);
  const [urlscanReport, setUrlscanReport] = useState(null);
  const [osvEcosystem, setOsvEcosystem] = useState('npm');
  const [osvPackageName, setOsvPackageName] = useState('');
  const [osvPackageVersion, setOsvPackageVersion] = useState('');
  const [osvReport, setOsvReport] = useState(null);
  const [scorecardRepository, setScorecardRepository] = useState('');
  const [scorecardReport, setScorecardReport] = useState(null);
  const [threatIntelBusy, setThreatIntelBusy] = useState(false);
  const [threatIntelError, setThreatIntelError] = useState('');
  const [virusTotalKey, setVirusTotalKey] = useState('');
  const [securityFile, setSecurityFile] = useState(null);
  const [securityHash, setSecurityHash] = useState('');
  const [securityBusy, setSecurityBusy] = useState(false);
  const [securityReport, setSecurityReport] = useState(null);
  const [securityError, setSecurityError] = useState('');
  const [securityHashConsent, setSecurityHashConsent] = useState(false);
  const [securityUploadConsent, setSecurityUploadConsent] = useState(false);
  const [securityDragActive, setSecurityDragActive] = useState(false);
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
  const catalogModels = useMemo(() => {
    const byName = new Map(MODEL_CATALOG.map(model => [model.name, model]));
    for (const item of remoteCatalog) {
      if (!item?.name || typeof item.name !== 'string') continue;
      const parameters = Number.isFinite(Number(item.parametersB)) ? Number(item.parametersB) : null;
      byName.set(item.name, {
        name: item.name,
        title: item.name,
        purpose: item.summary || 'Aus dem offiziellen Ollama-Modellkatalog.',
        size: parameters ? 'ca. ' + parameters.toLocaleString('de-DE', { maximumFractionDigits: 2 }) + 'B Parameter · Tag-Größe abhängig' : 'Tag-Größe abhängig',
        parametersB: parameters,
        categories: Array.isArray(item.categories) ? item.categories : [],
        downloads: item.downloads || '',
        downloadsValue: Number(item.downloadsValue) || 0,
        updated: item.updated || '',
        source: 'ollama',
        url: item.url || '',
      });
    }
    return [...byName.values()];
  }, [remoteCatalog]);
  const filteredCatalog = useMemo(() => {
    const query = modelQuery.trim().toLocaleLowerCase('de');
    const items = catalogModels.filter(model => {
      const categories = modelCategories(model);
      const searchable = [model.title, model.name, model.purpose, model.tier, model.size, categories.join(' ')].join(' ').toLocaleLowerCase('de');
      return (!query || searchable.includes(query)) && (modelCategory === 'all' || categories.includes(modelCategory));
    });
    const compareUnknownLast = (leftValue, rightValue, direction = 1) => {
      const left = Number.isFinite(leftValue) ? leftValue : null;
      const right = Number.isFinite(rightValue) ? rightValue : null;
      if (left === null && right === null) return 0;
      if (left === null) return 1;
      if (right === null) return -1;
      return (left - right) * direction;
    };
    return items.sort((left, right) => {
      if (modelSort === 'size-small') return compareUnknownLast(modelParameterBillions(left), modelParameterBillions(right), 1) || left.name.localeCompare(right.name);
      if (modelSort === 'size-large') return compareUnknownLast(modelParameterBillions(left), modelParameterBillions(right), -1) || left.name.localeCompare(right.name);
      if (modelSort === 'speed') {
        const leftSpeed = Number(benchmarkHistory[left.name]?.outputTokensPerSecond);
        const rightSpeed = Number(benchmarkHistory[right.name]?.outputTokensPerSecond);
        return compareUnknownLast(rightSpeed, leftSpeed, 1) || left.name.localeCompare(right.name);
      }
      if (modelSort === 'name') return left.name.localeCompare(right.name);
      const leftDownloads = Number(left.downloadsValue) || metricValue(left.downloads);
      const rightDownloads = Number(right.downloadsValue) || metricValue(right.downloads);
      return (rightDownloads - leftDownloads) || left.name.localeCompare(right.name);
    });
  }, [catalogModels, modelQuery, modelCategory, modelSort, benchmarkHistory]);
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
  const runInferenceBenchmark = async (modelOverride = '') => {
    const selectedModel = modelOverride || localStorage.getItem('tasse.chatModel') || UPGRADE_MODEL_NAME;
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
    const target = modelOverride || resolveChatInference({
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
      const nextHistory = {
        ...benchmarkHistory,
        [target]: {
          outputTokensPerSecond: Number(result.outputTokensPerSecond) || 0,
          promptTokensPerSecond: Number(result.promptTokensPerSecond) || 0,
          measuredAt: result.measuredAt || new Date().toISOString(),
        },
      };
      setBenchmarkHistory(nextHistory);
      localStorage.setItem('tasse.modelBenchmarks', JSON.stringify(nextHistory));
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

  const refreshVirusTotalStatus = async () => {
    const result = await window.tasse.virusTotalStatus();
    setVirusTotalStatus(result || { keyConfigured: false, secureStorageAvailable: false });
    return result;
  };
  useEffect(() => { refreshVirusTotalStatus().catch(() => {}); }, []);

  const refreshThreatIntelStatus = async () => {
    const result = await window.tasse.threatIntelStatus();
    setThreatIntelStatus(result || { keys: { abusech: false, safeBrowsing: false, urlscan: false }, secureStorageAvailable: false });
    return result;
  };
  useEffect(() => { refreshThreatIntelStatus().catch(() => {}); }, []);

  const refreshIntegrationsStatus = async () => {
    const result = await window.tasse.integrationStatus();
    setIntegrationsStatus(result || { credentials: {}, secureStorageAvailable: false });
    return result;
  };
  useEffect(() => {
    const syncPreferences = () => {
      setSelectedIntegrations(readEnabledIntegrations());
      setAutoCheckIntegrations(readAutoCheckIntegrations());
    };
    window.addEventListener(INTEGRATIONS_CHANGED_EVENT, syncPreferences);
    window.addEventListener('storage', syncPreferences);
    return () => {
      window.removeEventListener(INTEGRATIONS_CHANGED_EVENT, syncPreferences);
      window.removeEventListener('storage', syncPreferences);
    };
  }, []);
  useEffect(() => {
    if (autoCheckIntegrations) refreshIntegrationsStatus().catch(() => {});
  }, [autoCheckIntegrations]);

  const toggleIntegrationSelection = providerId => {
    const current = readEnabledIntegrations();
    const next = current.includes(providerId)
      ? current.filter(id => id !== providerId)
      : [...current, providerId];
    const saved = writeEnabledIntegrations(next);
    setSelectedIntegrations(saved);
    setIntegrationSetupSummary('API-Auswahl wurde auf diesem PC gespeichert.');
  };
  const setIntegrationAutoCheck = enabled => {
    const saved = writeAutoCheckIntegrations(enabled);
    setAutoCheckIntegrations(saved);
  };
  const refreshSelectedIntegrations = async () => {
    setIntegrationSetupBusy(true);
    setIntegrationSetupSummary('');
    setIntegrationError('');
    try {
      const [integrations, threatIntel, virusTotal] = await Promise.allSettled([
        window.tasse.integrationStatus(),
        window.tasse.threatIntelStatus(),
        window.tasse.virusTotalStatus(),
      ]);
      if (integrations.status === 'fulfilled') setIntegrationsStatus(integrations.value || { credentials: {}, secureStorageAvailable: false });
      if (threatIntel.status === 'fulfilled') setThreatIntelStatus(threatIntel.value || { keys: {}, secureStorageAvailable: false });
      if (virusTotal.status === 'fulfilled') setVirusTotalStatus(virusTotal.value || { keyConfigured: false, secureStorageAvailable: false });
      const ready = INTEGRATION_PROVIDERS.filter(provider => selectedIntegrations.includes(provider.id))
        .filter(provider => getIntegrationConnectionState(provider, {
          integrations: integrations.status === 'fulfilled' ? integrations.value : integrationsStatus,
        }).ready);
      const waiting = selectedIntegrations.length - ready.length;
      setIntegrationSetupSummary(ready.length + ' ausgewählte Dienste sind direkt nutzbar oder verbunden' + (waiting ? '; ' + waiting + ' benötigen noch einen eigenen Anbieterzugang.' : '.'));
    } catch (reason) {
      setIntegrationError(reason.message || 'Die Verbindungen konnten nicht geprüft werden.');
    } finally {
      setIntegrationSetupBusy(false);
    }
  };

  const saveIntegrationKey = async provider => {
    const value = integrationKeys[provider] || '';
    if (!value.trim()) return;
    setIntegrationBusy('key:' + provider);
    setIntegrationError('');
    setIntegrationNotice('');
    try {
      await window.tasse.setIntegrationKey(provider, value);
      setIntegrationKeys(current => ({ ...current, [provider]: '' }));
      await refreshIntegrationsStatus();
      setIntegrationNotice('Schlüssel wurde verschlüsselt auf diesem PC gespeichert.');
    } catch (reason) {
      setIntegrationError(reason.message || 'API-Key konnte nicht gespeichert werden.');
    } finally { setIntegrationBusy(''); }
  };
  const removeIntegrationKey = async provider => {
    setIntegrationBusy('key:' + provider);
    setIntegrationError('');
    try {
      await window.tasse.removeIntegrationKey(provider);
      await refreshIntegrationsStatus();
      setIntegrationNotice('Schlüssel wurde von diesem PC entfernt.');
    } catch (reason) {
      setIntegrationError(reason.message || 'API-Key konnte nicht entfernt werden.');
    } finally { setIntegrationBusy(''); }
  };
  const runCreatorIntegration = async (label, action, onResult) => {
    setIntegrationBusy(label);
    setIntegrationError('');
    setIntegrationNotice('');
    try {
      const result = await action();
      onResult?.(result);
      return result;
    } catch (reason) {
      setIntegrationError(reason.message || 'Die Integration ist fehlgeschlagen.');
      return null;
    } finally { setIntegrationBusy(''); }
  };
  const searchPexels = () => runCreatorIntegration('pexels', () => window.tasse.searchPexelsMedia({ query: pexelsQuery, type: pexelsType }), setPexelsResults);
  const translateWithDeepL = () => runCreatorIntegration('deepl', () => window.tasse.translateWithDeepL({ text: deeplText, targetLanguage: deeplTarget }), result => setDeeplResult(result.translatedText || ''));
  const sendDiscord = () => runCreatorIntegration('discord', () => window.tasse.sendDiscordMessage({ message: discordMessage }), () => {
    setIntegrationNotice('Nachricht wurde an Discord gesendet.');
    setDiscordMessage('');
  });
  const createNotion = () => runCreatorIntegration('notion', () => window.tasse.createNotionPage({ title: notionTitle, markdown: notionMarkdown }), setNotionResult);
  const searchHuggingFace = () => runCreatorIntegration('huggingface', () => window.tasse.searchHuggingFaceModels(hfQuery), setHfResults);
  const searchTwitch = () => runCreatorIntegration('twitch', () => window.tasse.searchTwitchVideos(twitchLogin), setTwitchResults);
  const loadGithubRuns = () => runCreatorIntegration('github', () => window.tasse.getGithubActionsRuns({ repository: githubRepository }), result => setGithubRuns(result.runs || []));
  const uploadTikTokDraft = () => runCreatorIntegration('tiktok', () => window.tasse.uploadTikTokDraft(), result => {
    if (result?.cancelled) return;
    setTiktokResult(result);
    setTiktokUploadConsent(false);
  });

  const saveThreatIntelKey = async provider => {
    const key = threatIntelKeys[provider] || '';
    if (!key.trim()) return;
    try {
      await window.tasse.setThreatIntelKey(provider, key);
      setThreatIntelKeys(current => ({ ...current, [provider]: '' }));
      await refreshThreatIntelStatus();
      setThreatIntelError('');
      setSuccess('API-Key wurde verschlüsselt auf diesem PC gespeichert.');
    } catch (reason) { setThreatIntelError(reason.message || 'API-Key konnte nicht gespeichert werden.'); }
  };
  const removeThreatIntelKey = async provider => {
    try {
      await window.tasse.removeThreatIntelKey(provider);
      await refreshThreatIntelStatus();
      setThreatIntelError('');
      setSuccess('API-Key wurde von diesem PC entfernt.');
    } catch (reason) { setThreatIntelError(reason.message || 'API-Key konnte nicht entfernt werden.'); }
  };
  const checkThreatIntelHash = async () => {
    if (!securityHash || !securityHashConsent || !threatIntelStatus.keys?.abusech) return;
    setThreatIntelBusy(true);
    setThreatIntelError('');
    setThreatHashReport(null);
    try { setThreatHashReport(await window.tasse.lookupThreatIntelHash(securityHash)); }
    catch (reason) { setThreatIntelError(reason.message || 'Hash-Abfrage ist fehlgeschlagen.'); }
    finally { setThreatIntelBusy(false); }
  };
  const checkThreatIntelUrl = async () => {
    if (!securityUrl.trim() || !securityUrlConsent) return;
    setThreatIntelBusy(true);
    setThreatIntelError('');
    setUrlIntelReport(null);
    try { setUrlIntelReport(await window.tasse.checkThreatIntelUrl(securityUrl.trim())); }
    catch (reason) { setThreatIntelError(reason.message || 'Link-Prüfung ist fehlgeschlagen.'); }
    finally { setThreatIntelBusy(false); }
  };
  const submitUrlscan = async () => {
    if (!securityUrl.trim() || !urlscanConsent || !threatIntelStatus.keys?.urlscan) return;
    setThreatIntelBusy(true);
    setThreatIntelError('');
    setUrlscanReport(null);
    try { setUrlscanReport(await window.tasse.submitUrlscan({ url: securityUrl.trim(), visibility: urlscanVisibility })); }
    catch (reason) { setThreatIntelError(reason.message || 'urlscan konnte nicht gestartet werden.'); }
    finally { setThreatIntelBusy(false); }
  };
  const checkOsvPackage = async () => {
    if (!osvPackageName.trim() || !osvPackageVersion.trim()) return;
    setThreatIntelBusy(true);
    setThreatIntelError('');
    setOsvReport(null);
    try {
      setOsvReport(await window.tasse.queryOsvPackage({
        ecosystem: osvEcosystem, name: osvPackageName.trim(), version: osvPackageVersion.trim(),
      }));
    } catch (reason) { setThreatIntelError(reason.message || 'Paketprüfung ist fehlgeschlagen.'); }
    finally { setThreatIntelBusy(false); }
  };
  const checkScorecard = async () => {
    if (!scorecardRepository.trim()) return;
    setThreatIntelBusy(true);
    setThreatIntelError('');
    setScorecardReport(null);
    try { setScorecardReport(await window.tasse.queryOpenSSFScorecard(scorecardRepository.trim())); }
    catch (reason) { setThreatIntelError(reason.message || 'OpenSSF-Prüfung ist fehlgeschlagen.'); }
    finally { setThreatIntelBusy(false); }
  };

  const setSecurityFileFromDrop = async file => {
    if (!file) return;
    if (!file.size || file.size > 32 * 1024 * 1024) {
      setSecurityError('Bitte eine Datei zwischen 1 Byte und 32 MB auswählen. Größere Dateien werden hier nicht übertragen.');
      return;
    }
    setSecurityBusy(true);
    setSecurityError('');
    setSecurityReport(null);
    setThreatHashReport(null);
    setSecurityHash('');
    setSecurityHashConsent(false);
    setSecurityUploadConsent(false);
    setSecurityFile(file);
    try {
      if (!window.crypto?.subtle?.digest) throw new Error('Lokale SHA-256-Prüfung wird von dieser Laufzeit nicht unterstützt.');
      const buffer = await file.arrayBuffer();
      const digest = await window.crypto.subtle.digest('SHA-256', buffer);
      const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
      setSecurityHash(hash);
    } catch (reason) {
      setSecurityError(reason.message || 'Die Datei konnte lokal nicht gehasht werden.');
    } finally {
      setSecurityBusy(false);
    }
  };

  const saveVirusTotalKey = async () => {
    try {
      await window.tasse.setVirusTotalKey(virusTotalKey);
      setVirusTotalKey('');
      await refreshVirusTotalStatus();
      setSecurityError('');
      setSuccess('VirusTotal-API-Schlüssel wurde verschlüsselt auf diesem PC gespeichert.');
    } catch (reason) {
      setSecurityError(reason.message || 'API-Schlüssel konnte nicht gespeichert werden.');
    }
  };
  const removeVirusTotalKey = async () => {
    try {
      await window.tasse.removeVirusTotalKey();
      await refreshVirusTotalStatus();
      setSecurityReport(null);
      setSuccess('VirusTotal-API-Schlüssel wurde von diesem PC entfernt.');
    } catch (reason) {
      setSecurityError(reason.message || 'API-Schlüssel konnte nicht entfernt werden.');
    }
  };
  const checkVirusTotalHash = async () => {
    if (!securityHash || !securityHashConsent || !virusTotalStatus.keyConfigured) return;
    setSecurityBusy(true);
    setSecurityError('');
    setSecurityReport(null);
    try {
      const result = await window.tasse.lookupVirusTotal(securityHash);
      setSecurityReport({ ...result, mode: 'lookup' });
      if (!result.found) setSecurityError('Zu diesem Hash gibt es bei VirusTotal noch keinen Bericht. Der Dateiinhalt wurde nicht hochgeladen.');
    } catch (reason) {
      setSecurityError(reason.message || 'VirusTotal-Abfrage ist fehlgeschlagen.');
    } finally {
      setSecurityBusy(false);
    }
  };
  const uploadSecurityFile = async () => {
    if (!securityFile || !securityHash || !securityUploadConsent || !virusTotalStatus.keyConfigured) return;
    setSecurityBusy(true);
    setSecurityError('');
    try {
      const bytes = new Uint8Array(await securityFile.arrayBuffer());
      const result = await window.tasse.uploadVirusTotalFile({
        fileName: securityFile.name,
        mimeType: securityFile.type || 'application/octet-stream',
        bytes,
      });
      setSecurityReport({ ...result, found: false, uploadQueued: true, mode: 'upload' });
      setSuccess('Datei wurde nach deiner Freigabe an VirusTotal gesendet. Die Analyse kann etwas dauern.');
    } catch (reason) {
      setSecurityError(reason.message || 'Datei konnte nicht an VirusTotal übermittelt werden.');
    } finally {
      setSecurityBusy(false);
    }
  };
  const refreshVirusTotalAnalysis = async () => {
    if (!securityReport?.analysisId) return;
    setSecurityBusy(true);
    setSecurityError('');
    try {
      const result = await window.tasse.getVirusTotalAnalysis(securityReport.analysisId);
      setSecurityReport(current => ({ ...current, ...result, uploadQueued: result.status !== 'completed' }));
    } catch (reason) {
      setSecurityError(reason.message || 'Analyse-Status konnte nicht geladen werden.');
    } finally {
      setSecurityBusy(false);
    }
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
    let active = true;
    const searchTerm = modelQuery.trim() || (modelCategory === 'all' ? '' : modelCategory);
    const timer = setTimeout(async () => {
      setCatalogLoading(true);
      try {
        const result = await window.tasse.searchModelCatalog(searchTerm);
        if (!active) return;
        setRemoteCatalog(Array.isArray(result?.models) ? result.models : []);
        setCatalogStatus('Live-Katalog von Ollama · ' + (Array.isArray(result?.models) ? result.models.length : 0) + ' Treffer');
      } catch {
        if (!active) return;
        setCatalogStatus('Live-Suche gerade nicht erreichbar. Die integrierte Modellliste bleibt verfügbar.');
      } finally {
        if (active) setCatalogLoading(false);
      }
    }, 420);
    return () => { active = false; clearTimeout(timer); };
  }, [modelQuery, modelCategory, catalogRefreshNonce]);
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

        <section className="settings-card virus-total-card">
          <div className="settings-title">
            <div className="settings-icon green"><ShieldCheck size={18}/></div>
            <div><h2>Datei-Sicherheitscheck</h2><p>Datei hineinziehen, lokal hashen und den Hash optional bei VirusTotal abfragen.</p></div>
            <span className={`connection ${virusTotalStatus.keyConfigured ? 'online' : 'offline'}`}>{virusTotalStatus.keyConfigured ? 'VirusTotal verbunden' : 'API-Key fehlt'}</span>
          </div>
          <div className="virus-total-key-row">
            <input type="password" autoComplete="off" value={virusTotalKey} onChange={event => setVirusTotalKey(event.target.value)} placeholder="VirusTotal-API-Key einfügen" aria-label="VirusTotal API Key"/>
            <button type="button" className="secondary-button" onClick={saveVirusTotalKey} disabled={!virusTotalKey.trim() || !virusTotalStatus.secureStorageAvailable}>Key sicher speichern</button>
            <a className="virus-total-key-link" href="https://www.virustotal.com/gui/my-apikey" target="_blank" rel="noreferrer">API-Key bei VirusTotal anzeigen</a>
            {virusTotalStatus.keyConfigured && <button type="button" className="quiet-button" onClick={removeVirusTotalKey}>Key entfernen</button>}
          </div>
          {!virusTotalStatus.secureStorageAvailable && <p className="virus-total-warning"><AlertTriangle size={13}/> Sichere Schlüsselverschlüsselung ist nicht verfügbar. Der API-Key wird deshalb nicht gespeichert.</p>}
          <div className={`security-dropzone ${securityDragActive ? 'is-dragging' : ''}`}
            onDragOver={event => { event.preventDefault(); setSecurityDragActive(true); }}
            onDragLeave={event => { event.preventDefault(); setSecurityDragActive(false); }}
            onDrop={event => { event.preventDefault(); setSecurityDragActive(false); setSecurityFileFromDrop(event.dataTransfer.files?.[0]); }}>
            <input type="file" onChange={event => { setSecurityFileFromDrop(event.target.files?.[0]); event.target.value = ''; }} aria-label="Datei für Sicherheitscheck auswählen"/>
            <FileSearch size={25}/>
            <strong>Datei hier hineinziehen</strong>
            <span>oder anklicken, um eine einzelne Datei auszuwählen · maximal 32 MB</span>
          </div>
          {securityFile && <div className="security-file-selected">
            <div><strong>{securityFile.name}</strong><small>{(securityFile.size / 1024 / 1024).toLocaleString('de-DE', { maximumFractionDigits: 2 })} MB · {securityHash ? 'SHA-256: ' + securityHash.slice(0, 20) + '…' : securityBusy ? 'Hash wird lokal berechnet …' : 'Hash nicht verfügbar'}</small></div>
            <button type="button" className="quiet-button" onClick={() => { setSecurityFile(null); setSecurityHash(''); setSecurityReport(null); setSecurityHashConsent(false); setSecurityUploadConsent(false); }}>Entfernen</button>
          </div>}
          <label className="security-consent">
            <input type="checkbox" checked={securityHashConsent} onChange={event => setSecurityHashConsent(event.target.checked)}/>
            <span>Ich erlaube, dass der SHA-256-Hash dieser Datei an VirusTotal gesendet wird. Auch Hash-Abfragen können beim Anbieter gespeichert und öffentlich zugänglich werden.</span>
          </label>
          <button type="button" className="approve-button" onClick={checkVirusTotalHash} disabled={!securityHash || !securityHashConsent || !virusTotalStatus.keyConfigured || securityBusy}>
            <ShieldCheck size={13}/>{securityBusy ? 'Prüfe …' : 'Hash bei VirusTotal prüfen'}
          </button>
          {securityReport?.found === false && !securityReport?.uploadQueued && <div className="virus-total-upload-panel">
            <p>Zu diesem Hash wurde noch kein VirusTotal-Bericht gefunden. Die Datei wurde bisher nicht hochgeladen.</p>
            <label className="security-consent">
              <input type="checkbox" checked={securityUploadConsent} onChange={event => setSecurityUploadConsent(event.target.checked)}/>
              <span>Ich stimme ausdrücklich zu, den vollständigen Dateiinhalt an VirusTotal zu senden. Die Datei wird damit Teil des VirusTotal-Datensatzes und kann mit der Community geteilt werden. Keine vertraulichen oder persönlichen Dateien hochladen.</span>
            </label>
            <button type="button" className="secondary-button" onClick={uploadSecurityFile} disabled={!securityUploadConsent || securityBusy || !securityFile}><UploadCloud size={13}/> Datei jetzt hochladen und analysieren</button>
          </div>}
          {securityReport?.analysisId && <div className="virus-total-result">
            <strong>{securityReport.status === 'completed' ? 'Analyse abgeschlossen' : 'Analyse läuft oder ist eingereiht'}</strong>
            <span>SHA-256: {securityReport.sha256}</span>
            {securityReport.stats && <div className="virus-total-stats">
              <span className="is-danger">{securityReport.stats.malicious} schädlich</span>
              <span className="is-warning">{securityReport.stats.suspicious} verdächtig</span>
              <span>{securityReport.stats.undetected} nicht erkannt</span>
              <span>{securityReport.stats.harmless} harmlos eingestuft</span>
            </div>}
            <button type="button" className="quiet-button" onClick={refreshVirusTotalAnalysis} disabled={securityBusy}><RefreshCw size={12}/> Analyse aktualisieren</button>
            <a href={'https://www.virustotal.com/gui/file/' + securityReport.sha256} target="_blank" rel="noreferrer">VirusTotal-Bericht öffnen <ExternalLink size={11}/></a>
          </div>}
          {securityReport?.found === true && <div className="virus-total-result">
            <strong>{securityReport.stats.malicious + securityReport.stats.suspicious > 0 ? 'VirusTotal meldet Auffälligkeiten' : 'Keine aktuellen Erkennungen gemeldet'}</strong>
            <span>{securityReport.fileName || securityFile?.name} · {securityReport.fileType || 'Dateityp unbekannt'}</span>
            <div className="virus-total-stats">
              <span className="is-danger">{securityReport.stats.malicious} schädlich</span>
              <span className="is-warning">{securityReport.stats.suspicious} verdächtig</span>
              <span>{securityReport.stats.undetected} nicht erkannt</span>
              <span>{securityReport.stats.harmless} harmlos eingestuft</span>
            </div>
            <a href={securityReport.permalink} target="_blank" rel="noreferrer">Vollständigen Bericht öffnen <ExternalLink size={11}/></a>
          </div>}
          {securityError && <p className="virus-total-warning"><AlertTriangle size={13}/>{securityError}</p>}
          <p className="settings-footnote">Datenschutz: Nur der Hash wird bei der ersten Abfrage übertragen. Der Dateiinhalt verlässt deinen PC ausschließlich nach einem separaten Klick und deiner zweiten Freigabe. Ein negatives Ergebnis ist keine Garantie für Sicherheit. Die kostenlose VirusTotal-Community-API ist auf 4 Anfragen pro Minute und 500 pro Tag begrenzt, laut Nutzungsbedingungen nicht für kommerzielle Produkte zugelassen und kein Ersatz für Windows Defender.</p>
        </section>

        <section className="settings-card security-integrations-card">
          <div className="settings-title">
            <div className="settings-icon green"><ShieldCheck size={18}/></div>
            <div><h2>Weitere Security-APIs</h2><p>Hash-Reputation, Link-Checks, Paket-Schwachstellen und Open-Source-Projektbewertungen.</p></div>
          </div>
          <div className="virus-total-key-row">
            <input type="password" autoComplete="off" value={threatIntelKeys.abusech} onChange={event => setThreatIntelKeys(current => ({ ...current, abusech: event.target.value }))} placeholder="abuse.ch Auth-Key" aria-label="abuse.ch Auth-Key"/>
            <button type="button" className="secondary-button" onClick={() => saveThreatIntelKey('abusech')} disabled={!threatIntelKeys.abusech.trim() || !threatIntelStatus.secureStorageAvailable}>Key sicher speichern</button>
            <span className={threatIntelStatus.keys?.abusech ? 'connection online' : 'connection offline'}>{threatIntelStatus.keys?.abusech ? 'abuse.ch verbunden' : 'abuse.ch nicht verbunden'}</span>
            {threatIntelStatus.keys?.abusech && <button type="button" className="quiet-button" onClick={() => removeThreatIntelKey('abusech')}>Entfernen</button>}
            <a href="https://auth.abuse.ch/" target="_blank" rel="noreferrer">abuse.ch-Key erstellen <ExternalLink size={11}/></a>
          </div>
          <p className="settings-footnote">Ein abuse.ch-Key wird für MalwareBazaar, ThreatFox und URLhaus verwendet. Die Datei selbst wird für Hash-Abfragen nicht hochgeladen.</p>
          <div className="virus-total-key-row">
            <input type="password" autoComplete="off" value={threatIntelKeys.safeBrowsing} onChange={event => setThreatIntelKeys(current => ({ ...current, safeBrowsing: event.target.value }))} placeholder="Google Safe Browsing API-Key" aria-label="Google Safe Browsing API-Key"/>
            <button type="button" className="secondary-button" onClick={() => saveThreatIntelKey('safeBrowsing')} disabled={!threatIntelKeys.safeBrowsing.trim() || !threatIntelStatus.secureStorageAvailable}>Key sicher speichern</button>
            <span className={threatIntelStatus.keys?.safeBrowsing ? 'connection online' : 'connection offline'}>{threatIntelStatus.keys?.safeBrowsing ? 'Google verbunden' : 'Google nicht verbunden'}</span>
            {threatIntelStatus.keys?.safeBrowsing && <button type="button" className="quiet-button" onClick={() => removeThreatIntelKey('safeBrowsing')}>Entfernen</button>}
            <a href="https://developers.google.com/safe-browsing/v4/get-started" target="_blank" rel="noreferrer">Google-Key einrichten <ExternalLink size={11}/></a>
          </div>
          <div className="virus-total-key-row">
            <input type="password" autoComplete="off" value={threatIntelKeys.urlscan} onChange={event => setThreatIntelKeys(current => ({ ...current, urlscan: event.target.value }))} placeholder="urlscan.io API-Key" aria-label="urlscan.io API-Key"/>
            <button type="button" className="secondary-button" onClick={() => saveThreatIntelKey('urlscan')} disabled={!threatIntelKeys.urlscan.trim() || !threatIntelStatus.secureStorageAvailable}>Key sicher speichern</button>
            <span className={threatIntelStatus.keys?.urlscan ? 'connection online' : 'connection offline'}>{threatIntelStatus.keys?.urlscan ? 'urlscan verbunden' : 'urlscan nicht verbunden'}</span>
            {threatIntelStatus.keys?.urlscan && <button type="button" className="quiet-button" onClick={() => removeThreatIntelKey('urlscan')}>Entfernen</button>}
            <a href="https://urlscan.io/user/profile/" target="_blank" rel="noreferrer">urlscan-Key erstellen <ExternalLink size={11}/></a>
          </div>
          {!threatIntelStatus.secureStorageAvailable && <p className="virus-total-warning"><AlertTriangle size={13}/> Sichere Schlüsselverschlüsselung ist nicht verfügbar. API-Keys werden nicht gespeichert.</p>}

          <div className="security-tool-row">
            <strong>Hash-Reputation mit MalwareBazaar und ThreatFox</strong>
            <p>Verwendet den bereits lokal berechneten SHA-256-Hash. Nur der Hash wird gesendet, niemals automatisch der Dateiinhalt.</p>
            <button type="button" className="secondary-button" onClick={checkThreatIntelHash} disabled={!securityHash || !securityHashConsent || !threatIntelStatus.keys?.abusech || threatIntelBusy}>Hash bei abuse.ch prüfen</button>
            {threatHashReport && <div className="virus-total-result">
              <strong>MalwareBazaar: {threatHashReport.malwareBazaar?.error ? 'Fehler' : threatHashReport.malwareBazaar?.found ? 'Treffer' : threatHashReport.malwareBazaar?.skipped ? 'Nicht verbunden' : 'Kein Treffer'}</strong>
              {threatHashReport.malwareBazaar?.fileName && <span>{threatHashReport.malwareBazaar.fileName} · {threatHashReport.malwareBazaar.signature}</span>}
              {threatHashReport.malwareBazaar?.error && <span>{threatHashReport.malwareBazaar.error}</span>}
              <strong>ThreatFox: {threatHashReport.threatFox?.error ? 'Fehler' : threatHashReport.threatFox?.found ? 'Treffer' : threatHashReport.threatFox?.skipped ? 'Nicht verbunden' : 'Kein Treffer'}</strong>
              {threatHashReport.threatFox?.indicators?.map((item, index) => <span key={index}>{item.ioc} · {item.threatType} · {item.malware}</span>)}
              {threatHashReport.threatFox?.error && <span>{threatHashReport.threatFox.error}</span>}
            </div>}
          </div>

          <div className="security-tool-row">
            <strong>Link prüfen · URLhaus + Google Safe Browsing</strong>
            <input type="url" value={securityUrl} onChange={event => { setSecurityUrl(event.target.value); setUrlIntelReport(null); setUrlscanReport(null); }} placeholder="https://example.com" aria-label="URL zur Sicherheitsprüfung"/>
            <label className="security-consent">
              <input type="checkbox" checked={securityUrlConsent} onChange={event => setSecurityUrlConsent(event.target.checked)}/>
              <span>Ich stimme zu, dass die eingegebene URL an URLhaus und Google Safe Browsing gesendet wird. URLs können vertrauliche Informationen enthalten.</span>
            </label>
            <button type="button" className="secondary-button" onClick={checkThreatIntelUrl} disabled={!securityUrl.trim() || !securityUrlConsent || threatIntelBusy}>Link prüfen</button>
            {urlIntelReport && <div className="virus-total-result">
              <strong>Prüfergebnis für {urlIntelReport.url}</strong>
              <span>URLhaus: {urlIntelReport.urlhaus?.error ? 'Fehler: ' + urlIntelReport.urlhaus.error : urlIntelReport.urlhaus?.skipped ? 'API-Key fehlt' : urlIntelReport.urlhaus?.found ? 'Treffer (' + urlIntelReport.urlhaus.urlStatus + ')' : 'Kein Treffer'}</span>
              <span>Google Safe Browsing: {urlIntelReport.safeBrowsing?.error ? 'Fehler: ' + urlIntelReport.safeBrowsing.error : urlIntelReport.safeBrowsing?.skipped ? 'API-Key fehlt' : urlIntelReport.safeBrowsing?.found ? 'Gefährliche URL gemeldet' : 'Kein Treffer'}</span>
            </div>}
            <label className="security-consent">
              <input type="checkbox" checked={urlscanConsent} onChange={event => setUrlscanConsent(event.target.checked)}/>
              <span>Ich möchte diese URL zusätzlich durch urlscan.io analysieren lassen. Dabei wird eine Webseite durch einen externen Dienst aufgerufen und die Scan-Sichtbarkeit wird unten festgelegt.</span>
            </label>
            <div className="virus-total-key-row">
              <label>Scan-Sichtbarkeit
                <select value={urlscanVisibility} onChange={event => setUrlscanVisibility(event.target.value)}>
                  <option value="private">Privat (Standard)</option><option value="unlisted">Nicht gelistet</option><option value="public">Öffentlich</option>
                </select>
              </label>
              <button type="button" className="secondary-button" onClick={submitUrlscan} disabled={!securityUrl.trim() || !urlscanConsent || !threatIntelStatus.keys?.urlscan || threatIntelBusy}>urlscan starten</button>
            </div>
            {urlscanReport && <div className="virus-total-result">
              <strong>urlscan-Scan wurde eingereicht · {urlscanReport.visibility}</strong>
              {urlscanReport.resultUrl && <a href={urlscanReport.resultUrl} target="_blank" rel="noreferrer">Scan-Ergebnis öffnen <ExternalLink size={11}/></a>}
            </div>}
          </div>

          <div className="security-tool-row">
            <strong>Open-Source-Paket auf bekannte Schwachstellen prüfen · OSV.dev</strong>
            <div className="virus-total-key-row">
              <label>Ecosystem
                <select value={osvEcosystem} onChange={event => setOsvEcosystem(event.target.value)}>
                  <option value="npm">npm</option><option value="PyPI">PyPI</option><option value="Maven">Maven</option>
                  <option value="Go">Go</option><option value="crates.io">Rust / crates.io</option><option value="NuGet">NuGet</option>
                  <option value="Packagist">Packagist</option><option value="RubyGems">RubyGems</option><option value="Hex">Hex</option>
                </select>
              </label>
              <input value={osvPackageName} onChange={event => setOsvPackageName(event.target.value)} placeholder="Paketname, z. B. react" aria-label="Paketname"/>
              <input value={osvPackageVersion} onChange={event => setOsvPackageVersion(event.target.value)} placeholder="Version, z. B. 19.0.0" aria-label="Paketversion"/>
              <button type="button" className="secondary-button" onClick={checkOsvPackage} disabled={!selectedIntegrations.includes('osv') || !osvPackageName.trim() || !osvPackageVersion.trim() || threatIntelBusy}>Paket prüfen</button>
            </div>
            {osvReport && <div className="virus-total-result">
              <strong>{osvReport.count === 0 ? 'Keine bekannten Treffer für diese Paketversion' : osvReport.count + ' Schwachstelle(n) gefunden'} · {osvReport.name}@{osvReport.version}</strong>
              {osvReport.vulnerabilities?.map(vulnerability => <span key={vulnerability.id}>{vulnerability.id} · {vulnerability.summary}</span>)}
            </div>}
            <small>Es werden nur Paketname, Version und Ecosystem an OSV.dev gesendet. Der Quellcode wird nicht übertragen.</small>
          </div>

          <div className="security-tool-row">
            <strong>GitHub-Projektbewertung · OpenSSF Scorecard</strong>
            <div className="virus-total-key-row">
              <input value={scorecardRepository} onChange={event => setScorecardRepository(event.target.value)} placeholder="github.com/owner/repository" aria-label="GitHub-Repository"/>
              <button type="button" className="secondary-button" onClick={checkScorecard} disabled={!selectedIntegrations.includes('scorecard') || !scorecardRepository.trim() || threatIntelBusy}>Repository prüfen</button>
            </div>
            {scorecardReport && <div className="virus-total-result">
              <strong>{scorecardReport.found ? 'Scorecard: ' + (scorecardReport.score ?? 'keine Bewertung') + ' / 10' : 'Noch kein veröffentlichter Scorecard-Bericht'}</strong>
              {scorecardReport.checks?.slice(0, 8).map(check => <span key={check.name}>{check.name}: {check.score ?? '–'} · {check.reason}</span>)}
            </div>}
            <small>Scorecard zeigt bereits veröffentlichte Ergebnisse öffentlicher GitHub-Repositories; nicht jedes Projekt ist enthalten.</small>
          </div>
          {threatIntelBusy && <p className="model-catalog-status" role="status">Sicherheitsdienst wird abgefragt …</p>}
          {threatIntelError && <p className="virus-total-warning"><AlertTriangle size={13}/>{threatIntelError}</p>}
          <p className="settings-footnote">Wichtig: Ein „kein Treffer“-Ergebnis ist keine Sicherheitsgarantie. abuse.ch Community-APIs unterliegen Fair-Use- und Nutzungsbedingungen. Google Safe Browsing ist laut Anbieter für nicht-kommerzielle Nutzung vorgesehen. urlscan-Scans können je nach gewählter Sichtbarkeit öffentlich auffindbar sein. Vertrauliche Links nicht öffentlich scannen. Die Dienste ersetzen keinen lokalen Virenschutz.</p>
        </section>

        <section className="settings-card creator-integrations-card">
          <div className="settings-title">
            <div className="settings-icon purple"><Globe size={18}/></div>
            <div><h2>Creator-, Workflow- und KI-APIs</h2><p>Stock-Medien, Übersetzung, Publishing-Entwürfe, Entwicklerdienste und Cloud-Generierung.</p></div>
            <span className="connection online">{Object.values(integrationsStatus.credentials || {}).filter(Boolean).length} verbunden</span>
          </div>
          <div className="integration-privacy-note">
            Schlüssel werden verschlüsselt auf diesem PC gespeichert. Externe Dienste erhalten Daten nur, wenn du eine jeweilige Aktion startest.
            fal kann kostenpflichtig sein. TikTok wird nur als Entwurf hochgeladen und niemals automatisch veröffentlicht.
          </div>
          <div className="integration-auto-setup">
            <div className="integration-auto-heading">
              <div>
                <strong>Verbindungen auswählen und automatisch prüfen</strong>
                <small>Wähle nur die Dienste aus, die Tasse AI verwenden soll. Dienste ohne Schlüssel werden direkt aktiviert; bei anderen zeigt Tasse AI den nötigen Einrichtungsschritt.</small>
              </div>
              <button type="button" className="secondary-button" onClick={refreshSelectedIntegrations} disabled={integrationSetupBusy}>
                <RefreshCw size={12}/>{integrationSetupBusy ? 'Prüfe …' : 'Auswahl prüfen'}
              </button>
            </div>
            <label className="integration-auto-check">
              <input type="checkbox" checked={autoCheckIntegrations} onChange={event => setIntegrationAutoCheck(event.target.checked)}/>
              <span>Beim Start und beim Öffnen der Einstellungen automatisch nach gespeicherten Verbindungen suchen.</span>
            </label>
            <div className="integration-provider-picker">
              {INTEGRATION_PROVIDERS.map(provider => {
                const state = getIntegrationConnectionState(provider, { integrations: integrationsStatus });
                const selected = selectedIntegrations.includes(provider.id);
                return <label className={`integration-provider-choice ${selected ? 'selected' : ''}`} key={provider.id}>
                  <input type="checkbox" checked={selected} onChange={() => toggleIntegrationSelection(provider.id)}/>
                  <span className="integration-provider-copy">
                    <strong>{provider.label}<small>{provider.category}</small></strong>
                    <span>{provider.description}</span>
                    <em className={state.ready ? 'ready' : 'needs-setup'}>{state.label}</em>
                    {selected && !state.ready && provider.setupUrl && <a href={provider.setupUrl} target="_blank" rel="noreferrer" onClick={event => event.stopPropagation()}>Offizielle Einrichtung öffnen <ExternalLink size={10}/></a>}
                  </span>
                </label>;
              })}
            </div>
            {integrationSetupSummary && <p className="integration-success" role="status">{integrationSetupSummary}</p>}
            {selectedIntegrations.some(id => ['fal','deepl','pexels'].includes(id)) && <p className="integration-privacy-note">Kostenpflichtige Konten und API-Guthaben müssen vom Kontoinhaber freigegeben werden. Tasse AI startet keine kostenpflichtige Generierung automatisch.</p>}
            <p className="integration-muted">Wichtig: Ein API-Key gehört zum Anbieter-Konto und kann nicht lokal von Tasse AI erfunden werden. Automatisch funktioniert nur, was ein Anbieter ohne Schlüssel freigibt oder nach einer offiziellen Anmeldung/Autorisierung ausstellt. Tasse AI fragt nie nach Passwörtern und umgeht keine Freigaben.</p>
          </div>
          <div className="integration-key-grid">
            {[
              ['pexels', 'Pexels API-Key', 'Stock-Fotos und B-Roll-Videos'],
              ['deepl', 'DeepL API-Key', 'Untertitel und Texte übersetzen'],
              ['notion', 'Notion Integration-Token', 'Notizen und Clip-Pläne speichern'],
              ['discord', 'Discord Webhook-URL', 'Nachrichten gezielt an einen Server senden'],
              ['huggingface', 'Hugging Face Token (optional)', 'Private und erweiterte Modellinformationen'],
              ['tiktokAccessToken', 'TikTok User Access Token', 'Video als Entwurf in die TikTok-Inbox'],
              ['fal', 'fal API-Key', 'Cloud-Bilder und KI-Videos generieren'],
              ['github', 'GitHub Token (optional)', 'Auch private Workflow-Runs lesen'],
            ].map(([provider, label, description]) => <div className="integration-key-card" key={provider}>
              <label>
                <strong>{label}</strong>
                <small>{description}</small>
                <input type="password" autoComplete="off" value={integrationKeys[provider]} onChange={event => setIntegrationKeys(current => ({ ...current, [provider]: event.target.value }))} placeholder="Schlüssel einfügen" aria-label={label}/>
              </label>
              <div className="integration-key-actions">
                <span className={integrationsStatus.credentials?.[provider] ? 'connection online' : 'connection offline'}>{integrationsStatus.credentials?.[provider] ? 'Gespeichert' : 'Nicht verbunden'}</span>
                <button type="button" className="secondary-button" onClick={() => saveIntegrationKey(provider)} disabled={!integrationKeys[provider]?.trim() || !integrationsStatus.secureStorageAvailable || integrationBusy !== ''}>{integrationBusy === 'key:' + provider ? 'Speichere …' : 'Speichern'}</button>
                {integrationsStatus.credentials?.[provider] && <button type="button" className="quiet-button" onClick={() => removeIntegrationKey(provider)} disabled={integrationBusy !== ''}>Entfernen</button>}
              </div>
            </div>)}
            <div className="integration-key-card">
              <strong>Twitch Developer-App</strong>
              <small>Client-ID und Client-Secret für VOD- und Clip-Suche.</small>
              <input type="password" autoComplete="off" value={integrationKeys.twitchClientId} onChange={event => setIntegrationKeys(current => ({ ...current, twitchClientId: event.target.value }))} placeholder="Twitch Client-ID" aria-label="Twitch Client-ID"/>
              <input type="password" autoComplete="off" value={integrationKeys.twitchClientSecret} onChange={event => setIntegrationKeys(current => ({ ...current, twitchClientSecret: event.target.value }))} placeholder="Twitch Client-Secret" aria-label="Twitch Client-Secret"/>
              <div className="integration-key-actions">
                <span className={integrationsStatus.credentials?.twitchClientId && integrationsStatus.credentials?.twitchClientSecret ? 'connection online' : 'connection offline'}>{integrationsStatus.credentials?.twitchClientId && integrationsStatus.credentials?.twitchClientSecret ? 'Twitch verbunden' : 'Nicht verbunden'}</span>
                <button type="button" className="secondary-button" onClick={async () => { await saveIntegrationKey('twitchClientId'); await saveIntegrationKey('twitchClientSecret'); }} disabled={!integrationKeys.twitchClientId.trim() || !integrationKeys.twitchClientSecret.trim() || !integrationsStatus.secureStorageAvailable || integrationBusy !== ''}>Beide speichern</button>
              </div>
            </div>
          </div>
          {!integrationsStatus.secureStorageAvailable && <p className="virus-total-warning"><AlertTriangle size={13}/> Sichere Schlüsselverschlüsselung ist nicht verfügbar. API-Schlüssel werden nicht gespeichert.</p>}
          <div className="integration-tools-grid">
            <div className="integration-tool-card">
              <h3><Search size={14}/> Pexels – Fotos und B-Roll suchen</h3>
              <div className="integration-inline-controls">
                <input value={pexelsQuery} onChange={event => setPexelsQuery(event.target.value)} placeholder="z. B. gaming setup, city night" aria-label="Pexels-Suchbegriff"/>
                <select value={pexelsType} onChange={event => setPexelsType(event.target.value)}><option value="photos">Fotos</option><option value="videos">Videos</option></select>
                <button type="button" className="secondary-button" onClick={searchPexels} disabled={!selectedIntegrations.includes('pexels') || !pexelsQuery.trim() || !integrationsStatus.credentials?.pexels || integrationBusy !== ''}>Suchen</button>
              </div>
              {pexelsResults && <div className="integration-result-list">
                {pexelsResults.items.map(item => <a className="integration-media-result" key={item.id} href={item.pageUrl} target="_blank" rel="noreferrer">
                  <img src={item.previewUrl} alt={item.alt || item.photographer || 'Pexels-Medium'}/>
                  <span>{pexelsResults.type === 'photos' ? 'Foto' : 'Video'} · {item.photographer || item.userName || 'Pexels-Creator'}</span>
                </a>)}
                {!pexelsResults.items.length && <small>Keine Treffer gefunden.</small>}
              </div>}
              <small>Stock-Medien kostenlos gemäß Pexels-Richtlinien. Fotografen nennen und Pexels gut sichtbar verlinken: <a href="https://www.pexels.com/" target="_blank" rel="noreferrer">Photos provided by Pexels</a>.</small>
            </div>

            <div className="integration-tool-card">
              <h3><Languages size={14}/> DeepL – Texte und Untertitel übersetzen</h3>
              <textarea rows={3} value={deeplText} onChange={event => setDeeplText(event.target.value)} placeholder="Text oder Untertitel zum Übersetzen …"/>
              <div className="integration-inline-controls">
                <select value={deeplTarget} onChange={event => setDeeplTarget(event.target.value)}><option value="DE">Deutsch</option><option value="EN">Englisch</option><option value="NL">Niederländisch</option><option value="FR">Französisch</option><option value="ES">Spanisch</option><option value="IT">Italienisch</option><option value="PL">Polnisch</option><option value="TR">Türkisch</option></select>
                <button type="button" className="secondary-button" onClick={translateWithDeepL} disabled={!selectedIntegrations.includes('deepl') || !deeplText.trim() || !integrationsStatus.credentials?.deepl || integrationBusy !== ''}>Übersetzen</button>
              </div>
              {deeplResult && <pre className="integration-output">{deeplResult}</pre>}
            </div>

            <div className="integration-tool-card">
              <h3><Send size={14}/> Discord – Nachricht senden</h3>
              <textarea rows={3} value={discordMessage} onChange={event => setDiscordMessage(event.target.value)} maxLength={1900} placeholder="Nachricht für deinen Discord-Webhook …"/>
              <button type="button" className="secondary-button" onClick={sendDiscord} disabled={!selectedIntegrations.includes('discord') || !discordMessage.trim() || !integrationsStatus.credentials?.discord || integrationBusy !== ''}>Jetzt an Discord senden</button>
              <small>Die Nachricht wird nur nach Klick an die gespeicherte Webhook-Adresse gesendet.</small>
            </div>

            <div className="integration-tool-card">
              <h3><BookOpen size={14}/> Notion – Notiz oder Clip-Plan erstellen</h3>
              <input value={notionTitle} onChange={event => setNotionTitle(event.target.value)} placeholder="Seitentitel" aria-label="Notion-Seitentitel"/>
              <textarea rows={3} value={notionMarkdown} onChange={event => setNotionMarkdown(event.target.value)} placeholder="Markdown-Inhalt, Stichpunkte oder Clip-Plan …"/>
              <button type="button" className="secondary-button" onClick={createNotion} disabled={!selectedIntegrations.includes('notion') || !notionMarkdown.trim() || !integrationsStatus.credentials?.notion || integrationBusy !== ''}>Notion-Seite erstellen</button>
              {notionResult?.url && <a href={notionResult.url} target="_blank" rel="noreferrer">Neue Notion-Seite öffnen <ExternalLink size={11}/></a>}
            </div>

            <div className="integration-tool-card">
              <h3><Search size={14}/> Hugging Face – Modelle entdecken</h3>
              <div className="integration-inline-controls">
                <input value={hfQuery} onChange={event => setHfQuery(event.target.value)} placeholder="z. B. image-to-video, coding" aria-label="Hugging-Face-Suche"/>
                <button type="button" className="secondary-button" onClick={searchHuggingFace} disabled={!selectedIntegrations.includes('huggingface') || !hfQuery.trim() || integrationBusy !== ''}>Modelle suchen</button>
              </div>
              <div className="integration-result-list">
                {hfResults.map(item => <a className="integration-text-result" key={item.id} href={item.url} target="_blank" rel="noreferrer">
                  <strong>{item.id}</strong><span>{item.pipelineTag || 'Task nicht angegeben'} · {item.downloads.toLocaleString('de-DE')} Downloads · {item.likes.toLocaleString('de-DE')} Likes</span>
                </a>)}
                {!hfResults.length && <small>Öffentliche Modelle lassen sich ohne Token suchen; ein Token erweitert den Zugriff.</small>}
              </div>
            </div>

            <div className="integration-tool-card">
              <h3><Video size={14}/> Twitch – VODs und Clips finden</h3>
              <div className="integration-inline-controls">
                <input value={twitchLogin} onChange={event => setTwitchLogin(event.target.value)} placeholder="Twitch-Kanalname" aria-label="Twitch-Kanalname"/>
                <button type="button" className="secondary-button" onClick={searchTwitch} disabled={!selectedIntegrations.includes('twitch') || !twitchLogin.trim() || !integrationsStatus.credentials?.twitchClientId || !integrationsStatus.credentials?.twitchClientSecret || integrationBusy !== ''}>Suchen</button>
              </div>
              {twitchResults && <div className="integration-result-list">
                <strong>{twitchResults.broadcaster.displayName}</strong>
                {twitchResults.videos.map(item => <a className="integration-text-result" key={item.id} href={item.url} target="_blank" rel="noreferrer"><strong>VOD: {item.title}</strong><span>{item.duration} · {item.viewCount.toLocaleString('de-DE')} Aufrufe</span></a>)}
                {twitchResults.clips.map(item => <a className="integration-text-result" key={item.id} href={item.url} target="_blank" rel="noreferrer"><strong>Clip: {item.title}</strong><span>{item.duration}s · {item.viewCount.toLocaleString('de-DE')} Aufrufe</span></a>)}
              </div>}
            </div>

            <div className="integration-tool-card">
              <h3><Github size={14}/> GitHub Actions – Builds überprüfen</h3>
              <div className="integration-inline-controls">
                <input value={githubRepository} onChange={event => setGithubRepository(event.target.value)} placeholder="owner/repository" aria-label="GitHub-Repository"/>
                <button type="button" className="secondary-button" onClick={loadGithubRuns} disabled={!selectedIntegrations.includes('github') || !githubRepository.trim() || integrationBusy !== ''}>Runs laden</button>
              </div>
              <div className="integration-result-list">
                {githubRuns.map(run => <a className="integration-text-result" key={run.id} href={run.url} target="_blank" rel="noreferrer">
                  <strong>{run.name} · {run.conclusion || run.status}</strong><span>{run.branch} · {run.createdAt ? new Date(run.createdAt).toLocaleString('de-DE') : 'Datum unbekannt'} · {run.commit}</span>
                </a>)}
              </div>
            </div>

            <div className="integration-tool-card">
              <h3><UploadCloud size={14}/> TikTok – Video als Entwurf hochladen</h3>
              <p>Der Upload geht nur in deine TikTok-Inbox. Du öffnest TikTok anschließend selbst und entscheidest dort, ob du den Entwurf veröffentlichst.</p>
              <label className="integration-consent">
                <input type="checkbox" checked={tiktokUploadConsent} onChange={event => setTiktokUploadConsent(event.target.checked)}/>
                <span>Ich bestätige, dass ich dieses Video an TikTok senden möchte.</span>
              </label>
              <button type="button" className="secondary-button" onClick={uploadTikTokDraft} disabled={!selectedIntegrations.includes('tiktok') || !tiktokUploadConsent || !integrationsStatus.credentials?.tiktokAccessToken || integrationBusy !== ''}>Video auswählen und als Entwurf hochladen</button>
              {tiktokResult?.uploaded && <small>{tiktokResult.message} Upload-ID: {tiktokResult.publishId}</small>}
            </div>
          </div>
          {integrationBusy && <p className="model-catalog-status" role="status">Integration läuft …</p>}
          {integrationError && <p className="virus-total-warning"><AlertTriangle size={13}/>{integrationError}</p>}
          {integrationNotice && <p className="integration-success" role="status">{integrationNotice}</p>}
          <p className="settings-footnote">Jeder Dienst hat eigene Limits und Nutzungsbedingungen. TikTok benötigt eine registrierte Entwickler-App, eine freigegebene video.upload-Berechtigung und einen vom Nutzer autorisierten Token. Twitch benötigt Client-ID und Secret. Notion-Seiten werden in deinem privaten Workspace erstellt. API-Schlüssel nicht in Chats oder öffentliche Repositories kopieren.</p>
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
            <input value={modelQuery} onChange={event => setModelQuery(event.target.value)} placeholder="Ollama-Modelle suchen · z. B. Coding, Qwen, Vision …" aria-label="Modellkatalog durchsuchen"/>
            <span>{filteredCatalog.length} Treffer</span>
          </div>
          <div className="model-catalog-controls">
            <label><span>Einsatzzweck</span><select value={modelCategory} onChange={event => setModelCategory(event.target.value)}>
              <option value="all">Alle Bereiche</option>
              <option value="coding">Coding</option>
              <option value="reasoning">Reasoning</option>
              <option value="vision">Bildverständnis</option>
              <option value="embedding">Semantische Suche</option>
              <option value="tools">Agenten & Tools</option>
              <option value="chat">Allround-Chat</option>
            </select></label>
            <label><span>Sortieren</span><select value={modelSort} onChange={event => setModelSort(event.target.value)}>
              <option value="popular">Beliebtheit · Downloads</option>
              <option value="size-small">Größe / Parameter · klein zuerst</option>
              <option value="size-large">Größe / Parameter · groß zuerst</option>
              <option value="speed">Gemessene Geschwindigkeit</option>
              <option value="name">Name A–Z</option>
            </select></label>
            <button type="button" className="quiet-button" onClick={() => setCatalogRefreshNonce(value => value + 1)} disabled={catalogLoading}><RefreshCw size={12}/>{catalogLoading ? 'Suche …' : 'Katalog aktualisieren'}</button>
          </div>
          <div className="model-catalog-status" role="status">{catalogLoading ? 'Suche im offiziellen Ollama-Katalog …' : catalogStatus}</div>
          <div className="model-catalog">
            {filteredCatalog.map(model => {
              const isInstalled = installed.includes(model.name);
              const measuredSpeed = Number(benchmarkHistory[model.name]?.outputTokensPerSecond);
              const parameterSize = modelParameterBillions(model);
              const categories = modelCategories(model);
              return <article className={`model-option ${model.tier === 'ultra' ? 'model-option-ultra' : model.tier === 'large' ? 'model-option-large' : ''}`} key={model.name}>
                <div className="model-info">
                  <div className="model-name">{model.title} {model.recommended && <span className="installed"><CheckCircle2 size={12}/> Startmodell</span>} {isInstalled && <span className="installed"><CheckCircle2 size={12}/> Installiert</span>}</div>
                  <p>{model.purpose}</p>
                  <small>{model.name} · {model.size}{parameterSize ? ' · ca. ' + parameterSize.toLocaleString('de-DE', { maximumFractionDigits: 2 }) + 'B Parameter' : ''}</small>
                  <div className="model-card-meta">
                    {categories.map(category => <span key={category}>{category === 'vision' ? 'Bild' : category === 'embedding' ? 'Embeddings' : category === 'reasoning' ? 'Reasoning' : category === 'tools' ? 'Tools' : category === 'coding' ? 'Coding' : 'Chat'}</span>)}
                    {model.downloads && <span>{model.downloads} Downloads</span>}
                    {model.updated && <span>Update: {model.updated}</span>}
                    {Number.isFinite(measuredSpeed) && measuredSpeed > 0 && <strong>{measuredSpeed.toLocaleString('de-DE', { maximumFractionDigits: 1 })} Tokens/s</strong>}
                  </div>
                </div>
                <div className="model-option-actions">
                  {isInstalled && <button className="quiet-button" onClick={() => runInferenceBenchmark(model.name)} disabled={benchmarkBusy || upgradeBusy || Boolean(pulling)}><Cpu size={12}/>{benchmarkHistory[model.name] ? 'Tempo erneut messen' : 'Tempo messen'}</button>}
                  {isInstalled
                    ? <button className="quiet-button" onClick={() => removeModel(model.name)} disabled={busyDelete === model.name || installed.length <= 1 || upgradeBusy}><Trash2 size={12}/> {busyDelete === model.name ? 'Lösche …' : 'Entfernen'}</button>
                    : <button className="approve-button" onClick={() => downloadModel(model.name)} disabled={!health?.ok || Boolean(pulling) || importing || upgradeBusy}><Download size={12}/> Herunterladen</button>}
                </div>
              </article>;
            })}
            {!filteredCatalog.length && <div className="model-catalog-empty">Keine Modelle für diese Suche gefunden. Probiere einen anderen Begriff oder setze die Filter zurück.</div>}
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

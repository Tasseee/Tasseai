export const QUALITY_CHAT_MODEL = 'qwen3.8:27b-q8_0';
export const FAST_CHAT_MODEL = 'qwen3.8:27b';

const CHAT_MODEL_MEMORY_GIB = [
  [/^qwen3-coder-next(?::|$)/i, 52],
  [/^qwen3\.8:27b-q8_0$/i, 30],
  [/^(?:qwen3-coder:30b|qwen2\.5-coder:32b)$/i, 20],
  [/^qwen3\.8(?::27b|:latest)$/i, 18.5],
  [/^qwen3\.6:(?:27b|35b)$/i, 20],
  [/^qwen2\.5-coder:14b$/i, 9.5],
  [/^qwen3:14b$/i, 9.5],
  [/^deepseek-coder-v2:16b$/i, 10],
  [/^mistral-nemo:12b$/i, 7.5],
  [/^(?:qwen2\.5-coder:7b|starcoder2:7b)$/i, 5],
  [/^deepseek-coder:6\.7b$/i, 4.7],
  [/^deepseek-r1:8b$/i, 5.5],
  [/^deepseek-r1:7b$/i, 4.8],
  [/^qwen3:8b$/i, 5.5],
  [/^dolphin3(?::(?:8b|latest))?$/i, 5.5],
  [/^llama3\.1:8b$/i, 5],
  [/^qwen2\.5-coder:3b$/i, 2.2],
  [/^starcoder2:3b$/i, 2],
  [/^qwen3:4b$/i, 2.8],
  [/^gemma3:4b$/i, 3.5],
  [/^llama3\.2:3b$/i, 2.5],
  [/^qwen3:1\.7b$/i, 1.3],
];

const FAST_FALLBACK_PRIORITY = [
  FAST_CHAT_MODEL, 'qwen3:14b', 'qwen3:8b', 'deepseek-r1:8b',
  'qwen3:4b', 'llama3.2:3b', 'qwen3:1.7b', 'qwen2.5-coder:3b',
];

function finiteNonNegative(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function finitePositive(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

/**
 * Approximate runtime memory for common local model tags (GiB).
 * Values are deliberately conservative estimates, not exact Ollama measurements.
 */
export function estimateModelMemoryGiB(model) {
  const name = String(model || '').trim();
  if (!name) return null;
  const entry = CHAT_MODEL_MEMORY_GIB.find(([pattern]) => pattern.test(name));
  return entry ? entry[1] : null;
}

/**
 * Derive a conservative memory budget from current free RAM and VRAM.
 * The safety factors leave room for the OS, context cache and non-model work.
 */
export function estimateAvailableModelMemoryGiB(hardware) {
  if (!hardware || typeof hardware !== 'object') return null;
  const ramFree = finiteNonNegative(hardware.ramFreeGiB)
    ?? (finitePositive(hardware.ramGiB) ? hardware.ramGiB * 0.7 : null);
  const gpus = Array.isArray(hardware.gpus) ? hardware.gpus : [];
  const gpuFreeValues = gpus
    .map(gpu => finiteNonNegative(gpu?.vramFreeGiB) ?? (finitePositive(gpu?.vramGiB) ? gpu.vramGiB * 0.8 : null))
    .filter(value => value !== null);
  const gpuFree = gpuFreeValues.reduce((sum, value) => sum + value, 0);
  if (ramFree === null && gpuFreeValues.length === 0) return null;
  return Math.max(0, (ramFree || 0) * 0.72 + gpuFree * 0.82);
}

function firstAvailable(models, priority) {
  return priority.find(name => models.includes(name)) || '';
}

export function chooseWithinMemoryBudget(models, priority, hardware) {
  const available = Array.isArray(models) ? models : [];
  if (!available.length) return '';
  const budget = estimateAvailableModelMemoryGiB(hardware);
  if (budget === null) return firstAvailable(available, priority) || available[0];
  const known = available
    .map(name => ({ name, memory: estimateModelMemoryGiB(name) }))
    .filter(item => item.memory !== null);
  const fitting = known.filter(item => item.memory * 1.2 <= budget).map(item => item.name);
  if (fitting.length) return firstAvailable(fitting, priority) || fitting[0];
  const unknown = available.filter(name => estimateModelMemoryGiB(name) === null);
  if (unknown.length) return firstAvailable(unknown, priority) || unknown[0];
  return known.sort((a, b) => a.memory - b.memory)[0]?.name || '';
}

export function resolveChatInference({
  profile = 'balanced',
  selectedModel = '',
  installedModels = [],
  hasImages = false,
  preferQuality = false,
  contextLength = 4096,
  hardware = null,
} = {}) {
  const performanceProfile = profile === 'speed' ? 'speed' : 'balanced';
  const installed = [...new Set(Array.isArray(installedModels) ? installedModels : [])];
  const budget = estimateAvailableModelMemoryGiB(hardware);
  const selectedMemory = estimateModelMemoryGiB(selectedModel);
  const hasQ4Alternative = selectedModel === QUALITY_CHAT_MODEL && installed.includes(FAST_CHAT_MODEL);
  const selectedIsTooLarge = budget !== null && selectedMemory !== null && selectedMemory * 1.2 > budget;
  let model = selectedModel;
  let modelReason = '';

  if (performanceProfile === 'speed' && !hasImages && !preferQuality) {
    if (hasQ4Alternative) {
      const q4Memory = estimateModelMemoryGiB(FAST_CHAT_MODEL);
      if (budget === null || q4Memory === null || q4Memory * 1.2 <= budget) {
        model = FAST_CHAT_MODEL;
        modelReason = 'Schnellprofil nutzt die sparsamere Q4-Variante.';
      }
    }
    if (model === selectedModel && selectedIsTooLarge) {
      model = chooseWithinMemoryBudget(installed, FAST_FALLBACK_PRIORITY, hardware) || selectedModel;
      if (model !== selectedModel) modelReason = 'Das ausgewählte Modell ist für den freien Speicher zu groß; ein kleineres installiertes Modell wird verwendet.';
    }
  }

  const configuredContext = Number(contextLength);
  const safeContext = Number.isFinite(configuredContext)
    ? Math.max(4096, Math.min(262144, Math.floor(configuredContext)))
    : 4096;
  const recommendedContext = finitePositive(hardware?.suggestedContext);
  const speedContext = Math.min(safeContext, 8192, recommendedContext || 8192);
  return {
    profile: performanceProfile,
    model,
    contextLength: performanceProfile === 'speed' ? speedContext : safeContext,
    switchedToQ4: model === FAST_CHAT_MODEL && selectedModel === QUALITY_CHAT_MODEL,
    contextLimited: performanceProfile === 'speed' && speedContext < safeContext,
    modelReason,
    memoryBudgetGiB: budget,
  };
}

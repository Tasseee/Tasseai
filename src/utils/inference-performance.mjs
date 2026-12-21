export const QUALITY_CHAT_MODEL = 'qwen3.8:27b-q8_0';
export const FAST_CHAT_MODEL = 'qwen3.8:27b';

export function resolveChatInference({
  profile = 'balanced',
  selectedModel = '',
  installedModels = [],
  hasImages = false,
  preferQuality = false,
  contextLength = 4096,
} = {}) {
  const performanceProfile = profile === 'speed' ? 'speed' : 'balanced';
  const installed = new Set(Array.isArray(installedModels) ? installedModels : []);
  const switchedToQ4 = performanceProfile === 'speed'
    && !hasImages
    && !preferQuality
    && selectedModel === QUALITY_CHAT_MODEL
    && installed.has(FAST_CHAT_MODEL);
  const configuredContext = Number(contextLength);
  const safeContext = Number.isFinite(configuredContext)
    ? Math.max(4096, Math.min(262144, Math.floor(configuredContext)))
    : 4096;
  return {
    profile: performanceProfile,
    model: switchedToQ4 ? FAST_CHAT_MODEL : selectedModel,
    contextLength: performanceProfile === 'speed' ? Math.min(safeContext, 8192) : safeContext,
    switchedToQ4,
    contextLimited: performanceProfile === 'speed' && safeContext > 8192,
  };
}

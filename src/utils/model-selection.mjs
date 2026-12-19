export const DEFAULT_CHAT_MODEL = 'qwen3:4b';

const CHAT_MODEL_PRIORITY = [
  'qwen3:8b',
  'qwen3:14b',
  'qwen3:4b',
  'qwen3:1.7b',
  'deepseek-r1:8b',
  'deepseek-r1:7b',
  'gemma3:4b',
  'llama3.2:3b',
  'llama3.1:8b',
];

const CODING_MODEL_PRIORITY = [
  'qwen3:8b',
  'qwen3:14b',
  'qwen3:4b',
  'qwen3:1.7b',
  'qwen2.5-coder:7b',
  'qwen2.5-coder:3b',
  'deepseek-coder-v2:16b',
  'deepseek-coder:6.7b',
  'starcoder2:7b',
  'starcoder2:3b',
];

function cleanInstalledModels(installed) {
  return Array.isArray(installed)
    ? [...new Set(installed.filter(name => typeof name === 'string' && name.trim()).map(name => name.trim()))]
    : [];
}

function firstAvailable(models, preference) {
  return preference.find(name => models.includes(name)) || '';
}

function isUsableLocalModel(name) {
  return !/(?:vision|(?:^|[-_.])vl(?:[-_.:]|$)|vl:|llava|moondream|bakllava|embed|rerank|clip)/i.test(name);
}

export function chooseChatModel(installed, preferred = '') {
  const models = cleanInstalledModels(installed);
  if (preferred && models.includes(preferred)) return preferred;
  const preferredModel = firstAvailable(models, CHAT_MODEL_PRIORITY);
  if (preferredModel) return preferredModel;
  return models.find(name => isUsableLocalModel(name) && /^(?:qwen|deepseek-r1|gemma|llama|mistral|phi)/i.test(name))
    || models.find(isUsableLocalModel)
    || '';
}

export function chooseAgentModel(selection, installed) {
  if (selection && selection !== 'auto') return selection;
  const models = cleanInstalledModels(installed);
  const preferredModel = firstAvailable(models, CODING_MODEL_PRIORITY);
  if (preferredModel) return preferredModel;
  return models.find(name => isUsableLocalModel(name) && /(?:coder|starcoder|code|qwen3)/i.test(name))
    || models.find(isUsableLocalModel)
    || '';
}

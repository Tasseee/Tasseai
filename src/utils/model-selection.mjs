export const DEFAULT_CHAT_MODEL = 'qwen3.8:27b-q8_0';
const CHAT_MODEL_PRIORITY = ['qwen3.8:27b-q8_0','qwen3.8:27b','qwen3.8:latest','qwen3.6:27b','qwen3.6:35b','qwen3:14b','qwen3:8b','qwen3:4b','qwen3:1.7b','deepseek-r1:8b','deepseek-r1:7b','gemma3:4b','llama3.2:3b','llama3.1:8b'];
const CODING_MODEL_PRIORITY = ['qwen3-coder-next:latest','qwen3-coder:30b','qwen3.8:27b-q8_0','qwen3.8:27b','qwen3.8:latest','qwen3.6:27b','qwen3.6:35b','qwen2.5-coder:32b','qwen2.5-coder:14b','qwen2.5-coder:7b','deepseek-coder-v2:16b','deepseek-coder:6.7b','starcoder2:15b','starcoder2:7b','qwen3:14b','qwen3:8b','qwen3:4b','qwen2.5-coder:3b','starcoder2:3b'];
function cleanInstalledModels(installed) {
  return Array.isArray(installed) ? [...new Set(installed.filter(name => typeof name === 'string' && name.trim()).map(name => name.trim()))] : [];
}
function firstAvailable(models, preference) { return preference.find(name => models.includes(name)) || ''; }
function isUsableLocalModel(name) { return !/(?:cloud|vision|(?:^|[-_.])vl(?:[-_.:]|$)|vl:|llava|moondream|bakllava|embed|rerank|clip)/i.test(name); }
export function chooseChatModel(installed, preferred = '') {
  const models = cleanInstalledModels(installed);
  if (preferred && models.includes(preferred)) return preferred;
  return firstAvailable(models, CHAT_MODEL_PRIORITY) || models.find(name => isUsableLocalModel(name) && /^(?:qwen|deepseek-r1|gemma|llama|mistral|phi)/i.test(name)) || models.find(isUsableLocalModel) || '';
}
export function chooseAgentModel(selection, installed) {
  const models = cleanInstalledModels(installed);
  if (selection && selection !== 'auto') return models.includes(selection) && isUsableLocalModel(selection) ? selection : '';
  return firstAvailable(models.filter(isUsableLocalModel), CODING_MODEL_PRIORITY) || models.find(name => isUsableLocalModel(name) && /(?:coder|starcoder|code|qwen3)/i.test(name)) || models.find(isUsableLocalModel) || '';
}

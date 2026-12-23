import { chooseWithinMemoryBudget } from './inference-performance.mjs';

export const DEFAULT_CHAT_MODEL = 'qwen3.8:27b-q8_0';
const CHAT_MODEL_PRIORITY = ['qwen3.8:27b-q8_0','qwen3.8:27b','qwen3.8:latest','qwen3.6:27b','qwen3.6:35b','qwen3:14b','qwen3:8b','qwen3:4b','qwen3:1.7b','deepseek-r1:8b','deepseek-r1:7b','gemma3:4b','llama3.2:3b','llama3.1:8b'];
const CODING_MODEL_PRIORITY = ['qwen3-coder-next:latest','qwen3-coder:30b','qwen3.8:27b-q8_0','qwen3.8:27b','qwen3.8:latest','qwen3.6:27b','qwen3.6:35b','qwen2.5-coder:32b','qwen2.5-coder:14b','qwen2.5-coder:7b','deepseek-coder-v2:16b','deepseek-coder:6.7b','starcoder2:15b','starcoder2:7b','qwen3:14b','qwen3:8b','qwen3:4b','qwen2.5-coder:3b','starcoder2:3b'];

function cleanInstalledModels(installed) {
  return Array.isArray(installed) ? [...new Set(installed.filter(name => typeof name === 'string' && name.trim()).map(name => name.trim()))] : [];
}
function firstAvailable(models, preference) { return preference.find(name => models.includes(name)) || ''; }
function isUsableLocalModel(name) { return !/(?:cloud|vision|(?:^|[-_.])vl(?:[-_.:]|$)|vl:|llava|moondream|bakllava|embed|rerank|clip)/i.test(name); }

export function chooseChatModel(installed, preferred = '', hardware = null) {
  const models = cleanInstalledModels(installed).filter(isUsableLocalModel);
  if (preferred && models.includes(preferred)) return preferred;
  return chooseWithinMemoryBudget(models, CHAT_MODEL_PRIORITY, hardware)
    || firstAvailable(models, CHAT_MODEL_PRIORITY)
    || models.find(name => /^(?:qwen|deepseek-r1|gemma|llama|mistral|phi)/i.test(name))
    || models[0]
    || '';
}

export function chooseAgentModel(selection, installed, hardware = null) {
  const models = cleanInstalledModels(installed).filter(isUsableLocalModel);
  if (selection && selection !== 'auto') return models.includes(selection) ? selection : '';
  return chooseWithinMemoryBudget(models, CODING_MODEL_PRIORITY, hardware)
    || firstAvailable(models, CODING_MODEL_PRIORITY)
    || models.find(name => /(?:coder|starcoder|code|qwen3)/i.test(name))
    || models[0]
    || '';
}

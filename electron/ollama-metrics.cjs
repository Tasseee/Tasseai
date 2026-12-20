'use strict';

const FIELDS = Object.freeze({
  promptTokens: 'prompt_eval_count',
  outputTokens: 'eval_count',
  promptDurationNs: 'prompt_eval_duration',
  outputDurationNs: 'eval_duration',
  loadDurationNs: 'load_duration',
  totalDurationNs: 'total_duration',
});

function createOllamaUsage() {
  return {
    promptTokens: 0,
    outputTokens: 0,
    promptDurationNs: 0,
    outputDurationNs: 0,
    loadDurationNs: 0,
    totalDurationNs: 0,
    rounds: 0,
  };
}

function addOllamaRoundUsage(target, item) {
  if (!target || !item || typeof item !== 'object' || item.done !== true) return false;
  let found = false;
  for (const [key, source] of Object.entries(FIELDS)) {
    const value = Number(item[source]);
    if (Number.isFinite(value) && value >= 0) {
      target[key] += Math.min(Number.MAX_SAFE_INTEGER - target[key], Math.floor(value));
      found = true;
    }
  }
  if (found) target.rounds += 1;
  return found;
}

function finalizeOllamaUsage(total) {
  if (!total || !total.rounds) return null;
  const perSecond = (tokens, durationNs) => durationNs > 0
    ? Math.round((tokens / (durationNs / 1e9)) * 10) / 10
    : null;
  return {
    source: 'ollama',
    promptTokens: total.promptTokens,
    outputTokens: total.outputTokens,
    promptDurationNs: total.promptDurationNs,
    outputDurationNs: total.outputDurationNs,
    loadDurationNs: total.loadDurationNs,
    totalDurationNs: total.totalDurationNs,
    rounds: total.rounds,
    promptTokensPerSecond: perSecond(total.promptTokens, total.promptDurationNs),
    outputTokensPerSecond: perSecond(total.outputTokens, total.outputDurationNs),
  };
}

module.exports = { createOllamaUsage, addOllamaRoundUsage, finalizeOllamaUsage };

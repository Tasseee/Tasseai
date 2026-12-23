'use strict';

const OLLAMA_SEARCH_URL = 'https://ollama.com/search';
const CACHE_TTL_MS = 90000;
const REQUEST_TIMEOUT_MS = 12000;
const MAX_RESULTS = 40;
const searchCache = new Map();

function decodeHtml(value) {
  return String(value || '')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_match, code) => {
      const point = Number(code);
      return Number.isInteger(point) && point >= 0 && point <= 0x10ffff ? String.fromCodePoint(point) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_match, code) => {
      const point = Number.parseInt(code, 16);
      return Number.isInteger(point) && point >= 0 && point <= 0x10ffff ? String.fromCodePoint(point) : '';
    });
}

function cleanText(value) {
  return decodeHtml(String(value || '')
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function firstGroup(pattern, input) {
  const match = pattern.exec(input);
  return match && match[1] ? cleanText(match[1]) : '';
}

function parseMetricCount(value) {
  const compact = String(value || '').trim().toUpperCase().replace(/,/g, '');
  const match = compact.match(/^(\d+(?:\.\d+)?)\s*([KMB])?$/);
  if (!match) return 0;
  const number = Number(match[1]);
  const multiplier = match[2] === 'K' ? 1000 : match[2] === 'M' ? 1000000 : match[2] === 'B' ? 1000000000 : 1;
  return Number.isFinite(number) ? number * multiplier : 0;
}

function parseParameterBillions(text) {
  const matches = [...String(text || '').matchAll(/(?:^|[^a-z0-9])(\d+(?:\.\d+)?)\s*([bm])(?:$|[^a-z])/gi)];
  const values = matches.map(match => {
    const number = Number(match[1]);
    return match[2].toLowerCase() === 'm' ? number / 1000 : number;
  }).filter(value => Number.isFinite(value) && value > 0 && value <= 10000);
  return values.length ? Math.max(...values) : null;
}

function inferCapabilities(modelName, summary, visibleText) {
  const text = [modelName, summary, visibleText].join(' ').toLowerCase();
  const categories = [];
  if (/\b(code|coding|coder|programming|software development|starcoder)\b/.test(text)) categories.push('coding');
  if (/\b(vision|visual|image|multimodal|llava|qwen3-vl|gemma3)\b/.test(text)) categories.push('vision');
  if (/\b(embedding|embed)\b/.test(text)) categories.push('embedding');
  if (/\b(thinking|reasoning|reasoner|deepseek-r1)\b/.test(text)) categories.push('reasoning');
  if (/\b(tools|tool[- ]calling|agent|agents|function calling)\b/.test(text)) categories.push('tools');
  if (!categories.length || (!categories.includes('embedding') && /\b(general purpose|general-purpose|all[- ]round|chat|assistant)\b/.test(text))) {
    categories.push('chat');
  }
  return [...new Set(categories)];
}

function parseSearchCard(card) {
  const hrefMatch = card.match(/<a\b[^>]*href=["'](\/library\/[^"']+)["']/i)
    || card.match(/href=["'](\/library\/[^"']+)["']/i);
  if (!hrefMatch) return null;
  const href = decodeHtml(hrefMatch[1]).split(/[?#]/)[0].replace(/[\r\n]/g, '');
  const pathName = href.slice('/library/'.length);
  // Ollama allows user namespaces in its library, but the local runtime only
  // accepts registry model names without a namespace. Ignore unsupported names.
  if (!pathName || pathName.includes('/') || !/^[a-zA-Z0-9._:-]{1,120}$/.test(pathName) || /cloud/i.test(pathName)) return null;

  const title = firstGroup(/<span\b[^>]*(?:x-test-search-response-title|x-test-model-name)[^>]*>([\s\S]*?)<\/span>/i, card)
    || firstGroup(/<h[1-4]\b[^>]*>([\s\S]*?)<\/h[1-4]>/i, card)
    || pathName;
  const model = title.split(/\s+/)[0] || pathName;
  if (!/^[a-zA-Z0-9._:-]{1,120}$/.test(model) || /cloud/i.test(model)) return null;

  const summary = firstGroup(/<p\b[^>]*>([\s\S]*?)<\/p>/i, card);
  const downloads = firstGroup(/<span\b[^>]*x-test-pull-count[^>]*>([\s\S]*?)<\/span>/i, card);
  const tagCount = firstGroup(/<span\b[^>]*x-test-tag-count[^>]*>([\s\S]*?)<\/span>/i, card);
  const updated = firstGroup(/<span\b[^>]*x-test-updated[^>]*>([\s\S]*?)<\/span>/i, card);
  const visibleText = cleanText(card);
  if (/\bcloud\b/i.test(visibleText)) return null;
  const parametersB = parseParameterBillions(pathName + ' ' + visibleText);
  return {
    name: model,
    summary,
    downloads,
    downloadsValue: parseMetricCount(downloads),
    tagCount,
    updated,
    parametersB,
    categories: inferCapabilities(model, summary, visibleText),
    url: 'https://ollama.com' + href,
    source: 'ollama',
  };
}

function parseOllamaSearchResults(html) {
  if (typeof html !== 'string' || !html.trim()) return [];
  let cards = html.match(/<li\b(?=[^>]*\bx-test-model\b)[\s\S]*?<\/li>/gi) || [];
  if (!cards.length) {
    cards = html.match(/<a\b(?=[^>]*href=["']\/library\/)[\s\S]*?<\/a>/gi) || [];
  }
  const seen = new Set();
  const results = [];
  for (const card of cards) {
    const model = parseSearchCard(card);
    if (!model || seen.has(model.name)) continue;
    seen.add(model.name);
    results.push(model);
    if (results.length >= MAX_RESULTS) break;
  }
  return results;
}

async function searchOllamaModelCatalog(query = '') {
  if (typeof query !== 'string' || query.length > 100) {
    throw new Error('Die Modellsuche akzeptiert höchstens 100 Zeichen.');
  }
  const normalized = query.trim();
  const cacheKey = normalized.toLocaleLowerCase('de');
  const cached = searchCache.get(cacheKey);
  if (cached && Date.now() - cached.checkedAt < CACHE_TTL_MS) {
    return { models: cached.models.map(model => ({ ...model, categories: [...model.categories] })), cached: true, query: normalized };
  }

  const url = OLLAMA_SEARCH_URL + '?q=' + encodeURIComponent(normalized);
  let response;
  try {
    response = await fetch(url, {
      headers: { accept: 'text/html,application/xhtml+xml', 'user-agent': 'TasseAI-ModelCatalog/1.0' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    if (error?.name === 'AbortError' || error?.name === 'TimeoutError') {
      throw new Error('Die Ollama-Modellsuche hat nicht rechtzeitig geantwortet.');
    }
    throw new Error('Der offizielle Ollama-Modellkatalog ist gerade nicht erreichbar.');
  }
  if (!response.ok) throw new Error('Ollama-Modellsuche antwortet mit HTTP ' + response.status + '.');
  const html = await response.text();
  if (html.length > 8 * 1024 * 1024) throw new Error('Die Antwort des Modellkatalogs war unerwartet groß.');
  const models = parseOllamaSearchResults(html);
  searchCache.set(cacheKey, { checkedAt: Date.now(), models });
  if (searchCache.size > 40) {
    const oldestKey = searchCache.keys().next().value;
    if (oldestKey) searchCache.delete(oldestKey);
  }
  return { models: models.map(model => ({ ...model, categories: [...model.categories] })), cached: false, query: normalized };
}

function clearOllamaModelCatalogCache() {
  searchCache.clear();
}

module.exports = {
  clearOllamaModelCatalogCache,
  parseOllamaSearchResults,
  parseParameterBillions,
  searchOllamaModelCatalog,
};
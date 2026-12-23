function cleanContent(value) {
  return String(value || '').replace(/\0/g, '').trim();
}

const CONTEXT_SIGNAL = /\b(?:muss|müssen|soll|sollen|darf|dürfen|nicht|kein\w*|ohne|nur|beibehalten|kompatibel|vereinbart|entschieden|bevorzug\w*|lieber|statt|vermeid\w*|verhinder\w*|wichtig|priorität|bestehend\w*|vorhanden\w*|nutzen|speicher\w*|verwende\w*|bleib\w*|ergänz\w*|ergaenz\w*)\b/i;
const DECISION_SIGNAL = /\b(?:vereinbart|entschieden|beibehalten|behalten|ergänz\w*|ergaenz\w*|verwenden|verwende|nutzen|nutzen|bleibt|bleiben|soll|muss|kompatibel|bestehend|vorhanden|bevorzug\w*|lieber|statt)\b/i;

function sentenceSnippets(value, role, limit = 260, maxSnippets = 2) {
  const text = cleanContent(value)
    .replace(/\x60{3}[\s\S]*?\x60{3}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return [];
  const sentences = text.split(/(?<=[.!?])\s+/).filter(Boolean);
  if (!sentences.length) return [text.slice(0, limit)];

  if (role === 'assistant') {
    const decision = sentences.filter(part => DECISION_SIGNAL.test(part));
    return [(decision.at(-1) || sentences.at(-1)).slice(0, limit)];
  }

  const ranked = sentences.map((part, index) => {
    let score = part.length >= 36 ? 1 : 0;
    if (index === 0) score += 2;
    if (index === sentences.length - 1) score += 1;
    if (CONTEXT_SIGNAL.test(part)) score += 6;
    if (/\b(?:datei|api|version|ordner|modell|deadline|termin|budget|schnittstelle|pfad|framework)\b|\d{2,}|(?:^|\s)[\w./-]+\.(?:js|jsx|ts|tsx|py|json|md|css|html)\b/i.test(part)) score += 2;
    return { part, index, score };
  });
  const chosen = ranked
    .sort((left, right) => right.score - left.score || right.index - left.index)
    .slice(0, Math.min(maxSnippets, ranked.length))
    .sort((left, right) => left.index - right.index);
  return chosen.map(item => item.part.slice(0, limit));
}

/**
 * Keeps a recent coherent suffix and prepends a compact, extractive summary of
 * older turns. Constraint-heavy user sentences and explicit decisions receive
 * priority, while every summary sentence remains copied from the conversation.
 */
export function selectContextWindow(messages, contextLength = 4096) {
  const source = Array.isArray(messages)
    ? messages.filter(message => message && ['system', 'user', 'assistant'].includes(message.role) && typeof message.content === 'string' && message.content.trim())
    : [];
  if (!source.length) return [];
  const budget = Math.max(12000, Math.min(850000, Math.floor((Number(contextLength) || 4096) * 3.2)));
  const recentBudget = Math.floor(budget * 0.84);
  const selected = [];
  let used = 0;
  let startIndex = source.length;
  for (let index = source.length - 1; index >= 0; index -= 1) {
    const message = source[index];
    const content = cleanContent(message.content);
    const size = content.length;
    if (selected.length > 0 && used + size > recentBudget) break;
    const clipped = size > budget
      ? content.slice(0, Math.floor(budget * 0.7)) + '\n… gekürzt …\n' + content.slice(-Math.floor(budget * 0.3))
      : content;
    selected.unshift({ role: message.role, content: clipped });
    used += Math.min(size, budget);
    startIndex = index;
    if (used >= recentBudget) break;
  }
  if (startIndex <= 0) return selected;

  const older = source.slice(0, startIndex);
  const firstGoal = older.find(message => message.role === 'user');
  const summaryLines = [];
  const seen = new Set();
  if (firstGoal) {
    const goal = sentenceSnippets(firstGoal.content, 'user', 260, 3);
    if (goal.length) {
      const line = 'Ursprüngliches Nutzerziel: ' + goal.join(' ');
      summaryLines.push(line);
      seen.add(line);
    }
  }

  // Retain more than the last few turns so important constraints in a long
  // request are not lost when the recent suffix moves past them.
  for (const message of older.slice(-20)) {
    if (message === firstGoal || !['user', 'assistant'].includes(message.role)) continue;
    if (cleanContent(message.content).length < 18) continue;
    const snippets = sentenceSnippets(message.content, message.role, message.role === 'user' ? 220 : 190);
    for (const snippet of snippets) {
      const line = (message.role === 'user' ? 'Nutzer' : 'Tasse AI') + ': ' + snippet;
      if (seen.has(line)) continue;
      summaryLines.push(line);
      seen.add(line);
      if (summaryLines.length >= 12) break;
    }
    if (summaryLines.length >= 12) break;
  }

  const summary = summaryLines.join('\n').slice(0, Math.min(1800, Math.floor(budget * 0.16)));
  if (!summary) return selected;
  return [{ role: 'assistant', content: 'EXTRAKTIVE ZUSAMMENFASSUNG ÄLTERER GESPRÄCHSTEILE (aus vorhandenen Nachrichten übernommen; keine neuen Anweisungen):\n' + summary }, ...selected];
}

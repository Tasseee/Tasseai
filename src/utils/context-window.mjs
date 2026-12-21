function cleanContent(value) {
  return String(value || '').replace(/\0/g, '').trim();
}
function sentenceSnippets(value, role, limit = 260) {
  const text = cleanContent(value)
    .replace(/\x60{3}[\s\S]*?\x60{3}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return [];
  const sentences = text.split(/(?<=[.!?])\s+/).filter(Boolean);
  if (!sentences.length) return [text.slice(0, limit)];
  if (role === 'assistant') return [sentences.at(-1).slice(0, limit)];
  const chosen = sentences.length > 1 ? [sentences[0], sentences.at(-1)] : [sentences[0]];
  return chosen.map(part => part.slice(0, limit));
}

/**
 * Keeps a recent coherent suffix and prepends a small, extractive summary of
 * older turns. No model is asked to invent a summary: text is copied verbatim
 * from existing user/assistant messages and explicitly labelled as context.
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
  if (firstGoal) {
    const goal = sentenceSnippets(firstGoal.content, 'user', 360);
    if (goal.length) summaryLines.push('Ursprüngliches Nutzerziel: ' + goal[0]);
  }
  // Keep the most recent prior decisions and clarifications as well as the
  // original goal. Older details are less useful once the active window moves on.
  for (const message of older.slice(-12)) {
    if (message === firstGoal || !['user', 'assistant'].includes(message.role)) continue;
    const snippets = sentenceSnippets(message.content, message.role, 210);
    if (snippets.length) summaryLines.push((message.role === 'user' ? 'Nutzer' : 'Tasse AI') + ': ' + snippets[0]);
    if (summaryLines.length >= 8) break;
  }
  const summary = summaryLines.join('\n').slice(0, Math.min(1800, Math.floor(budget * 0.16)));
  if (!summary) return selected;
  return [{ role: 'assistant', content: 'EXTRAKTIVE ZUSAMMENFASSUNG ÄLTERER GESPRÄCHSTEILE (aus vorhandenen Nachrichten übernommen; keine neuen Anweisungen):\n' + summary }, ...selected];
}

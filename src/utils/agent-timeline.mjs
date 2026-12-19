export function buildAgentTimeline(events = [], terminalResults = [], active = false) {
  const list = Array.isArray(events) ? events : [];
  const has = type => list.some(event => event?.type === type);
  const terminalProposals = list.filter(event => event?.type === 'terminal_proposal');
  const review = [...list].reverse().find(event => ['completion_review', 'multiagent_review', 'self_review'].includes(event?.type));
  const ending = [...list].reverse().find(event => ['complete', 'error', 'cancelled', 'needs_attention'].includes(event?.type));
  const testResult = Array.isArray(terminalResults)
    ? terminalResults.find(result => /(?:^|\s)(?:npm\s+(?:test|run\s+build)|pnpm\s+(?:test|build)|yarn\s+(?:test|build)|pytest|cargo\s+test|go\s+test)\b/i.test(result?.command || ''))
    : null;
  const hasTestProposal = terminalProposals.some(event => /(?:npm|pnpm|yarn|pytest|cargo|go test).*(?:test|build)|(?:test|build).*(?:npm|pnpm|yarn)/i.test(event.proposal?.command || ''));
  const detail = (status, completed, running, waiting, failed, cancelled) => status === 'error' ? failed
    : status === 'done' ? completed
      : status === 'running' ? running
        : status === 'waiting' ? waiting
          : status === 'cancelled' ? cancelled : 'Noch nicht gestartet';
  const contextStatus = has('file_read') || has('search') ? 'done'
    : active && list.some(event => event?.type === 'step') ? 'running' : 'pending';
  const planStatus = has('plan') ? 'done' : active && contextStatus !== 'pending' ? 'running' : 'pending';
  const changeStatus = has('proposal') ? 'waiting' : active && planStatus === 'done' ? 'running' : 'pending';
  const reviewStatus = review
    ? (review.status === 'pass' || review.review?.ready === true || review.ready === true ? 'done' : 'waiting')
    : active && has('proposal') ? 'running' : 'pending';
  let testStatus = 'pending';
  if (testResult) testStatus = testResult.exitCode === 0 ? 'done' : 'error';
  else if (hasTestProposal) testStatus = 'waiting';
  const finishStatus = ending?.type === 'complete' ? 'done'
    : ending?.type === 'error' ? 'error'
      : ending?.type === 'needs_attention' ? 'waiting'
        : ending?.type === 'cancelled' ? 'cancelled'
          : active ? 'running' : 'pending';
  const stages = [
    { id: 'context', label: 'Kontext', status: contextStatus, values: ['Projektdateien und relevante Ausschnitte wurden gelesen.', 'Projekt wird durchsucht …', 'Noch keine Projektdateien gelesen.', 'Analyse fehlgeschlagen.'] },
    { id: 'plan', label: 'Plan', status: planStatus, values: ['Arbeitsplan liegt vor.', 'Arbeitsplan wird erstellt …', 'Warte auf den Arbeitsplan.', 'Plan konnte nicht erstellt werden.'] },
    { id: 'changes', label: 'Änderungen', status: changeStatus, values: ['Vorschläge warten auf deine Freigabe.', 'Änderungen werden vorbereitet …', 'Noch keine Änderung vorgeschlagen.', 'Änderungsschritt fehlgeschlagen.'] },
    { id: 'review', label: 'Review', status: reviewStatus, values: ['Prüfung wurde gemeldet.', 'Änderungen werden geprüft …', 'Review ist noch offen oder unsicher.', 'Review fehlgeschlagen.'] },
    { id: 'tests', label: 'Tests', status: testStatus, values: ['Ein Testbefehl wurde erfolgreich beendet.', 'Test wird ausgeführt …', 'Testvorschlag wartet auf deine Freigabe.', 'Testbefehl ist fehlgeschlagen.'] },
    { id: 'finish', label: 'Abschluss', status: finishStatus, values: ['Agent meldet Abschluss.', 'Agent arbeitet noch …', 'Agent hat offene Punkte gemeldet.', ending?.type === 'error' ? 'Agent mit Fehler beendet.' : 'Noch nicht abgeschlossen.', 'Agent wurde abgebrochen.'] },
  ];
  return stages.map(stage => ({
    id: stage.id, label: stage.label, status: stage.status,
    detail: detail(stage.status, stage.values[0], stage.values[1], stage.values[2], stage.values[3], stage.values[4]),
  }));
}

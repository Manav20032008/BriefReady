/** Turn analysis risks, open questions, and pending scope changes into alerts. */

export function collectScopeAlerts(project) {
  if (!project) return [];
  const alerts = [];

  for (const risk of project.analysis?.risks || []) {
    if (!risk?.title) continue;
    alerts.push({
      id: `risk:${risk.title}`,
      severity: risk.severity === 'high' ? 'high' : 'medium',
      title: risk.title,
      detail: risk.detail || '',
      source: 'analysis',
    });
  }

  const openQuestions = (project.clarifications || []).filter((q) => !String(q.answer || '').trim()).length;
  if (openQuestions >= 3) {
    alerts.push({
      id: 'questions:open',
      severity: 'medium',
      title: 'Unanswered scope questions',
      detail: `${openQuestions} clarification questions are still open. Signing the brief now leaves room for scope disputes.`,
      source: 'questions',
    });
  }

  for (const change of project.change_requests || []) {
    if (change.status !== 'pending' && change.status !== 'freelancer_accepted') continue;
    const waiting = change.status === 'pending' ? 'waiting on the freelancer' : 'waiting on client approval';
    alerts.push({
      id: `change:${change.id}`,
      severity: 'high',
      title: 'Open scope change',
      detail: `${change.what_changed || change.request_text || 'A change was requested'} (${waiting}). ${change.timeline_impact || ''}`.trim(),
      source: 'change',
    });
  }

  return alerts;
}

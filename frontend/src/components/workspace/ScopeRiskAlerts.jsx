import React from 'react';
import { collectScopeAlerts } from '../../lib/scopeAlerts.js';

const TONE = {
  high: 'border-bad/30 bg-bad-soft text-bad',
  medium: 'border-warn/40 bg-warn-soft text-warn',
};

export default function ScopeRiskAlerts({ project }) {
  const alerts = collectScopeAlerts(project);
  if (!alerts.length) return null;

  return (
    <section aria-label="Scope risk alerts" className="space-y-2">
      {alerts.map((alert) => (
        <div key={alert.id} role="status" className={`rounded-xl border px-4 py-3 ${TONE[alert.severity] || TONE.medium}`}>
          <p className="text-sm font-semibold">{alert.title}</p>
          {alert.detail && <p className="mt-1 text-xs leading-relaxed text-ink">{alert.detail}</p>}
        </div>
      ))}
    </section>
  );
}

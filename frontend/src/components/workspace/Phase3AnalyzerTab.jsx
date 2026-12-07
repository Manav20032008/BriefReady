import React, { useEffect, useState } from 'react';
import OriginalPane from '../OriginalPane.jsx';
import AuditPanel from '../AuditPanel.jsx';
import { PriorityBadge } from '../ui.jsx';
import { IconSparkles } from '../Icons.jsx';

function ClarityRing({ score = 0, grade = '' }) {
  const radius = 32;
  const circ = 2 * Math.PI * radius;
  const dash = circ - (Math.max(0, Math.min(100, score)) / 100) * circ;
  const strokeColor = score >= 78 ? '#BCE8D1' : score >= 48 ? '#A8D8F0' : '#A4262C';

  return (
    <div className="flex items-center gap-4">
      <div className="relative h-20 w-20 shrink-0">
        <svg viewBox="0 0 80 80" className="h-20 w-20 -rotate-90">
          <circle cx="40" cy="40" r={radius} fill="none" stroke="#E2DFF5" strokeWidth="7" />
          <circle
            cx="40"
            cy="40"
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={dash}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center text-base font-bold text-ink">{score}%</div>
      </div>
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">AI Clarity Score</p>
        <p className="text-base font-bold text-ink">{grade || 'Analyzed'}</p>
        <p className="text-xs text-muted">Evidence-verified extraction</p>
      </div>
    </div>
  );
}

export default function Phase3AnalyzerTab({
  project,
  user,
  onReanalyze,
  onSubmitAnswers,
  onGenerateBrief,
  busy,
}) {
  const [focusedId, setFocusedId] = useState(null);
  const [answers, setAnswers] = useState({});

  useEffect(() => {
    const init = {};
    for (const q of project.clarifications || []) {
      init[q.id] = q.answer || '';
    }
    setAnswers(init);
  }, [project.id, project.clarifications]);

  useEffect(() => {
    if (!focusedId) return;
    for (const prefix of ['mark-', 'row-']) {
      document.getElementById(prefix + focusedId)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [focusedId]);

  const a = project.analysis;
  const clarity = a?.clarity || { score: 0, grade: 'Pending', counts: { confirmed: 0, unclear: 0, missing: 0 } };
  const counts = clarity.counts || {};
  const qs = project.clarifications || [];
  const answeredCount = qs.filter((q) => (answers[q.id] || '').trim().length > 0).length;

  async function handleSaveAnswers(e) {
    e.preventDefault();
    await onSubmitAnswers(answers);
  }

  return (
    <div className="space-y-6">
      {/* Structify-inspired AI Analysis Header Metrics */}
      <div className="grid gap-4 rounded-xl border border-line bg-white p-5 shadow-sm lg:grid-cols-[auto_1fr_auto] lg:items-center">
        <ClarityRing score={clarity.score} grade={clarity.grade} />

        <div className="grid grid-cols-3 gap-3 sm:gap-4">
          <div className="rounded-lg border border-ok/25 bg-ok-soft/50 p-3">
            <p className="text-xs font-medium text-ok">Confirmed</p>
            <p className="mt-1 text-2xl font-bold text-ink">{counts.confirmed ?? a?.confirmed?.length ?? 0}</p>
            <p className="text-[11px] text-muted">Verbatim evidence</p>
          </div>
          <div className="rounded-lg border border-warn/25 bg-warn-soft/50 p-3">
            <p className="text-xs font-medium text-warn">Unclear</p>
            <p className="mt-1 text-2xl font-bold text-ink">{counts.unclear ?? a?.unclear?.length ?? 0}</p>
            <p className="text-[11px] text-muted">Ambiguous wording</p>
          </div>
          <div className="rounded-lg border border-bad/25 bg-bad-soft/50 p-3">
            <p className="text-xs font-medium text-bad">Missing</p>
            <p className="mt-1 text-2xl font-bold text-ink">{counts.missing ?? a?.missing?.length ?? 0}</p>
            <p className="text-[11px] text-muted">Unsettled scope</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onReanalyze}
            className="rounded-md border border-line bg-white px-3 py-2 text-xs font-semibold hover:bg-canvas disabled:opacity-50"
          >
            Re-run AI Audit
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onGenerateBrief}
            className="inline-flex items-center gap-1.5 rounded-md bg-brand px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
          >
            <IconSparkles className="h-3.5 w-3.5" />
            Generate Project Brief
          </button>
        </div>
      </div>

      {/* Interactive Clarification Questions & Answers */}
      <section className="rounded-xl border border-brand/30 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold">AI Clarification Questions ({answeredCount}/{qs.length} answered)</h3>
            <p className="text-xs text-muted">
              {user.role === 'client'
                ? 'Answer these questions so BriefReady can turn your answers into an accurate, approved Project Brief.'
                : 'Questions generated from unclear & missing items. Client answers automatically update the Project Brief.'}
            </p>
          </div>
        </div>

        {qs.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No open clarification questions for this request.</p>
        ) : (
          <form onSubmit={handleSaveAnswers} className="mt-4 space-y-3">
            {qs.map((q, idx) => (
              <div key={q.id} className="rounded-lg border border-line bg-canvas/40 p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <label htmlFor={`qa-${q.id}`} className="text-sm font-medium text-ink">
                    {idx + 1}. {q.question}
                  </label>
                  <PriorityBadge priority={q.priority} />
                </div>
                <textarea
                  id={`qa-${q.id}`}
                  rows={2}
                  value={answers[q.id] || ''}
                  onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                  placeholder={user.role === 'client' ? 'Write your answer here...' : 'Awaiting client response (or record answer from call)...'}
                  className="mt-2 w-full rounded-md border border-line bg-white px-3 py-2 text-sm"
                />
              </div>
            ))}
            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="submit"
                disabled={busy}
                className="rounded-md bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
              >
                {busy ? 'Updating Brief...' : 'Save Answers & Update Brief'}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Side-by-Side Original Message + Evidence Audit */}
      {a && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div className="lg:sticky lg:top-20 lg:self-start">
            <OriginalPane text={a.analyzed_text || project.description} analysis={a} focusedId={focusedId} onFocus={setFocusedId} />
          </div>
          <div className="rounded-xl border border-line bg-white px-5 shadow-sm">
            <AuditPanel analysis={a} focusedId={focusedId} onFocus={setFocusedId} />
          </div>
        </div>
      )}
    </div>
  );
}

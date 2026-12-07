import React, { useMemo, useState } from 'react';
import { STATUS_META, filterProjectsByTab, formatShortDate } from '../lib/platformHelpers.js';
import { IconCheckCircle, IconEye, IconFolder, IconSparkles, IconUsers } from './Icons.jsx';

export default function FreelancerDashboard({
  user,
  projects,
  onOpenProject,
  onAcceptRequest,
  onDeclineRequest,
  busyId,
}) {
  const [filter, setFilter] = useState('all');

  const stats = useMemo(() => {
    const active = projects.filter((p) => p.status === 'active').length;
    const requests = projects.filter((p) => p.status === 'requested').length;
    const clarifications = projects.filter((p) => p.status === 'clarification' || p.status === 'brief_review').length;
    const completed = projects.filter((p) => p.status === 'completed').length;
    return { active, requests, clarifications, completed };
  }, [projects]);

  const newRequests = useMemo(() => projects.filter((p) => p.status === 'requested'), [projects]);
  const visibleProjects = useMemo(() => filterProjectsByTab(projects, filter), [projects, filter]);

  const clients = useMemo(() => {
    const map = new Map();
    for (const p of projects) {
      const entry = map.get(p.client_id) || { id: p.client_id, name: p.client_name, count: 0, active: 0, lang: p.client_lang };
      entry.count += 1;
      if (p.status === 'active') entry.active += 1;
      map.set(p.client_id, entry);
    }
    return Array.from(map.values());
  }, [projects]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-muted">Welcome back, {user.name}</p>
          <h1 className="text-2xl font-bold tracking-tight">Freelancer Workspace</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'all', label: `All (${projects.length})` },
            { id: 'requests', label: `New Requests (${stats.requests})` },
            { id: 'clarifications', label: `Clarifying (${stats.clarifications})` },
            { id: 'active', label: `Active (${stats.active})` },
            { id: 'completed', label: `Completed (${stats.completed})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilter(t.id)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium border ${
                filter === t.id ? 'border-brand bg-brand font-semibold text-ink' : 'border-line bg-white text-muted hover:text-ink'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-line bg-white p-4 shadow-card">
          <p className="text-xs font-medium text-muted">Active Projects</p>
          <p className="mt-2 text-3xl font-bold text-ok-ink">{stats.active}</p>
          <p className="mt-1 text-xs text-muted">Execution & milestone tracking</p>
        </div>
        <div className="rounded-xl border border-line bg-white p-4 shadow-card">
          <p className="text-xs font-medium text-muted">New Project Requests</p>
          <p className="mt-2 text-3xl font-bold text-warn">{stats.requests}</p>
          <p className="mt-1 text-xs text-muted">Require manual acceptance first</p>
        </div>
        <div className="rounded-xl border border-line bg-white p-4 shadow-card">
          <p className="text-xs font-medium text-muted">Pending Clarifications</p>
          <p className="mt-2 text-3xl font-bold text-brand-ink">{stats.clarifications}</p>
          <p className="mt-1 text-xs text-muted">Q&A and brief sign-offs</p>
        </div>
        <div className="rounded-xl border border-line bg-white p-4 shadow-card">
          <p className="text-xs font-medium text-muted">Completed Projects</p>
          <p className="mt-2 text-3xl font-bold text-ink">{stats.completed}</p>
          <p className="mt-1 text-xs text-muted">Archived briefs & deliverables</p>
        </div>
      </div>

      {/* New Project Requests Banner Queue (Explicitly never auto-active) */}
      {newRequests.length > 0 && (
        <section className="rounded-xl border border-warn/40 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold">
                <IconSparkles className="h-4 w-4 text-warn" />
                New Project Requests ({newRequests.length})
              </h2>
              <p className="text-xs text-muted">
                AI Requirement Analysis is ready. Review and accept a request before it moves to Clarification or Execution.
              </p>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            {newRequests.map((p) => (
              <div key={p.id} className="flex flex-col justify-between gap-4 rounded-lg border border-line bg-canvas/40 p-4 lg:flex-row lg:items-center">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold">{p.title}</h3>
                    <span className="rounded-full bg-warn-soft px-2.5 py-0.5 text-xs font-semibold text-warn">
                      Awaiting Acceptance
                    </span>
                    {p.clarity?.score != null && (
                      <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-brand-ink">
                        AI Clarity: {p.clarity.score}%
                      </span>
                    )}
                  </div>
                  <p className="mt-1 line-clamp-2 text-sm text-muted">{p.description}</p>
                  <div className="mt-2 flex flex-wrap gap-4 text-xs text-muted">
                    <span>Client: <strong className="text-ink">{p.client_name}</strong></span>
                    {p.budget && <span>Budget: <strong className="text-ink">{p.budget}</strong></span>}
                    {p.expected_deadline && <span>Deadline: <strong className="text-ink">{p.expected_deadline}</strong></span>}
                    <span>Submitted: {formatShortDate(p.created_at)}</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenProject(p.id, 'analyzer')}
                    className="rounded-md border border-line bg-white px-3 py-2 text-xs font-medium hover:bg-canvas"
                  >
                    Inspect AI Audit
                  </button>
                  <button
                    type="button"
                    disabled={busyId === p.id}
                    onClick={() => onAcceptRequest(p.id)}
                    className="rounded-md bg-ok px-3.5 py-2 text-xs font-semibold text-ok-ink hover:bg-ok-dark disabled:opacity-50"
                  >
                    {busyId === p.id ? 'Updating...' : 'Accept Request'}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === p.id}
                    onClick={() => onDeclineRequest(p.id)}
                    className="rounded-md border border-bad/40 bg-white px-3 py-2 text-xs font-medium text-bad hover:bg-bad-soft disabled:opacity-50"
                  >
                    Decline
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Projects Grid + Client Directory */}
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <IconFolder className="h-4 w-4 text-brand-ink" />
            Projects ({visibleProjects.length})
          </h2>

          {visibleProjects.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line bg-white p-8 text-center text-sm text-muted">
              No projects match this filter yet.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {visibleProjects.map((p) => {
                const st = STATUS_META[p.status] || { label: p.status, tone: 'bg-canvas text-ink' };
                const pct = p.progress?.percent ?? 0;
                return (
                  <article key={p.id} className="flex flex-col justify-between rounded-xl border border-line bg-white p-5 shadow-sm transition hover:border-brand/50">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-base font-semibold leading-snug">{p.title}</h3>
                        <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${st.tone}`}>
                          {st.label}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-muted">
                        Client: <strong className="text-ink">{p.client_name}</strong>
                        {p.budget ? ` · ${p.budget}` : ''}
                        {p.expected_deadline ? ` · Due ${p.expected_deadline}` : ''}
                      </p>
                      <p className="mt-2 line-clamp-2 text-sm text-muted">{p.description}</p>

                      {p.status === 'active' || p.status === 'completed' ? (
                        <div className="mt-4">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-muted">
                              Task Progress ({p.progress?.completed_tasks || 0}/{p.progress?.total_tasks || 0} tasks)
                            </span>
                            <span className="font-bold text-ink">{pct}%</span>
                          </div>
                          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-canvas">
                            <div className="h-full rounded-full bg-sky transition-all" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      ) : (
                        <div className="mt-4 flex flex-wrap gap-2 text-xs">
                          {p.clarity?.score != null && (
                            <span className="rounded bg-brand-soft px-2 py-0.5 font-medium text-brand-ink">
                              Clarity {p.clarity.score}%
                            </span>
                          )}
                          {p.open_questions_count > 0 && (
                            <span className="rounded bg-warn-soft px-2 py-0.5 font-medium text-warn">
                              {p.open_questions_count} open question{p.open_questions_count === 1 ? '' : 's'}
                            </span>
                          )}
                          {p.latest_brief && (
                            <span className="rounded bg-canvas px-2 py-0.5 font-medium text-muted">
                              Brief v{p.latest_brief.version}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                      <div className="flex items-center gap-2">
                        {p.latest_preview && (
                          <button
                            type="button"
                            onClick={() => onOpenProject(p.id, 'preview')}
                            className="inline-flex items-center gap-1 rounded-md border border-line px-2.5 py-1 text-xs font-medium hover:bg-canvas"
                          >
                            <IconEye className="h-3.5 w-3.5 text-brand-ink" />
                            Preview v{p.latest_preview.version_number}
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenProject(p.id)}
                        className="inline-flex items-center gap-1 rounded-md bg-brand px-3 py-1.5 text-xs font-semibold text-ink hover:bg-brand-dark"
                      >
                        Open Workspace →
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Client List Sidebar Card */}
        <aside className="space-y-4">
          <div className="rounded-xl border border-line bg-white p-5 shadow-card">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <IconUsers className="h-4 w-4 text-brand-ink" />
              Clients ({clients.length})
            </h2>
            <ul className="mt-3 divide-y divide-line">
              {clients.map((c) => (
                <li key={c.id} className="flex items-center justify-between py-2.5 text-sm">
                  <div>
                    <p className="font-medium">{c.name}</p>
                    <p className="text-xs text-muted">
                      {c.count} project{c.count === 1 ? '' : 's'} · {c.active} active
                    </p>
                  </div>
                  <span className="rounded bg-canvas px-2 py-0.5 text-[11px] font-medium uppercase text-muted">
                    {c.lang || 'en'}
                  </span>
                </li>
              ))}
              {clients.length === 0 && <li className="py-4 text-xs text-muted">No clients yet.</li>}
            </ul>
          </div>

          <div className="rounded-xl border border-line bg-white p-5 shadow-sm">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <IconCheckCircle className="h-4 w-4 text-ok-ink" />
              BriefReady Principle
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">
              Every project moves sequentially: <strong>Client Request</strong> → <strong>AI Analysis & Clarifications</strong> →{' '}
              <strong>Dual Brief Approval</strong> → <strong>Milestones & Progress</strong> → <strong>Live Preview</strong> → <strong>Delivery</strong>.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}

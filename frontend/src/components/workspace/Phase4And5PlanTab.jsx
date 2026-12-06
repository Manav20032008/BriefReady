import React, { useState } from 'react';
import { formatShortDate } from '../../lib/platformHelpers.js';
import { IconCheckCircle, IconPlus, IconSparkles } from '../Icons.jsx';

function TaskDonut({ total, completed, inProgress, pending }) {
  const safeTotal = Math.max(1, total);
  const cDeg = (completed / safeTotal) * 360;
  const iDeg = (inProgress / safeTotal) * 360;
  const bg = total === 0
    ? '#E2E8F0'
    : `conic-gradient(#0B6E5B 0deg ${cDeg}deg, #2B4FA8 ${cDeg}deg ${cDeg + iDeg}deg, #CBD5E1 ${cDeg + iDeg}deg 360deg)`;

  return (
    <div className="flex items-center gap-4">
      <div className="relative h-20 w-20 shrink-0 rounded-full" style={{ background: bg }}>
        <div className="absolute inset-2.5 flex flex-col items-center justify-center rounded-full bg-white">
          <span className="text-lg font-bold leading-none text-ink">{total}</span>
          <span className="text-[10px] text-muted">Tasks</span>
        </div>
      </div>
      <div className="space-y-1 text-xs">
        <p className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-ok" /> Completed: <strong>{completed}</strong></p>
        <p className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-brand" /> In Progress: <strong>{inProgress}</strong></p>
        <p className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-slate-300" /> Pending: <strong>{pending}</strong></p>
      </div>
    </div>
  );
}

const TASK_STATUS_BADGE = {
  pending: 'bg-slate-100 text-muted border-line',
  in_progress: 'bg-brand-soft text-brand border-brand/30',
  completed: 'bg-ok-soft text-ok border-ok/30',
};

export default function Phase4And5PlanTab({
  project,
  user,
  onStartProject,
  onCreateMilestone,
  onDeleteMilestone,
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
  onPublishUpdate,
  busy,
}) {
  const [msTitle, setMsTitle] = useState('');
  const [msDesc, setMsDesc] = useState('');
  const [newTaskFor, setNewTaskFor] = useState('');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskWeight, setNewTaskWeight] = useState(2);
  const [updateSummary, setUpdateSummary] = useState('');

  const isFreelancer = user.role === 'freelancer';
  const latestBrief = (project.briefs || [])[0];
  const canStart = isFreelancer && project.status !== 'active' && project.status !== 'completed' && (!latestBrief || latestBrief.both_approved);
  const waitingApproval = project.status !== 'active' && project.status !== 'completed' && latestBrief && !latestBrief.both_approved;

  const prog = project.progress || { total_tasks: 0, completed_tasks: 0, in_progress_tasks: 0, pending_tasks: 0, percent: 0, total_weight: 0, completed_weight: 0 };
  const milestones = project.milestones || [];
  const updates = project.progress_updates || [];

  async function handleAddMilestone(e) {
    e.preventDefault();
    if (!msTitle.trim()) return;
    await onCreateMilestone({ title: msTitle.trim(), description: msDesc.trim() });
    setMsTitle('');
    setMsDesc('');
  }

  async function handleAddTask(e, milestoneId) {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    await onCreateTask({ milestone_id: milestoneId, title: newTaskTitle.trim(), weight: Number(newTaskWeight) || 1 });
    setNewTaskTitle('');
    setNewTaskFor('');
  }

  async function handlePublishUpdate(e) {
    e.preventDefault();
    if (!updateSummary.trim()) return;
    await onPublishUpdate(updateSummary.trim());
    setUpdateSummary('');
  }

  return (
    <div className="space-y-6">
      {/* Phase 4 Start Project Callout */}
      {project.status !== 'active' && project.status !== 'completed' && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-brand/30 bg-brand-soft/40 p-5">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-ink">
              <IconSparkles className="h-4 w-4 text-brand" />
              Phase 4: Project Kickoff & AI Milestone Plan
            </h2>
            <p className="mt-1 text-xs text-muted">
              {waitingApproval
                ? 'Both Freelancer and Client must approve the latest Project Brief in the Brief tab before starting execution.'
                : 'Brief is approved! Start the project to notify the client and auto-generate editable milestones & tasks.'}
            </p>
          </div>
          {canStart && (
            <button
              type="button"
              disabled={busy}
              onClick={onStartProject}
              className="rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark disabled:opacity-50"
            >
              {busy ? 'Generating Plan...' : 'Start Project & Notify Client'}
            </button>
          )}
        </div>
      )}

      {/* Phase 5 Eyris-style Progress Summary Cards */}
      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-line bg-white p-5 shadow-sm">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Overall Tasks</h3>
          <div className="mt-3">
            <TaskDonut
              total={prog.total_tasks}
              completed={prog.completed_tasks}
              inProgress={prog.in_progress_tasks}
              pending={prog.pending_tasks}
            />
          </div>
        </div>

        <div className="rounded-xl border border-line bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Calculated Completion</h3>
            <span className="rounded bg-ok-soft px-2 py-0.5 text-[10px] font-semibold text-ok">Weighted Auto-%</span>
          </div>
          <p className="mt-2 text-4xl font-bold text-ink">{prog.percent}%</p>
          <div className="mt-3 h-3 overflow-hidden rounded-full bg-canvas">
            <div className="h-full rounded-full bg-ok transition-all" style={{ width: `${prog.percent}%` }} />
          </div>
          <p className="mt-2 text-[11px] text-muted">
            Computed strictly from completed task weights ({prog.completed_weight}/{prog.total_weight} pts) — never manually overridden.
          </p>
        </div>

        <div className="rounded-xl border border-line bg-white p-5 shadow-sm">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Milestone Timeline</h3>
          <p className="mt-2 text-2xl font-bold text-ink">{milestones.length} Milestones</p>
          <div className="mt-3 space-y-1.5">
            {milestones.slice(0, 4).map((m) => (
              <div key={m.id} className="flex items-center gap-2 text-xs">
                <span className="w-24 truncate font-medium text-ink">{m.title}</span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-canvas">
                  <div className="h-full rounded-full bg-brand" style={{ width: `${m.progress?.percent || 0}%` }} />
                </div>
                <span className="w-8 text-right font-semibold text-muted">{m.progress?.percent || 0}%</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Milestones & Editable Tasks */}
      <div className="grid gap-6 lg:grid-cols-[1.35fr_0.65fr]">
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold">Milestones & Tasks</h3>
            <span className="text-xs text-muted">
              {isFreelancer ? 'Update task status to recalculate live project progress' : 'Live transparent view of all project tasks'}
            </span>
          </div>

          {milestones.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line bg-white p-8 text-center text-sm text-muted">
              No milestones created yet. Start the project above or add a milestone below.
            </div>
          ) : (
            milestones.map((m, idx) => (
              <div key={m.id} className="rounded-xl border border-line bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-line pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="grid h-6 w-6 place-items-center rounded-full bg-brand-soft text-xs font-bold text-brand">
                        {idx + 1}
                      </span>
                      <h4 className="text-base font-semibold">{m.title}</h4>
                      <span className="rounded-full bg-canvas px-2 py-0.5 text-xs font-semibold text-ink">
                        {m.progress?.percent || 0}%
                      </span>
                    </div>
                    {m.description && <p className="mt-1 text-xs text-muted">{m.description}</p>}
                  </div>
                  {isFreelancer && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setNewTaskFor(newTaskFor === m.id ? '' : m.id)}
                        className="inline-flex items-center gap-1 rounded border border-line px-2.5 py-1 text-xs font-medium hover:bg-canvas"
                      >
                        <IconPlus className="h-3 w-3" /> Add Task
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteMilestone(m.id)}
                        className="rounded px-2 py-1 text-xs text-bad hover:bg-bad-soft"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>

                <ul className="mt-3 divide-y divide-line">
                  {(m.tasks || []).map((t) => (
                    <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <IconCheckCircle className={`h-4 w-4 shrink-0 ${t.status === 'completed' ? 'text-ok' : t.status === 'in_progress' ? 'text-brand' : 'text-slate-300'}`} />
                        <span className={`truncate ${t.status === 'completed' ? 'line-through text-muted' : 'font-medium text-ink'}`}>
                          {t.title}
                        </span>
                        <span className="shrink-0 rounded bg-canvas px-1.5 py-0.5 text-[10px] font-semibold text-muted">
                          wt {t.weight}x
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        {isFreelancer ? (
                          <>
                            <select
                              aria-label={`Status for ${t.title}`}
                              value={t.status}
                              disabled={busy}
                              onChange={(e) => onUpdateTask(t.id, { status: e.target.value })}
                              className={`rounded-md border px-2 py-1 text-xs font-semibold ${TASK_STATUS_BADGE[t.status]}`}
                            >
                              <option value="pending">Pending</option>
                              <option value="in_progress">In Progress</option>
                              <option value="completed">Completed</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => onDeleteTask(t.id)}
                              className="text-xs text-muted hover:text-bad"
                              title="Delete task"
                            >
                              ✕
                            </button>
                          </>
                        ) : (
                          <span className={`rounded-md border px-2.5 py-0.5 text-xs font-semibold capitalize ${TASK_STATUS_BADGE[t.status]}`}>
                            {t.status.replace('_', ' ')}
                          </span>
                        )}
                      </div>
                    </li>
                  ))}
                  {(!m.tasks || m.tasks.length === 0) && (
                    <li className="py-3 text-xs text-muted">No tasks in this milestone yet.</li>
                  )}
                </ul>

                {isFreelancer && newTaskFor === m.id && (
                  <form onSubmit={(e) => handleAddTask(e, m.id)} className="mt-3 flex flex-wrap gap-2 rounded-lg bg-canvas/60 p-2.5">
                    <input
                      value={newTaskTitle}
                      onChange={(e) => setNewTaskTitle(e.target.value)}
                      placeholder="New task title..."
                      className="flex-1 rounded border border-line bg-white px-2.5 py-1.5 text-xs"
                    />
                    <select
                      value={newTaskWeight}
                      onChange={(e) => setNewTaskWeight(e.target.value)}
                      className="rounded border border-line bg-white px-2 py-1.5 text-xs"
                    >
                      <option value={1}>Weight 1x</option>
                      <option value={2}>Weight 2x</option>
                      <option value={3}>Weight 3x</option>
                    </select>
                    <button type="submit" disabled={busy} className="rounded bg-brand px-3 py-1.5 text-xs font-semibold text-white">
                      Save Task
                    </button>
                  </form>
                )}
              </div>
            ))
          )}

          {isFreelancer && (
            <form onSubmit={handleAddMilestone} className="rounded-xl border border-dashed border-line bg-white p-4">
              <p className="text-xs font-semibold text-muted">Add Custom Milestone</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <input
                  value={msTitle}
                  onChange={(e) => setMsTitle(e.target.value)}
                  placeholder="Milestone name (e.g., SEO & Launch)"
                  className="flex-1 rounded-md border border-line px-3 py-1.5 text-sm"
                />
                <input
                  value={msDesc}
                  onChange={(e) => setMsDesc(e.target.value)}
                  placeholder="Short description (optional)"
                  className="flex-1 rounded-md border border-line px-3 py-1.5 text-sm"
                />
                <button type="submit" disabled={busy || !msTitle.trim()} className="rounded-md bg-brand px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50">
                  + Add Milestone
                </button>
              </div>
            </form>
          )}
        </section>

        {/* Timestamped Progress Updates Timeline */}
        <aside className="space-y-4">
          {isFreelancer && (
            <form onSubmit={handlePublishUpdate} className="rounded-xl border border-line bg-white p-4 shadow-sm space-y-3">
              <h3 className="text-sm font-bold">Publish Progress Update</h3>
              <p className="text-xs text-muted">
                Captures a timestamped snapshot of completed, in-progress, and pending tasks at {prog.percent}%.
              </p>
              <textarea
                rows={3}
                value={updateSummary}
                onChange={(e) => setUpdateSummary(e.target.value)}
                placeholder="Day 4: Cart functionality completed. Working on Stripe checkout next."
                className="w-full rounded-md border border-line p-2.5 text-sm"
              />
              <button
                type="submit"
                disabled={busy || updateSummary.trim().length < 3}
                className="w-full rounded-md bg-brand px-3 py-2 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
              >
                Publish Timestamped Update ({prog.percent}%)
              </button>
            </form>
          )}

          <div className="rounded-xl border border-line bg-white p-4 shadow-sm">
            <h3 className="text-sm font-bold">Progress Update History</h3>
            <ol className="mt-3 space-y-4 border-l-2 border-brand/30 pl-4">
              {updates.map((u) => (
                <li key={u.id} className="relative text-xs">
                  <span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full bg-brand" />
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-ink">{formatShortDate(u.created_at)}</span>
                    <span className="rounded-full bg-ok-soft px-2 py-0.5 font-bold text-ok">{u.computed_progress}%</span>
                  </div>
                  <p className="mt-1 text-sm text-ink">{u.summary}</p>
                  {u.task_snapshot?.completed?.length > 0 && (
                    <p className="mt-1 text-[11px] text-ok">
                      Completed: {u.task_snapshot.completed.slice(0, 3).join(', ')}
                      {u.task_snapshot.completed.length > 3 ? ` +${u.task_snapshot.completed.length - 3} more` : ''}
                    </p>
                  )}
                </li>
              ))}
              {updates.length === 0 && <li className="text-xs text-muted">No updates published yet.</li>}
            </ol>
          </div>
        </aside>
      </div>
    </div>
  );
}

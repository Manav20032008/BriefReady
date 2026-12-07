import React, { useEffect, useState } from 'react';
import { BRIEF_SECTIONS, exportStructuredBriefMarkdown, formatShortDate } from '../../lib/platformHelpers.js';
import { openBriefPrint } from '../../lib/printBrief.js';
import { CopyButton } from '../ui.jsx';
import { IconCheckCircle, IconFileText, IconGitBranch, IconSparkles } from '../Icons.jsx';

export default function Phase3BriefTab({
  project,
  user,
  onGenerateBrief,
  onUpdateBrief,
  onApproveBrief,
  onStartProject,
  onSubmitChange,
  onRespondChange,
  busy,
}) {
  const briefs = project.briefs || [];
  const [selectedId, setSelectedId] = useState(briefs[0]?.id || '');
  const [draftSections, setDraftSections] = useState({});
  const [editing, setEditing] = useState(false);
  const [changeText, setChangeText] = useState('');

  useEffect(() => {
    if (briefs.length && !briefs.some((b) => b.id === selectedId)) {
      setSelectedId(briefs[0].id);
    } else if (briefs.length && selectedId === '' ) {
      setSelectedId(briefs[0].id);
    }
  }, [briefs, selectedId]);

  const activeBrief = briefs.find((b) => b.id === selectedId) || briefs[0] || null;
  const isLatest = activeBrief && briefs[0] && activeBrief.id === briefs[0].id;

  useEffect(() => {
    if (activeBrief) {
      setDraftSections(activeBrief.sections || {});
      setEditing(false);
    }
  }, [activeBrief?.id, activeBrief?.version]);

  async function saveEdits() {
    if (!activeBrief) return;
    await onUpdateBrief(activeBrief.id, draftSections);
    setEditing(false);
  }

  async function handleChangeSubmit(e) {
    e.preventDefault();
    if (!changeText.trim()) return;
    await onSubmitChange(changeText.trim());
    setChangeText('');
  }

  const userApproved = activeBrief
    ? user.role === 'freelancer'
      ? activeBrief.freelancer_approved
      : activeBrief.client_approved
    : false;

  return (
    <div className="space-y-6">
      {/* Header & Version History */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-white p-5 shadow-sm">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <IconFileText className="h-5 w-5 text-brand" />
            Structured Project Brief
          </h2>
          <p className="text-xs text-muted">
            Synthesized from client request and verified Q&A. Both parties must approve before execution starts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {briefs.length > 0 && (
            <select
              aria-label="Brief version"
              value={activeBrief?.id || ''}
              onChange={(e) => setSelectedId(e.target.value)}
              className="rounded-md border border-line bg-white px-3 py-1.5 text-xs font-semibold"
            >
              {briefs.map((b) => (
                <option key={b.id} value={b.id}>
                  Version v{b.version} ({b.both_approved ? 'Approved' : 'Draft'})
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={onGenerateBrief}
            className="inline-flex items-center gap-1.5 rounded-md border border-line bg-white px-3 py-1.5 text-xs font-semibold hover:bg-canvas disabled:opacity-50"
          >
            <IconSparkles className="h-3.5 w-3.5 text-brand" />
            {briefs.length ? 'Regenerate New Version' : 'Generate Structured Brief'}
          </button>
          {activeBrief && (
            <CopyButton
              text={exportStructuredBriefMarkdown(project, activeBrief)}
              label="Copy Markdown"
              className="!py-1.5 !text-xs"
            />
          )}
          {activeBrief && (
            <button
              type="button"
              onClick={() => openBriefPrint(project, activeBrief)}
              className="rounded-md border border-line bg-white px-3 py-1.5 text-xs font-semibold hover:bg-canvas"
            >
              Print / Save PDF
            </button>
          )}
        </div>
      </div>

      {!activeBrief ? (
        <div className="rounded-xl border border-dashed border-line bg-white p-8 text-center">
          <p className="text-sm font-semibold">No Project Brief generated yet</p>
          <p className="mt-1 text-xs text-muted">Click "Generate Structured Brief" to synthesize the 8-section document from the AI analysis.</p>
          <button
            type="button"
            disabled={busy}
            onClick={onGenerateBrief}
            className="mt-4 rounded-md bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark"
          >
            Generate Brief v1
          </button>
        </div>
      ) : (
        <>
          {/* Dual Approval Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-brand/25 bg-brand-soft/40 p-4">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold ${activeBrief.freelancer_approved ? 'bg-ok text-white' : 'bg-white text-muted border border-line'}`}>
                <IconCheckCircle className="h-3.5 w-3.5" />
                Freelancer: {activeBrief.freelancer_approved ? 'Approved' : 'Pending'}
              </span>
              <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold ${activeBrief.client_approved ? 'bg-ok text-white' : 'bg-white text-muted border border-line'}`}>
                <IconCheckCircle className="h-3.5 w-3.5" />
                Client: {activeBrief.client_approved ? 'Approved' : 'Pending'}
              </span>
              <span className="text-muted">Created {formatShortDate(activeBrief.created_at)}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {user.role === 'freelancer' && isLatest && (
                editing ? (
                  <>
                    <button
                      type="button"
                      onClick={() => { setDraftSections(activeBrief.sections); setEditing(false); }}
                      className="rounded-md border border-line bg-white px-3 py-1.5 text-xs font-medium"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={saveEdits}
                      className="rounded-md bg-brand px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Save Brief Edits
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setEditing(true)}
                    className="rounded-md border border-line bg-white px-3 py-1.5 text-xs font-medium hover:bg-canvas"
                  >
                    Edit Brief
                  </button>
                )
              )}

              {isLatest && !userApproved && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onApproveBrief(activeBrief.id)}
                  className="rounded-md bg-ok px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                >
                  Approve Brief v{activeBrief.version}
                </button>
              )}

              {user.role === 'freelancer' && activeBrief.both_approved && project.status !== 'active' && project.status !== 'completed' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={onStartProject}
                  className="rounded-md bg-brand px-4 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-brand-dark disabled:opacity-50"
                >
                  Start Project & Plan Milestones →
                </button>
              )}
            </div>
          </div>

          {/* 8 Structured Sections */}
          <div className="grid gap-4 md:grid-cols-2">
            {BRIEF_SECTIONS.map((sec) => {
              const val = editing ? (draftSections[sec.key] ?? '') : (activeBrief.sections?.[sec.key] || 'To be confirmed');
              const hasTbc = val.toLowerCase().includes('to be confirmed');
              return (
                <section key={sec.key} className={`rounded-xl border bg-white p-4 shadow-sm ${hasTbc ? 'border-warn/40' : 'border-line'}`}>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-ink">{sec.label}</h3>
                    {hasTbc && (
                      <span className="rounded bg-warn-soft px-2 py-0.5 text-[10px] font-semibold text-warn">
                        Has TBC items
                      </span>
                    )}
                  </div>
                  {editing ? (
                    <textarea
                      rows={4}
                      value={val}
                      onChange={(e) => setDraftSections((s) => ({ ...s, [sec.key]: e.target.value }))}
                      className="mt-2 w-full rounded-md border border-line p-2.5 text-sm leading-relaxed"
                    />
                  ) : (
                    <pre className="mt-2 whitespace-pre-wrap font-sans text-sm leading-relaxed text-ink/90">{val}</pre>
                  )}
                </section>
              );
            })}
          </div>
        </>
      )}

      {/* Phase 8: Requirement Change Impact Detector */}
      <section className="rounded-xl border border-line bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-base font-semibold">
              <IconGitBranch className="h-4 w-4 text-brand" />
              Scope Change Impact Detector (Phase 8)
            </h3>
            <p className="text-xs text-muted">
              Requesting extra pages or features after approval? AI compares the request against Brief v{briefs[0]?.version || 1} to show work & timeline impact.
            </p>
          </div>
        </div>

        <form onSubmit={handleChangeSubmit} className="mt-4 flex flex-col gap-2 sm:flex-row">
          <input
            value={changeText}
            onChange={(e) => setChangeText(e.target.value)}
            placeholder="e.g., Add 2 extra pages for Testimonials and Blog with CMS editing"
            className="flex-1 rounded-md border border-line px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={busy || changeText.trim().length < 5}
            className="rounded-md bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
          >
            Analyze Scope Change
          </button>
        </form>

        {(project.change_requests || []).length > 0 && (
          <div className="mt-4 space-y-3">
            {project.change_requests.map((cr) => (
              <div key={cr.id} className="rounded-lg border border-line bg-canvas/40 p-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-ink">Requested by {cr.requester_name} · {formatShortDate(cr.created_at)}</p>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase ${
                    cr.status === 'approved' ? 'bg-ok text-white' :
                    cr.status === 'freelancer_rejected' ? 'bg-bad-soft text-bad' :
                    cr.status === 'freelancer_accepted' ? 'bg-brand-soft text-brand' : 'bg-warn-soft text-warn'
                  }`}>
                    {cr.status.replace('_', ' ')}
                  </span>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
                  <div className="rounded bg-white p-2.5 border border-line">
                    <p className="font-semibold text-muted">Original Requirement</p>
                    <p className="mt-1 text-ink">{cr.original_requirement}</p>
                  </div>
                  <div className="rounded bg-white p-2.5 border border-line">
                    <p className="font-semibold text-brand">New Requirement</p>
                    <p className="mt-1 text-ink">{cr.new_requirement}</p>
                  </div>
                  <div className="rounded bg-white p-2.5 border border-line">
                    <p className="font-semibold text-warn">What Changed & Timeline Impact</p>
                    <p className="mt-1 text-ink">{cr.what_changed}</p>
                    <p className="mt-1 font-semibold text-warn">{cr.timeline_impact}</p>
                  </div>
                </div>
                <p className="mt-2 text-xs text-muted">
                  <strong>Additional Work:</strong> {cr.additional_work}
                </p>

                {cr.status === 'pending' && user.role === 'freelancer' && (
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onRespondChange(cr.id, 'freelancer_accepted')}
                      className="rounded-md bg-brand px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Accept Scope Change (Send for Client Approval)
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onRespondChange(cr.id, 'freelancer_rejected')}
                      className="rounded-md border border-bad/40 px-3 py-1.5 text-xs font-semibold text-bad"
                    >
                      Reject
                    </button>
                  </div>
                )}

                {cr.status === 'freelancer_accepted' && user.role === 'client' && (
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onRespondChange(cr.id, 'approved')}
                      className="rounded-md bg-ok px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Approve Change & Create New Brief Version
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import { fetchFreelancers } from '../lib/platformApi.js';
import { LANGUAGE_OPTIONS, STATUS_META, formatShortDate } from '../lib/platformHelpers.js';
import { IconCheckCircle, IconEye, IconFileText, IconPlus, IconSparkles } from './Icons.jsx';

export default function ClientDashboard({ user, projects, onOpenProject, onCreateProject, createModalOpen, setCreateModalOpen, presetFreelancerId, onOpenTalent }) {
  const [freelancers, setFreelancers] = useState([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [expectedDeadline, setExpectedDeadline] = useState('');
  const [budget, setBudget] = useState('');
  const [refLink, setRefLink] = useState('');
  const [clientLang, setClientLang] = useState(user.preferred_lang || 'en');
  const [freelancerId, setFreelancerId] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchFreelancers()
      .then((res) => {
        const list = res.freelancers || [];
        setFreelancers(list);
        setFreelancerId((current) => presetFreelancerId || current || list[0]?.id || '');
      })
      .catch(() => {});
  }, [presetFreelancerId]);

  useEffect(() => {
    if (presetFreelancerId) setFreelancerId(presetFreelancerId);
  }, [presetFreelancerId]);

  function handleFiles(e) {
    const files = Array.from(e.target.files || []);
    const mapped = files.slice(0, 5).map((f) => ({
      name: f.name,
      size: `${Math.max(1, Math.round(f.size / 1024))} KB`,
      type: f.type || 'application/octet-stream',
    }));
    setAttachments((prev) => [...prev, ...mapped].slice(0, 5));
  }

  function fillExample() {
    setTitle('Aurora Marketplace Web App');
    setDescription(
      'I want an e-commerce website where users can register, browse products, add products to cart, make payments and track their orders.'
    );
    setExpectedDeadline('15 February 2027');
    setBudget('$2,800');
    setRefLink('https://stripe.com/docs');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const links = refLink
        .split(/[\n,]/)
        .map((s) => s.trim())
        .filter(Boolean);
      const created = await onCreateProject({
        title,
        description,
        expected_deadline: expectedDeadline,
        budget,
        reference_links: links,
        attachments,
        client_lang: clientLang,
        freelancer_id: freelancerId || undefined,
      });
      setCreateModalOpen(false);
      setTitle('');
      setDescription('');
      setExpectedDeadline('');
      setBudget('');
      setRefLink('');
      setAttachments([]);
      if (created?.id) onOpenProject(created.id, 'analyzer');
    } catch (err) {
      setError(err.message || 'Could not submit project request.');
    } finally {
      setSubmitting(false);
    }
  }

  const pendingItems = projects.filter(
    (p) =>
      p.open_questions_count > 0 ||
      (p.latest_brief && !p.latest_brief.client_approved) ||
      p.latest_preview?.status === 'pending_review'
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-muted">Client Portal · {user.company || user.name}</p>
          <h1 className="text-2xl font-bold tracking-tight">My Projects & Approvals</h1>
        </div>
        <div className="flex flex-wrap gap-2">
        {onOpenTalent && (
          <button
            type="button"
            onClick={onOpenTalent}
            className="inline-flex items-center gap-2 rounded-lg border border-line bg-white px-4 py-2.5 text-sm font-semibold hover:bg-canvas"
          >
            Find talent & reviews
          </button>
        )}
        <button
          type="button"
          onClick={() => setCreateModalOpen(true)}
          className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark"
        >
          <IconPlus className="h-4 w-4" />
          Create Project
        </button>
        </div>
      </div>

      {/* Pending Approvals Callout */}
      {pendingItems.length > 0 && (
        <section className="rounded-xl border border-brand/30 bg-white p-4 shadow-sm">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-brand">
            <IconSparkles className="h-4 w-4" />
            Action Needed From You ({pendingItems.length})
          </h2>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {pendingItems.map((p) => {
              let actionText = 'Review project updates';
              let targetTab = 'analyzer';
              if (p.open_questions_count > 0) {
                actionText = `Answer ${p.open_questions_count} AI clarification question(s)`;
                targetTab = 'analyzer';
              } else if (p.latest_brief && !p.latest_brief.client_approved) {
                actionText = `Approve Project Brief v${p.latest_brief.version}`;
                targetTab = 'brief';
              } else if (p.latest_preview?.status === 'pending_review') {
                actionText = `Review Live Preview v${p.latest_preview.version_number}`;
                targetTab = 'preview';
              }
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onOpenProject(p.id, targetTab)}
                  className="flex items-center justify-between rounded-lg border border-line bg-brand-soft/40 p-3 text-left hover:border-brand"
                >
                  <div>
                    <p className="text-sm font-semibold text-ink">{p.title}</p>
                    <p className="text-xs text-brand">{actionText}</p>
                  </div>
                  <span className="text-xs font-bold text-brand">→</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Client Active Projects Cards (AppDeck style) */}
      <section className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {projects.map((p) => {
          const st = STATUS_META[p.status] || { label: p.status, tone: 'bg-canvas text-ink' };
          const pct = p.progress?.percent ?? 0;
          return (
            <article key={p.id} className="flex flex-col justify-between rounded-xl border border-line bg-white p-5 shadow-sm">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-base font-semibold">{p.title}</h3>
                  <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${st.tone}`}>
                    {st.label}
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted">
                  Freelancer: <strong className="text-ink">{p.freelancer_name || 'Pending assignment'}</strong>
                  {p.expected_deadline ? ` · Due ${p.expected_deadline}` : ''}
                </p>

                <div className="mt-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted">Completion</span>
                    <span className="font-bold text-ink">{pct}%</span>
                  </div>
                  <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-canvas">
                    <div className="h-full rounded-full bg-sky transition-all" style={{ width: `${pct}%` }} />
                  </div>
                </div>

                {p.latest_update ? (
                  <div className="mt-3 rounded-lg bg-canvas/60 p-2.5 text-xs">
                    <p className="font-semibold text-ink">Latest update · {formatShortDate(p.latest_update.created_at)}</p>
                    <p className="mt-0.5 line-clamp-2 text-muted">{p.latest_update.summary}</p>
                  </div>
                ) : (
                  <p className="mt-3 line-clamp-2 text-xs text-muted">{p.description}</p>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                {p.latest_preview ? (
                  <button
                    type="button"
                    onClick={() => onOpenProject(p.id, 'preview')}
                    className="inline-flex items-center gap-1 rounded-md border border-line px-2.5 py-1.5 text-xs font-medium hover:bg-canvas"
                  >
                    <IconEye className="h-3.5 w-3.5 text-brand" />
                    Preview v{p.latest_preview.version_number}
                  </button>
                ) : (
                  <span className="text-[11px] text-muted">
                    {p.status === 'requested' ? 'Waiting for freelancer to accept' : 'No preview yet'}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => onOpenProject(p.id)}
                  className="rounded-md bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark"
                >
                  View Details
                </button>
              </div>
            </article>
          );
        })}

        {projects.length === 0 && (
          <div className="col-span-full rounded-xl border border-dashed border-line bg-white p-10 text-center">
            <p className="text-base font-semibold">Submit your first project request</p>
            <p className="mt-1 text-sm text-muted">
              Describe what you want in plain language. BriefReady AI will structure your requirements and keep everything transparent.
            </p>
            <button
              type="button"
              onClick={() => setCreateModalOpen(true)}
              className="mt-4 rounded-md bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark"
            >
              Create Project
            </button>
          </div>
        )}
      </section>

      {/* Create Project Modal (Phase 2) */}
      {createModalOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-ink/50 p-4" onClick={() => setCreateModalOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-prj-title"
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-line bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="create-prj-title" className="text-xl font-bold">Submit Project Requirements</h2>
                <p className="text-xs text-muted">
                  Reaches your freelancer under New Requests. AI will analyze what is confirmed, unclear, or missing.
                </p>
              </div>
              <button
                type="button"
                onClick={fillExample}
                className="rounded-full border border-brand/30 bg-brand-soft px-3 py-1 text-xs font-semibold text-brand hover:bg-brand hover:text-white"
              >
                Fill E-Commerce Example
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div>
                <label htmlFor="cp-title" className="block text-xs font-semibold text-muted">Project Title</label>
                <input
                  id="cp-title"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., NovaShop E-Commerce Website"
                  className="mt-1 w-full rounded-md border border-line px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label htmlFor="cp-desc" className="block text-xs font-semibold text-muted">Project Description (natural language)</label>
                <textarea
                  id="cp-desc"
                  required
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="I want an e-commerce website where users can register, browse products, add products to cart, make payments and track their orders."
                  className="mt-1 w-full rounded-md border border-line p-3 font-serif text-sm"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="cp-deadline" className="block text-xs font-semibold text-muted">Expected Deadline</label>
                  <input
                    id="cp-deadline"
                    value={expectedDeadline}
                    onChange={(e) => setExpectedDeadline(e.target.value)}
                    placeholder="e.g., 15 Feb 2027"
                    className="mt-1 w-full rounded-md border border-line px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="cp-budget" className="block text-xs font-semibold text-muted">Budget (optional)</label>
                  <input
                    id="cp-budget"
                    value={budget}
                    onChange={(e) => setBudget(e.target.value)}
                    placeholder="e.g., $2,500"
                    className="mt-1 w-full rounded-md border border-line px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="cp-lang" className="block text-xs font-semibold text-muted">Preferred Language</label>
                  <select
                    id="cp-lang"
                    value={clientLang}
                    onChange={(e) => setClientLang(e.target.value)}
                    className="mt-1 w-full rounded-md border border-line bg-white px-3 py-2 text-sm"
                  >
                    {LANGUAGE_OPTIONS.map((l) => (
                      <option key={l.code} value={l.code}>{l.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              {freelancers.length > 0 && (
                <div>
                  <label htmlFor="cp-fl" className="block text-xs font-semibold text-muted">Assign Freelancer</label>
                  <select
                    id="cp-fl"
                    value={freelancerId}
                    onChange={(e) => setFreelancerId(e.target.value)}
                    className="mt-1 w-full rounded-md border border-line bg-white px-3 py-2 text-sm"
                  >
                    {freelancers.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name} ({f.company || f.email})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label htmlFor="cp-refs" className="block text-xs font-semibold text-muted">Reference Links (comma or newline separated)</label>
                <input
                  id="cp-refs"
                  value={refLink}
                  onChange={(e) => setRefLink(e.target.value)}
                  placeholder="https://example-design.com, https://figma.com/file/..."
                  className="mt-1 w-full rounded-md border border-line px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label htmlFor="cp-files" className="block text-xs font-semibold text-muted">Images & Documents (optional)</label>
                <input id="cp-files" type="file" multiple onChange={handleFiles} className="mt-1 block w-full text-xs text-muted" />
                {attachments.length > 0 && (
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {attachments.map((a, idx) => (
                      <li key={idx} className="inline-flex items-center gap-1.5 rounded bg-canvas px-2.5 py-1 text-xs">
                        <IconFileText className="h-3.5 w-3.5 text-brand" />
                        {a.name} ({a.size})
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {error && (
                <div role="alert" className="rounded-md border border-bad/30 bg-bad-soft px-3 py-2 text-xs text-bad">
                  {error}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 border-t border-line pt-4">
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  className="rounded-md border border-line px-4 py-2 text-sm font-medium hover:bg-canvas"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 rounded-md bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
                >
                  <IconCheckCircle className="h-4 w-4" />
                  {submitting ? 'Submitting & Analyzing...' : 'Submit Project Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

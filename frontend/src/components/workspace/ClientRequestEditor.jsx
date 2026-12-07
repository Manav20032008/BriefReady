import React, { useEffect, useState } from 'react';
import { LANGUAGE_OPTIONS } from '../../lib/platformHelpers.js';

export default function ClientRequestEditor({ project, busy, onSave }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(project.title || '');
  const [description, setDescription] = useState(project.description || '');
  const [deadline, setDeadline] = useState(project.expected_deadline || '');
  const [budget, setBudget] = useState(project.budget || '');
  const [links, setLinks] = useState((project.reference_links || []).join('\n'));
  const [lang, setLang] = useState(project.client_lang || 'en');
  const [attachments, setAttachments] = useState(project.attachments || []);
  const [error, setError] = useState('');

  useEffect(() => {
    setTitle(project.title || '');
    setDescription(project.description || '');
    setDeadline(project.expected_deadline || '');
    setBudget(project.budget || '');
    setLinks((project.reference_links || []).join('\n'));
    setLang(project.client_lang || 'en');
    setAttachments(project.attachments || []);
  }, [project.id, project.updated_at]);

  if (project.status === 'completed' || project.status === 'declined') return null;

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    try {
      const saved = await onSave({
        title: title.trim(),
        description: description.trim(),
        expected_deadline: deadline.trim(),
        budget: budget.trim(),
        reference_links: links.split(/[\n,]/).map((s) => s.trim()).filter(Boolean),
        attachments,
        client_lang: lang,
      });
      if (!saved?.project) {
        setError('Could not save these details.');
        return;
      }
      setOpen(false);
    } catch (err) {
      setError(err.message || 'Could not save these details.');
    }
  }

  return (
    <section className="rounded-xl border border-line bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Your request details</h2>
          <p className="text-xs text-muted">
            You can change the project name, deadline, budget, description, language, links, and files until the project is closed.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold hover:bg-canvas"
        >
          {open ? 'Close editor' : 'Edit details'}
        </button>
      </div>

      {!open && (
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs font-semibold text-muted">Project name</dt>
            <dd>{project.title}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-muted">Deadline</dt>
            <dd>{project.expected_deadline || 'Not set'}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-muted">Budget</dt>
            <dd>{project.budget || 'Not set'}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-muted">Language</dt>
            <dd>{LANGUAGE_OPTIONS.find((l) => l.code === project.client_lang)?.name || project.client_lang}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-xs font-semibold text-muted">Description</dt>
            <dd className="mt-1 whitespace-pre-wrap text-sm leading-relaxed">{project.description}</dd>
          </div>
        </dl>
      )}

      {open && (
        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <label className="block text-xs font-semibold text-muted">
            Project name
            <input required minLength={3} value={title} onChange={(e) => setTitle(e.target.value)} className="mt-1 w-full rounded-lg border border-line px-3 py-2 text-sm font-normal text-ink" />
          </label>
          <label className="block text-xs font-semibold text-muted">
            Description
            <textarea required minLength={8} rows={4} value={description} onChange={(e) => setDescription(e.target.value)} className="mt-1 w-full rounded-lg border border-line px-3 py-2 text-sm font-normal text-ink" />
          </label>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block text-xs font-semibold text-muted">
              Deadline
              <input value={deadline} onChange={(e) => setDeadline(e.target.value)} placeholder="15 March 2027" className="mt-1 w-full rounded-lg border border-line px-3 py-2 text-sm font-normal text-ink" />
            </label>
            <label className="block text-xs font-semibold text-muted">
              Budget
              <input value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="$2,500" className="mt-1 w-full rounded-lg border border-line px-3 py-2 text-sm font-normal text-ink" />
            </label>
            <label className="block text-xs font-semibold text-muted">
              Language
              <select value={lang} onChange={(e) => setLang(e.target.value)} className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm font-normal text-ink">
                {LANGUAGE_OPTIONS.map((l) => (
                  <option key={l.code} value={l.code}>{l.name}</option>
                ))}
              </select>
            </label>
          </div>
          <label className="block text-xs font-semibold text-muted">
            Reference links
            <textarea rows={2} value={links} onChange={(e) => setLinks(e.target.value)} placeholder="One link per line" className="mt-1 w-full rounded-lg border border-line px-3 py-2 text-sm font-normal text-ink" />
          </label>
          <div>
            <label htmlFor="edit-files" className="block text-xs font-semibold text-muted">Add files</label>
            <input
              id="edit-files"
              type="file"
              multiple
              onChange={(e) => {
                const next = Array.from(e.target.files || []).slice(0, 5).map((f) => ({
                  name: f.name,
                  size: `${Math.max(1, Math.round(f.size / 1024))} KB`,
                  type: f.type || 'application/octet-stream',
                }));
                setAttachments((prev) => [...prev, ...next].slice(0, 5));
              }}
              className="mt-1 block w-full text-xs text-muted"
            />
            {attachments.length > 0 && (
              <ul className="mt-2 flex flex-wrap gap-2">
                {attachments.map((file, idx) => (
                  <li key={`${file.name}-${idx}`} className="inline-flex items-center gap-2 rounded bg-canvas px-2 py-1 text-xs">
                    {file.name}
                    <button type="button" onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))} className="font-semibold text-bad">
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {error && <p role="alert" className="text-sm text-bad">{error}</p>}
          <button type="submit" disabled={busy} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold hover:bg-brand-dark disabled:opacity-50">
            {busy ? 'Saving…' : 'Save changes'}
          </button>
        </form>
      )}
    </section>
  );
}

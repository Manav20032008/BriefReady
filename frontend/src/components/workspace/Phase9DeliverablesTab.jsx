import React, { useState } from 'react';
import { formatShortDate } from '../../lib/platformHelpers.js';
import { IconCheckCircle, IconPackage } from '../Icons.jsx';

export default function Phase9DeliverablesTab({
  project,
  user,
  onSubmitDeliverable,
  onReviewDeliverable,
  busy,
}) {
  const [title, setTitle] = useState('');
  const [versionLabel, setVersionLabel] = useState('v1.0');
  const [fileUrl, setFileUrl] = useState('');
  const [description, setDescription] = useState('');
  const [feedbackNotes, setFeedbackNotes] = useState({});

  const deliverables = project.deliverables || [];

  async function handleSubmit(e) {
    e.preventDefault();
    if (!title.trim() || !fileUrl.trim()) return;
    await onSubmitDeliverable({
      title: title.trim(),
      version_label: versionLabel.trim() || 'v1.0',
      file_url: fileUrl.trim(),
      description: description.trim(),
    });
    setTitle('');
    setFileUrl('');
    setDescription('');
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-line bg-white p-5 shadow-sm">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <IconPackage className="h-5 w-5 text-brand" />
          Final Deliverables & Project Sign-Off (Phase 9)
        </h2>
        <p className="mt-1 text-xs text-muted">
          Freelancer submits final assets, repository, and production handover links. Once the client approves, the project transitions to Completed while keeping the brief, updates, and preview history accessible.
        </p>
      </div>

      {user.role === 'freelancer' && project.status !== 'completed' && (
        <form onSubmit={handleSubmit} className="rounded-xl border border-brand/30 bg-white p-5 shadow-sm space-y-3">
          <h3 className="text-sm font-bold">Submit Final Deliverable</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-muted">Deliverable Title</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Production Web App + Source Repository & Deployment Guide"
                className="mt-1 w-full rounded-md border border-line px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted">Version</label>
              <input
                value={versionLabel}
                onChange={(e) => setVersionLabel(e.target.value)}
                placeholder="v1.0"
                className="mt-1 w-full rounded-md border border-line px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-muted">Deliverable / Handover URL</label>
            <input
              required
              value={fileUrl}
              onChange={(e) => setFileUrl(e.target.value)}
              placeholder="https://github.com/team/project-handover or https://drive.google.com/..."
              className="mt-1 w-full rounded-md border border-line px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-muted">Handover Notes</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Credentials setup instructions, deployed URLs, and checklist..."
              className="mt-1 w-full rounded-md border border-line p-2.5 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="rounded-md bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
          >
            Submit Deliverable for Client Approval
          </button>
        </form>
      )}

      <div className="space-y-3">
        {deliverables.map((d) => (
          <div key={d.id} className="rounded-xl border border-line bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold">{d.title}</h3>
                  <span className="rounded bg-canvas px-2 py-0.5 text-xs font-semibold">{d.version_label}</span>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase ${
                    d.status === 'approved' ? 'bg-ok text-white' :
                    d.status === 'revision_requested' ? 'bg-bad-soft text-bad' : 'bg-warn-soft text-warn'
                  }`}>
                    {d.status.replace('_', ' ')}
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted">
                  Submitted by {d.submitted_by_name} · {formatShortDate(d.created_at)}
                </p>
                {d.description && <p className="mt-2 text-sm text-ink">{d.description}</p>}
                <p className="mt-2 text-xs">
                  <strong className="text-muted">Package / URL:</strong>{' '}
                  <a href={d.file_url} target="_blank" rel="noopener noreferrer" className="font-medium text-brand hover:underline">
                    {d.file_url}
                  </a>
                </p>
                {d.feedback_note && (
                  <p className="mt-2 rounded bg-canvas p-2 text-xs text-ink">
                    <strong>Client note:</strong> {d.feedback_note}
                  </p>
                )}
              </div>

              {user.role === 'client' && d.status !== 'approved' && (
                <div className="w-full sm:w-72 space-y-2">
                  <input
                    value={feedbackNotes[d.id] || ''}
                    onChange={(e) => setFeedbackNotes((p) => ({ ...p, [d.id]: e.target.value }))}
                    placeholder="Optional approval or revision note..."
                    className="w-full rounded-md border border-line px-3 py-1.5 text-xs"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onReviewDeliverable(d.id, 'approved', feedbackNotes[d.id] || '')}
                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-md bg-ok px-3 py-2 text-xs font-semibold text-white hover:opacity-90"
                    >
                      <IconCheckCircle className="h-3.5 w-3.5" />
                      Approve & Complete
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onReviewDeliverable(d.id, 'revision_requested', feedbackNotes[d.id] || '')}
                      className="rounded-md border border-bad/40 px-3 py-2 text-xs font-semibold text-bad hover:bg-bad-soft"
                    >
                      Request Changes
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}
        {deliverables.length === 0 && (
          <div className="rounded-xl border border-dashed border-line bg-white p-8 text-center text-sm text-muted">
            No final deliverables submitted yet.
          </div>
        )}
      </div>
    </div>
  );
}

import React from 'react';

export default function DraftsDrawer({ open, drafts, onOpenDraft, onDelete, onClear, onClose }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-20 flex justify-end bg-ink/40" onClick={onClose}>
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="drafts-title"
        className="h-full w-full max-w-md overflow-y-auto bg-white p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 id="drafts-title" className="text-lg font-semibold">
            Saved drafts
          </h2>
          <button type="button" onClick={onClose} className="rounded-md px-3 py-1.5 text-sm hover:bg-canvas" autoFocus>
            Close
          </button>
        </div>
        <p className="mt-1 text-sm text-muted">Stored only in this browser on this device. Drafts include the pasted client message.</p>

        {drafts.length === 0 ? (
          <p className="mt-6 rounded-md border border-dashed border-line p-4 text-sm text-muted">Nothing saved yet. Analyze a message and your draft appears here.</p>
        ) : (
          <ul className="mt-4 divide-y divide-line rounded-md border border-line">
            {drafts.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 px-3 py-3">
                <button type="button" onClick={() => onOpenDraft(d)} className="min-w-0 flex-1 text-left">
                  <p className="truncate font-medium">{d.title || 'Untitled'}</p>
                  <p className="text-xs text-muted">{new Date(d.updatedAt).toLocaleString()}</p>
                </button>
                <button type="button" onClick={() => onDelete(d.id)} className="rounded-md px-2 py-1 text-sm text-bad hover:bg-bad-soft" aria-label={`Delete draft ${d.title || 'Untitled'}`}>
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}

        {drafts.length > 0 && (
          <button type="button" onClick={onClear} className="mt-4 rounded-md border border-bad/40 px-3 py-2 text-sm font-medium text-bad hover:bg-bad-soft">
            Delete all drafts
          </button>
        )}
      </aside>
    </div>
  );
}

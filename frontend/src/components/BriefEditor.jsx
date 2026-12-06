import React from 'react';
import { countTbc, isTbc, toMarkdown, toPlainText } from '../lib/brief.js';
import { CopyButton } from './ui.jsx';

export default function BriefEditor({ brief, title, onTitle, onField }) {
  const open = countTbc(brief);
  return (
    <div className="space-y-5 py-5">
      <div>
        <label htmlFor="brief-title" className="block text-sm font-medium">
          Project name
        </label>
        <input
          id="brief-title"
          value={title}
          onChange={(e) => onTitle(e.target.value)}
          className="mt-1 w-full rounded-md border border-line bg-white px-3 py-2"
        />
      </div>

      <p className="text-sm text-muted" role="status">
        {open === 0 ? 'Every field is filled. Copy the brief and send it for written sign-off.' : `${open} of ${brief.fields.length} fields are still "To be confirmed". Edit a field after the client answers.`}
      </p>

      <div className="space-y-4">
        {brief.fields.map((f) => {
          const tbc = isTbc(f.value);
          return (
            <div key={f.id}>
              <label htmlFor={`f-${f.id}`} className="flex items-center justify-between text-sm font-medium">
                <span>{f.label}</span>
                {f.answered ? (
                  <span className="rounded bg-ok-soft px-2 py-0.5 text-xs font-medium text-ok">From client's answer</span>
                ) : (
                  f.edited && <span className="rounded bg-brand-soft px-2 py-0.5 text-xs font-medium text-brand">Edited by you</span>
                )}
              </label>
              <textarea
                id={`f-${f.id}`}
                value={f.value}
                rows={f.value.length > 70 ? 3 : 2}
                onChange={(e) => onField(f.id, e.target.value)}
                className={`mt-1 w-full rounded-md border bg-white px-3 py-2 ${
                  tbc ? 'border-dashed border-bad/50 text-bad' : 'border-line'
                }`}
              />
              {f.hint && <p className="mt-1 text-xs text-muted">{f.hint}</p>}
            </div>
          );
        })}
      </div>

      {(brief.clarifications || []).length > 0 && (
        <section aria-labelledby="h-clar">
          <h3 id="h-clar" className="text-base font-semibold">
            Clarified by the client
          </h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
            {brief.clarifications.map((c, i) => (
              <li key={i}>
                <span className="font-serif">"{c.term}"</span>: {c.answer}
              </li>
            ))}
          </ul>
          {brief.clientNote && <p className="mt-2 text-sm text-muted">Client note: {brief.clientNote}</p>}
        </section>
      )}

      {brief.openItems.length > 0 && (
        <section aria-labelledby="h-open">
          <h3 id="h-open" className="text-base font-semibold">
            Wording to clarify
          </h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted">
            {brief.openItems.map((o, i) => (
              <li key={i}>
                <span className="font-serif text-ink">"{o.term}"</span>: {o.issue}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex flex-wrap gap-2 border-t border-line pt-4">
        <CopyButton text={toMarkdown(brief, { title })} label="Copy as Markdown" />
        <CopyButton text={toPlainText(brief, { title })} label="Copy as plain text" className="!bg-white !text-ink border border-line hover:!bg-canvas" />
      </div>
    </div>
  );
}

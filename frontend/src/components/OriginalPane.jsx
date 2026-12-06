import React, { useMemo } from 'react';
import { buildSegments, spansFromAnalysis } from '../lib/highlight.js';

export default function OriginalPane({ text, analysis, focusedId, onFocus }) {
  const segments = useMemo(() => buildSegments(text, spansFromAnalysis(analysis)), [text, analysis]);

  return (
    <section aria-labelledby="orig-title" className="rounded-lg border border-line bg-white">
      <div className="border-b border-line px-4 py-3">
        <h2 id="orig-title" className="text-base font-semibold">
          What the client wrote
        </h2>
        <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
          <span>
            <span className="rounded bg-ok-soft px-1 font-medium text-ok underline decoration-ok decoration-2 underline-offset-2">Underlined</span> = confirmed
          </span>
          <span>
            <span className="rounded bg-warn-soft px-1 font-medium text-warn underline decoration-warn decoration-wavy underline-offset-2">Wavy</span> = unclear
          </span>
        </p>
      </div>
      <p className="whitespace-pre-wrap break-words p-4 font-serif text-[17px] leading-8">
        {segments.map((s, i) => {
          if (s.kind === 'plain') return <span key={i}>{s.text}</span>;
          const confirmed = s.kind === 'confirmed';
          const active = focusedId === s.id;
          return (
            <mark
              key={i}
              id={`mark-${s.id}`}
              tabIndex={0}
              role="button"
              aria-label={`${confirmed ? 'Confirmed' : 'Unclear'}: ${s.text}`}
              onClick={() => onFocus(s.id)}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onFocus(s.id))}
              className={`cursor-pointer rounded px-0.5 ${
                confirmed
                  ? 'bg-ok-soft underline decoration-ok decoration-2 underline-offset-4'
                  : 'bg-warn-soft underline decoration-warn decoration-wavy decoration-2 underline-offset-4'
              } ${active ? 'ring-2 ring-brand' : ''}`}
            >
              {s.text}
            </mark>
          );
        })}
      </p>
    </section>
  );
}

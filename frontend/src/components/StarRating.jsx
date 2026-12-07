import React from 'react';

export function StarRow({ value = 0, size = 'h-4 w-4' }) {
  const rounded = Math.round(Number(value) || 0);
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${rounded} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <svg key={n} viewBox="0 0 20 20" className={`${size} ${n <= rounded ? 'text-[#E0A106]' : 'text-line'}`} fill="currentColor">
          <path d="M10 1.8 12.4 7l5.6.6-4.2 3.8 1.2 5.5L10 14.2 4.9 16.9l1.2-5.5L2 7.6 7.6 7 10 1.8z" />
        </svg>
      ))}
    </span>
  );
}

export function StarPicker({ value, onChange }) {
  return (
    <div className="flex items-center gap-1" role="radiogroup" aria-label="Star rating out of 5">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} star${n === 1 ? '' : 's'}`}
          onClick={() => onChange(n)}
          className={`rounded-md p-1 ${n <= value ? 'text-[#E0A106]' : 'text-line hover:text-[#E0A106]'}`}
        >
          <svg viewBox="0 0 20 20" className="h-7 w-7" fill="currentColor">
            <path d="M10 1.8 12.4 7l5.6.6-4.2 3.8 1.2 5.5L10 14.2 4.9 16.9l1.2-5.5L2 7.6 7.6 7 10 1.8z" />
          </svg>
        </button>
      ))}
      <span className="ml-2 text-sm font-semibold text-ink">{value ? `${value} / 5` : 'Pick a rating'}</span>
    </div>
  );
}

export function RatingSummary({ summary }) {
  const avg = summary?.average || 0;
  const total = summary?.total_count || 0;
  const breakdown = summary?.breakdown || {};
  return (
    <div className="grid gap-4 sm:grid-cols-[auto_1fr] sm:items-center">
      <div>
        <p className="text-4xl font-bold tracking-tight text-ink">{total ? avg.toFixed(1) : '—'}</p>
        <StarRow value={avg} size="h-4 w-4" />
        <p className="mt-1 text-xs text-muted">{total} review{total === 1 ? '' : 's'}</p>
      </div>
      <div className="space-y-1.5">
        {[5, 4, 3, 2, 1].map((star) => {
          const count = breakdown[String(star)] || 0;
          const pct = total ? Math.round((count / total) * 100) : 0;
          return (
            <div key={star} className="flex items-center gap-2 text-xs text-muted">
              <span className="w-3">{star}</span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-line">
                <div className="h-full rounded-full bg-sky" style={{ width: `${pct}%` }} />
              </div>
              <span className="w-6 text-right">{count}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

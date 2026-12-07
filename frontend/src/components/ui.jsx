import React, { useEffect, useRef, useState } from 'react';

export function CopyButton({ text, label = 'Copy', copiedLabel = 'Copied', className = '', disabled = false }) {
  const [done, setDone] = useState(false);
  const timer = useRef();
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea'); // fallback for older browsers / insecure origins
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setDone(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setDone(false), 1800);
  }

  return (
    <button
      type="button"
      onClick={copy}
      disabled={disabled}
      className={`inline-flex items-center justify-center rounded-md bg-brand px-3 py-2 text-sm font-semibold text-ink hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
    >
      <span aria-live="polite">{done ? copiedLabel : label}</span>
    </button>
  );
}

export function Tabs({ tabs, active, onChange }) {
  return (
    <div role="tablist" aria-label="Analysis sections" className="flex gap-1 border-b border-line">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          id={`tab-${t.id}`}
          aria-selected={active === t.id}
          aria-controls={`panel-${t.id}`}
          type="button"
          onClick={() => onChange(t.id)}
          className={`-mb-px border-b-2 px-4 py-2.5 text-sm font-medium ${
            active === t.id ? 'border-brand text-brand-ink' : 'border-transparent text-muted hover:text-ink'
          }`}
        >
          {t.label}
          {t.count != null && (
            <span className={`ml-2 rounded-full px-2 py-0.5 text-xs ${active === t.id ? 'bg-brand-soft text-brand-ink' : 'bg-line/60 text-muted'}`}>
              {t.count}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

const TONES = {
  info: 'border-brand bg-brand-soft text-ink',
  warn: 'border-warn/30 bg-warn-soft text-ink',
  bad: 'border-bad/30 bg-bad-soft text-ink',
  ok: 'border-ok bg-ok-soft text-ink',
};

export function Banner({ tone = 'info', title, children }) {
  return (
    <div role={tone === 'bad' ? 'alert' : 'status'} className={`rounded-md border px-4 py-3 text-sm ${TONES[tone]}`}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={title ? 'mt-1 text-muted' : ''}>{children}</div>}
    </div>
  );
}

export const PRIORITY_STYLE = {
  high: 'bg-bad-soft text-bad',
  medium: 'bg-warn-soft text-warn',
  low: 'bg-brand-soft text-brand-ink',
};

export function PriorityBadge({ priority }) {
  return <span className={`rounded px-2 py-0.5 text-xs font-semibold ${PRIORITY_STYLE[priority]}`}>{priority}</span>;
}

export function SectionTitle({ children, count, hint }) {
  return (
    <div className="mb-2 flex items-baseline justify-between gap-3">
      <h3 className="text-base font-semibold">
        {children}
        {count != null && <span className="ml-2 text-sm font-normal text-muted">{count}</span>}
      </h3>
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );
}

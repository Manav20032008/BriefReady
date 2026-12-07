import React from 'react';
import { SectionTitle } from './ui.jsx';

const CATEGORY = { deliverable: 'Deliverable', feature: 'Feature', constraint: 'Constraint', date: 'Date', responsibility: 'Responsibility' };

const STATUS = {
  covered: { icon: '✓', label: 'Stated', cls: 'bg-ok-soft text-ok-ink' },
  missing: { icon: '✕', label: 'Missing', cls: 'bg-bad-soft text-bad' },
  unclear: { icon: '!', label: 'Check', cls: 'bg-warn-soft text-warn' },
};

function rowCls(active) {
  return `cursor-pointer align-top hover:bg-canvas ${active ? 'bg-brand-soft' : ''}`;
}

export default function AuditPanel({ analysis, focusedId, onFocus }) {
  const { confirmed, unclear, missing, dimensions } = analysis;
  const extraMissing = missing.filter((m) => !m.dimension || m.dimension === 'other');

  return (
    <div className="space-y-8 py-5">
      <section aria-labelledby="h-confirmed">
        <SectionTitle count={confirmed.length} hint="Click a row to find it in the message">
          <span id="h-confirmed">Confirmed</span>
        </SectionTitle>
        {confirmed.length === 0 ? (
          <p className="rounded-md border border-dashed border-line p-4 text-sm text-muted">Nothing concrete was stated. That is a finding in itself: the message cannot be quoted against yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-md border border-line bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-canvas text-xs text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Requirement</th>
                  <th className="px-3 py-2 font-medium">Type</th>
                  <th className="px-3 py-2 font-medium">Client's exact words</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {confirmed.map((c, i) => (
                  <tr key={i} id={`row-c-${i}`} className={rowCls(focusedId === `c-${i}`)} onClick={() => onFocus(`c-${i}`)}>
                    <td className="px-3 py-2 font-medium">{c.item}</td>
                    <td className="px-3 py-2 text-muted">{CATEGORY[c.category]}</td>
                    <td className="px-3 py-2 font-serif">"{c.quote}"</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="h-unclear">
        <SectionTitle count={unclear.length} hint="Words that two people would read differently">
          <span id="h-unclear">Unclear</span>
        </SectionTitle>
        {unclear.length === 0 ? (
          <p className="rounded-md border border-dashed border-line p-4 text-sm text-muted">No vague wording found.</p>
        ) : (
          <div className="overflow-x-auto rounded-md border border-line bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-canvas text-xs text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Term</th>
                  <th className="px-3 py-2 font-medium">Why it is a risk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {unclear.map((u, i) => (
                  <tr key={i} id={`row-u-${i}`} className={rowCls(focusedId === `u-${i}`)} onClick={() => onFocus(`u-${i}`)}>
                    <td className="px-3 py-2 font-serif font-medium">"{u.term}"</td>
                    <td className="px-3 py-2 text-muted">{u.issue}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="h-missing">
        <SectionTitle hint="Seven decisions every quote depends on">
          <span id="h-missing">Missing-decision checklist</span>
        </SectionTitle>
        <ul className="divide-y divide-line rounded-md border border-line bg-white">
          {dimensions.map((d) => {
            const st = STATUS[d.status];
            return (
              <li key={d.id} className="flex items-start gap-3 px-3 py-3 text-sm">
                <span className={`mt-0.5 inline-flex min-w-[4.5rem] items-center justify-center gap-1 rounded px-2 py-0.5 text-xs font-semibold ${st.cls}`}>
                  <span aria-hidden="true">{st.icon}</span>
                  {st.label}
                </span>
                <div>
                  <p className="font-medium">{d.label}</p>
                  {d.status === 'covered' && d.evidence && <p className="font-serif text-muted">"{d.evidence}"</p>}
                  {d.status === 'unclear' && <p className="text-muted">Found "{d.evidence}", but it may not settle this. Confirm with the client.</p>}
                  {d.status === 'missing' && <p className="text-muted">{d.why_it_matters}</p>}
                </div>
              </li>
            );
          })}
        </ul>
        {extraMissing.length > 0 && (
          <ul className="mt-3 space-y-2">
            {extraMissing.map((m, i) => (
              <li key={i} className="rounded-md border border-dashed border-bad/40 bg-bad-soft px-3 py-2 text-sm">
                <span className="font-medium">{m.item}.</span> <span className="text-muted">{m.why_it_matters}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
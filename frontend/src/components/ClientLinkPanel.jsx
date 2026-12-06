import React, { useMemo, useState } from 'react';
import { applyReply, buildShareQuestions, encodeShare, formatLinkMessage, parseReply, shareUrl } from '../lib/share.js';
import { CopyButton } from './ui.jsx';

/** Freelancer side: create the client answer link and import the client's reply into the brief. */
export default function ClientLinkPanel({ analysis, title, brief, onBrief }) {
  const [clientName, setClientName] = useState('');
  const [channel, setChannel] = useState('whatsapp');
  const [pasted, setPasted] = useState('');
  const [result, setResult] = useState(null);

  const questions = useMemo(() => buildShareQuestions(analysis), [analysis]);
  const link = useMemo(() => {
    if (!questions.length) return null;
    const { token } = encodeShare({ title, questions });
    return shareUrl(window.location.origin + window.location.pathname, token);
  }, [questions, title]);

  function importReply() {
    const r = parseReply(pasted);
    if (!r) return setResult({ ok: false, msg: 'No BriefReady reply code found. Paste the whole message the client sent back, including the last line that starts with BRIEFREADY-REPLY.' });
    const { brief: next, applied } = applyReply(brief, r);
    if (!applied) return setResult({ ok: false, msg: 'The reply had no answers to apply.' });
    onBrief(next);
    setPasted('');
    setResult({ ok: true, msg: `Applied ${applied} answer${applied === 1 ? '' : 's'} to the brief. Review them in the Brief tab; each is marked "From client's answer".` });
  }

  return (
    <section className="space-y-4 border-t border-line pt-5" aria-labelledby="h-link">
      <div>
        <h3 id="h-link" className="text-base font-semibold">Client answer link <span className="ml-1 rounded bg-brand-soft px-2 py-0.5 text-xs font-medium text-brand">no sign-up</span></h3>
        <p className="mt-1 text-sm text-muted">
          Instead of a long chat, send one link. The questions are inside the link itself, so nothing is stored on our servers. The client answers and sends the reply back; paste it below to fill the brief.
        </p>
      </div>

      {!link ? (
        <p className="text-sm text-muted">Nothing left to ask, so no link is needed.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <div role="radiogroup" aria-label="Link message format" className="inline-flex overflow-hidden rounded-md border border-line bg-white">
              {['whatsapp', 'email'].map((c) => (
                <button key={c} type="button" role="radio" aria-checked={channel === c} onClick={() => setChannel(c)} className={`px-3 py-2 text-sm font-medium capitalize ${channel === c ? 'bg-brand text-white' : 'hover:bg-canvas'}`}>
                  {c}
                </button>
              ))}
            </div>
            <div>
              <label htmlFor="link-client" className="block text-xs text-muted">Client's first name (optional)</label>
              <input id="link-client" value={clientName} onChange={(e) => setClientName(e.target.value)} className="mt-1 rounded-md border border-line bg-white px-3 py-1.5 text-sm" />
            </div>
          </div>
          <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-md border border-line bg-white p-3 font-sans text-xs" aria-label="Link message preview">
            {formatLinkMessage(link, { channel, clientName: clientName.trim() })}
          </pre>
          <div className="flex flex-wrap gap-2">
            <CopyButton text={formatLinkMessage(link, { channel, clientName: clientName.trim() })} label="Copy message with link" />
            <CopyButton text={link} label="Copy link only" className="!bg-white !text-ink border border-line hover:!bg-canvas" />
          </div>
        </>
      )}

      <div>
        <label htmlFor="paste-reply" className="block text-sm font-medium">Paste the client's reply</label>
        <textarea id="paste-reply" rows={4} value={pasted} onChange={(e) => setPasted(e.target.value)} className="mt-1 w-full rounded-md border border-line bg-white px-3 py-2 text-sm" placeholder="Answers for: ... BRIEFREADY-REPLY:..." />
        <button type="button" onClick={importReply} disabled={!pasted.trim()} className="mt-2 rounded-md bg-brand px-3 py-2 text-sm font-medium text-white hover:bg-brand-dark disabled:opacity-50">
          Apply to brief
        </button>
        {result && (
          <p role={result.ok ? 'status' : 'alert'} className={`mt-2 text-sm ${result.ok ? 'text-ok' : 'text-bad'}`}>{result.msg}</p>
        )}
      </div>
    </section>
  );
}

import React, { useMemo, useState } from 'react';
import { buildReply, decodeShare, tokenFromHash } from '../lib/share.js';
import { CopyButton } from './ui.jsx';

/** Client-facing page. No account, no network calls: everything stays in this browser tab. */
export default function AnswerPage() {
  const share = useMemo(() => {
    const t = tokenFromHash(window.location.hash);
    return t ? decodeShare(t) : null;
  }, []);
  const [answers, setAnswers] = useState({});
  const [note, setNote] = useState('');
  const [reply, setReply] = useState('');

  if (!share) {
    return (
      <main className="mx-auto max-w-xl px-4 py-12">
        <h1 className="text-xl font-semibold">This link looks incomplete</h1>
        <p className="mt-2 text-muted">Please ask the person who sent it to share the link again. Make sure the whole link was copied.</p>
      </main>
    );
  }

  const answered = Object.values(answers).filter((v) => v.trim()).length;
  const set = (id, v) => setAnswers((a) => ({ ...a, [id]: v }));
  const make = () => setReply(buildReply({ rid: share.rid, title: share.title, questions: share.questions, answers, note }));
  const wa = `https://wa.me/?text=${encodeURIComponent(reply)}`;
  const mail = `mailto:?subject=${encodeURIComponent('Answers: ' + share.title)}&body=${encodeURIComponent(reply)}`;

  return (
    <main className="mx-auto max-w-xl px-4 py-10">
      <p className="text-xs font-semibold uppercase tracking-wide text-brand">BriefReady</p>
      <h1 className="mt-1 text-2xl font-semibold">A few quick questions about “{share.title}”</h1>
      <p className="mt-2 text-sm text-muted">
        {share.freelancer ? `${share.freelancer} would` : 'Your freelancer would'} like to make sure they understand exactly what you need. Short answers are fine, and you can skip anything you are unsure about. No sign-up needed, and your answers stay in this page until you send them.
      </p>

      <ol className="mt-6 space-y-5">
        {share.questions.map((q, i) => (
          <li key={q.id}>
            <label htmlFor={`a-${i}`} className="block text-sm font-medium">
              {i + 1}. {q.q}
            </label>
            {q.hint && <p className="mt-0.5 text-xs text-muted">{q.hint}</p>}
            <textarea
              id={`a-${i}`}
              rows={2}
              maxLength={600}
              value={answers[q.id] || ''}
              onChange={(e) => set(q.id, e.target.value)}
              className="mt-1 w-full rounded-md border border-line bg-white px-3 py-2"
            />
          </li>
        ))}
      </ol>

      <div className="mt-5">
        <label htmlFor="note" className="block text-sm font-medium">
          Anything else we should know?
        </label>
        <textarea id="note" rows={3} maxLength={1500} value={note} onChange={(e) => setNote(e.target.value)} className="mt-1 w-full rounded-md border border-line bg-white px-3 py-2" />
      </div>

      <button type="button" onClick={make} disabled={!answered && !note.trim()} className="mt-5 rounded-md bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50">
        Prepare my answers ({answered} answered)
      </button>

      {reply && (
        <section className="mt-6 rounded-lg border border-line bg-white p-4" aria-label="Your reply">
          <p className="text-sm text-muted">Send this back to the person who shared the link. Copy it, or use a button below.</p>
          <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-md bg-canvas p-3 font-sans text-xs">{reply}</pre>
          <div className="mt-3 flex flex-wrap gap-2">
            <CopyButton text={reply} label="Copy my answers" />
            <a href={wa} target="_blank" rel="noopener noreferrer" className="rounded-md border border-line px-3 py-2 text-sm font-medium hover:bg-canvas">Send via WhatsApp</a>
            <a href={mail} className="rounded-md border border-line px-3 py-2 text-sm font-medium hover:bg-canvas">Send via email</a>
          </div>
        </section>
      )}
    </main>
  );
}

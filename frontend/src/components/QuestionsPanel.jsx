import React, { useState } from 'react';
import { CHANNELS, formatQuestions } from '../lib/chat.js';
import { CopyButton, PriorityBadge } from './ui.jsx';
import ClientLinkPanel from './ClientLinkPanel.jsx';

export default function QuestionsPanel({ questions, analysis, title, brief, onBrief }) {
  const [channel, setChannel] = useState('whatsapp');
  const [clientName, setClientName] = useState('');
  const message = formatQuestions(questions, { channel, clientName: clientName.trim() });

  if (!questions.length) {
    return <p className="py-6 text-sm text-muted">No open questions. The message already settles every dimension we check.</p>;
  }
  const linkPanel = <ClientLinkPanel analysis={analysis} title={title} brief={brief} onBrief={onBrief} />;

  return (
    <div className="space-y-5 py-5">
      <p className="text-sm text-muted">At most six questions, most important first, so the client is not overwhelmed. BriefReady never sends anything for you.</p>

      <ol className="space-y-2">
        {questions.map((q, i) => (
          <li key={i} className="flex items-start gap-3 rounded-md border border-line bg-white px-3 py-3 text-sm">
            <span className="mt-0.5 w-5 shrink-0 text-right font-medium text-muted">{i + 1}.</span>
            <span className="flex-1">{q.question}</span>
            <PriorityBadge priority={q.priority} />
          </li>
        ))}
      </ol>

      <div>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div role="radiogroup" aria-label="Message format" className="inline-flex overflow-hidden rounded-md border border-line bg-white">
            {CHANNELS.map((c) => (
              <button
                key={c.id}
                type="button"
                role="radio"
                aria-checked={channel === c.id}
                onClick={() => setChannel(c.id)}
                className={`px-3 py-2 text-sm font-medium ${channel === c.id ? 'bg-brand font-semibold text-ink' : 'hover:bg-canvas'}`}
              >
                {c.label}
              </button>
            ))}
          </div>
          <div>
            <label htmlFor="client-name" className="block text-xs text-muted">
              Client's first name (optional)
            </label>
            <input id="client-name" value={clientName} onChange={(e) => setClientName(e.target.value)} className="mt-1 rounded-md border border-line bg-white px-3 py-1.5 text-sm" />
          </div>
        </div>

        <pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap rounded-md border border-line bg-white p-4 font-sans text-sm leading-relaxed" aria-label="Message preview">
          {message}
        </pre>
        <div className="mt-3">
          <CopyButton text={message} label={`Copy for ${CHANNELS.find((c) => c.id === channel).label}`} />
        </div>
      </div>
      {linkPanel}
    </div>
  );
}

import React from 'react';
import { MAX_CHARS, MIN_CHARS, SAMPLES } from '../lib/constants.js';
import { Banner } from './ui.jsx';

export default function PasteWorkspace({ text, onText, onAnalyze, loading, error }) {
  const len = text.trim().length;
  const tooShort = len < MIN_CHARS;
  const tooLong = len > MAX_CHARS;

  return (
    <section aria-labelledby="paste-title" className="mx-auto max-w-3xl">
      <h2 id="paste-title" className="text-2xl font-semibold">
        Paste the client's message
      </h2>
      <p className="mt-2 max-w-prose text-muted">
        BriefReady separates what the client actually said from what is unclear or missing. Every confirmed item is backed by their exact words, and nothing is
        guessed.
      </p>

      <label htmlFor="client-message" className="mt-6 block text-sm font-medium">
        Client message (WhatsApp, email, Fiverr, Upwork...)
      </label>
      <textarea
        id="client-message"
        value={text}
        onChange={(e) => onText(e.target.value)}
        rows={9}
        placeholder="Hey, can you make a modern website for my business asap?"
        className="mt-2 w-full rounded-md border border-line bg-white p-4 font-serif text-base leading-relaxed shadow-sm"
        aria-describedby="paste-help"
      />
      <div id="paste-help" className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span>Do not paste passwords, payment details or other sensitive personal data. The text is sent to the AI service for analysis and is not stored by BriefReady.</span>
        <span className={tooLong ? 'font-semibold text-bad' : ''}>
          {len.toLocaleString()} / {MAX_CHARS.toLocaleString()}
        </span>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted">Try an example:</span>
        {SAMPLES.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => onText(s.text)}
            className="rounded-full border border-line bg-white px-3 py-1.5 text-sm hover:bg-brand-soft"
          >
            {s.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="mt-4">
          <Banner tone="bad" title="Could not analyze the message">
            {error}
          </Banner>
        </div>
      )}

      <div className="mt-6 flex items-center gap-3">
        <button
          type="button"
          onClick={onAnalyze}
          disabled={loading || tooShort || tooLong}
          className="rounded-md bg-brand px-5 py-3 text-base font-semibold text-ink hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? 'Analyzing...' : 'Analyze message'}
        </button>
        {loading && (
          <span role="status" className="text-sm text-muted">
            This usually takes a few seconds. If the server was asleep, the first run can take up to a minute.
          </span>
        )}
        {!loading && tooShort && len > 0 && <span className="text-sm text-muted">Add a little more text to analyze.</span>}
      </div>
    </section>
  );
}

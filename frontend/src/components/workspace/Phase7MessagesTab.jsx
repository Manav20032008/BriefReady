import React, { useState } from 'react';
import { LANG_NAME, LANGUAGE_OPTIONS, formatShortDate } from '../../lib/platformHelpers.js';
import { IconGlobe, IconMessage, IconSend } from '../Icons.jsx';

export default function Phase7MessagesTab({
  project,
  user,
  viewerLang,
  onChangeViewerLang,
  onSendMessage,
  busy,
}) {
  const [text, setText] = useState('');
  const [senderLang, setSenderLang] = useState(viewerLang || user.preferred_lang || 'en');
  const [showOriginals, setShowOriginals] = useState({});

  const messages = project.messages || [];

  async function handleSend(e) {
    e.preventDefault();
    if (!text.trim()) return;
    await onSendMessage(text.trim(), senderLang);
    setText('');
  }

  function toggleOrig(id) {
    setShowOriginals((prev) => ({ ...prev, [id]: prev[id] === false }));
  }

  const samples =
    senderLang === 'hi'
      ? [
          'नमस्ते, मैंने होमपेज और शॉपिंग कार्ट पूरा कर दिया है। कृपया लाइव प्रीव्यू देखें।',
          'धन्यवाद! हम अगले माइलस्टोन पर काम शुरू कर रहे हैं।',
        ]
      : [
          'Hello, please check the latest preview and let me know if the mobile checkout looks great.',
          'Thank you! The project brief and homepage look great — approved!',
        ];

  return (
    <div className="space-y-4">
      {/* Header inspired by Message Translator screenshot */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-white p-4 shadow-sm">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold">
            <IconMessage className="h-4 w-4 text-brand" />
            Multilingual Project Chat
          </h2>
          <p className="text-xs text-muted">
            Messages auto-translate to your preferred language while preserving the original text, sender language, and timestamp.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs">
            <IconGlobe className="h-4 w-4 text-brand" />
            <span className="font-medium text-muted">Reading in:</span>
            <select
              aria-label="Reading language"
              value={viewerLang}
              onChange={(e) => {
                onChangeViewerLang(e.target.value);
                setSenderLang(e.target.value);
              }}
              className="rounded-md border border-line bg-white px-2.5 py-1.5 text-xs font-semibold text-ink"
            >
              {LANGUAGE_OPTIONS.map((l) => (
                <option key={l.code} value={l.code}>{l.name}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Chat Transcript */}
      <div className="rounded-xl border border-line bg-white shadow-sm overflow-hidden">
        <div className="border-b border-line bg-[#0F172A] px-4 py-2.5 text-xs text-slate-300 flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong className="text-white">{project.client_name}</strong> ({LANG_NAME[project.client_lang] || project.client_lang}) ↔{' '}
            <strong className="text-white">{project.freelancer_name || 'Freelancer'}</strong> ({LANG_NAME[project.freelancer_lang] || project.freelancer_lang})
          </span>
          <span className="rounded bg-white/10 px-2 py-0.5 text-[11px] text-white">
            Viewing in {LANG_NAME[viewerLang] || viewerLang}
          </span>
        </div>

        <div className="max-h-[430px] space-y-4 overflow-y-auto bg-canvas/50 p-4 sm:p-5">
          {messages.length === 0 && (
            <p className="py-10 text-center text-sm text-muted">No messages yet. Start the conversation below in your preferred language.</p>
          )}

          {messages.map((m) => {
            const mine = m.sender_id === user.id;
            const isTranslated = m.sender_lang !== viewerLang && m.translated_text !== m.original_text;
            const showOrig = showOriginals[m.id] !== false; // visible by default when translated

            return (
              <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                <div className="mb-1 flex items-center gap-2 text-[11px] text-muted">
                  <span className="font-semibold text-ink">{mine ? 'You' : m.sender_name}</span>
                  <span className="rounded bg-white px-1.5 py-0.5 text-[10px] uppercase border border-line">
                    {m.sender_lang}
                  </span>
                  <span>{formatShortDate(m.created_at)}</span>
                </div>

                <div
                  className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm shadow-sm ${
                    mine ? 'bg-brand text-white rounded-br-sm' : 'border border-line bg-white text-ink rounded-bl-sm'
                  }`}
                >
                  <p className="leading-relaxed whitespace-pre-wrap">{m.translated_text}</p>

                  {isTranslated && (
                    <div className={`mt-2 border-t pt-1.5 text-[11px] ${mine ? 'border-white/25 text-blue-100' : 'border-line text-muted'}`}>
                      <button
                        type="button"
                        onClick={() => toggleOrig(m.id)}
                        className="font-semibold underline-offset-2 hover:underline"
                      >
                        {showOrig ? `Original (${m.sender_lang.toUpperCase()}):` : `Show original (${m.sender_lang.toUpperCase()})`}
                      </button>
                      {showOrig && <p className="mt-0.5 italic">{m.original_text}</p>}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Sample quick chips & Composer */}
        <form onSubmit={handleSend} className="border-t border-line bg-white p-4 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium text-muted">Quick test phrases:</span>
            {samples.map((s, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setText(s)}
                className="rounded-full border border-line bg-canvas/60 px-2.5 py-1 text-[11px] hover:bg-brand-soft"
              >
                {s.slice(0, 48)}...
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Sending language"
              value={senderLang}
              onChange={(e) => setSenderLang(e.target.value)}
              className="rounded-md border border-line bg-canvas px-2.5 py-2 text-xs font-semibold"
            >
              {LANGUAGE_OPTIONS.map((l) => (
                <option key={l.code} value={l.code}>Send in {l.code.toUpperCase()}</option>
              ))}
            </select>
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={`Write your message in ${LANG_NAME[senderLang] || senderLang}...`}
              className="min-w-[200px] flex-1 rounded-md border border-line px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={busy || !text.trim()}
              className="inline-flex items-center gap-1.5 rounded-md bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
            >
              <IconSend className="h-4 w-4" />
              Send
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

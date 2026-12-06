import { TBC } from './constants.js';
import { isTbc } from './brief.js';

/**
 * Stateless "client answer link" (Round 3 differentiator).
 *
 * Nothing is stored on a server:
 *  - the question set travels in the URL *fragment* (#/answer/<payload>), which browsers never send to a server;
 *  - the client's reply travels back as pasted text that carries a compact machine-readable code line.
 */

export const MAX_SHARE_QUESTIONS = 12;
export const REPLY_PREFIX = 'BRIEFREADY-REPLY:';
export const ANSWER_ROUTE = '#/answer/';

// Plain-language questions aimed at a non-technical client, keyed by dimension id.
const DIM_QUESTIONS = {
  pages_screens: { q: 'Which pages or screens do you need?', hint: 'For example: Home, About, Services, Contact.' },
  features: { q: 'What should people be able to do on it?', hint: 'For example: book a call, pay online, log in, search.' },
  content_source: { q: 'Who will provide the text, photos and logo?', hint: 'You, me, or should I use placeholders?' },
  deadline: { q: 'What is the exact date you need it by?', hint: 'A calendar date is best, e.g. 15 March.' },
  budget: { q: 'What budget do you have in mind?', hint: 'A number or a range, with the currency.' },
  revisions: { q: 'How many rounds of changes do you expect?', hint: 'For example: 2 rounds of revisions included.' },
  definition_of_done: { q: 'How will we know the project is finished?', hint: 'For example: all pages live and you have signed off.' },
};

const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

/** Build the structured questions (max 12) from an analysis. Only open items are asked. */
export function buildShareQuestions(analysis, limit = MAX_SHARE_QUESTIONS) {
  const out = [];
  for (const d of analysis.dimensions || []) {
    if (d.status === 'covered' || !DIM_QUESTIONS[d.id]) continue;
    out.push({ id: `d:${d.id}`, kind: 'field', field: d.id, q: DIM_QUESTIONS[d.id].q, hint: DIM_QUESTIONS[d.id].hint });
  }
  const seen = new Set();
  for (const u of analysis.unclear || []) {
    const key = u.term.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: `u:${key}`,
      kind: 'term',
      term: u.term,
      q: `You wrote "${clip(u.term, 40)}". Can you describe what you mean in a sentence or give an example?`,
      hint: 'A link to something you like works too.',
    });
  }
  return out.slice(0, limit);
}

// ---------- base64url (UTF-8 safe, works in browsers and Node 18+) ----------
export function toB64Url(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromB64Url(s) {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

/** Encode what the client needs to see. Includes a random id so replies can be matched to a request. */
export function encodeShare({ title, freelancer = '', questions }) {
  const rid = Math.random().toString(36).slice(2, 8);
  const payload = { v: 1, rid, t: clip(title || 'Your project', 80), f: clip(freelancer, 40), q: questions.map(({ id, q, hint }) => ({ id, q, h: hint || '' })) };
  return { rid, token: toB64Url(JSON.stringify(payload)) };
}

/** Returns { rid, title, freelancer, questions } or null when the token is malformed. */
export function decodeShare(token) {
  try {
    const p = JSON.parse(fromB64Url(token));
    if (!p || p.v !== 1 || !Array.isArray(p.q) || p.q.length > 40) return null;
    return {
      rid: String(p.rid || ''),
      title: String(p.t || 'Your project'),
      freelancer: String(p.f || ''),
      questions: p.q.map((x) => ({ id: String(x.id), q: String(x.q), hint: String(x.h || '') })),
    };
  } catch {
    return null;
  }
}

export function shareUrl(base, token) {
  return `${base}${ANSWER_ROUTE}${token}`;
}

export function tokenFromHash(hash) {
  return hash && hash.startsWith(ANSWER_ROUTE) ? hash.slice(ANSWER_ROUTE.length) : null;
}

/** Message the freelancer sends together with the link (WhatsApp / email / plain). */
export function formatLinkMessage(url, { channel = 'whatsapp', clientName = '' } = {}) {
  const hi = clientName ? `Hi ${clientName},` : 'Hi,';
  if (channel === 'email') {
    return `Subject: Quick questions about your project\n\n${hi}\n\nThanks for the details. To give you an accurate quote, could you answer a few short questions here? No sign-up needed, and it takes about two minutes:\n\n${url}\n\nWhen you are done, copy the reply and send it back to me.\n\nThanks!\n`;
  }
  return `${hi} thanks for the details! Could you answer a few short questions here? No sign-up needed, about 2 minutes:\n${url}\nWhen done, tap "Copy my answers" and send it back to me 🙂\n`;
}

// ---------- client reply ----------
/** Build the text the client sends back: human-readable answers plus a one-line machine code. */
export function buildReply({ rid, title, questions, answers, note = '' }) {
  const lines = [`Answers for: ${title}`, ''];
  const coded = { v: 1, rid, a: {}, n: note.trim() };
  questions.forEach((q, i) => {
    const a = (answers[q.id] || '').trim();
    lines.push(`${i + 1}. ${q.q}`, `   ${a || '(not answered)'}`);
    if (a) coded.a[q.id] = a;
  });
  if (note.trim()) lines.push('', `Anything else: ${note.trim()}`);
  lines.push('', REPLY_PREFIX + toB64Url(JSON.stringify(coded)));
  return lines.join('\n') + '\n';
}

/** Extract the reply from pasted text. Returns { rid, answers, note } or null. */
export function parseReply(text) {
  const m = /BRIEFREADY-REPLY:([A-Za-z0-9_-]+)/.exec(text || '');
  if (!m) return null;
  try {
    const p = JSON.parse(fromB64Url(m[1]));
    if (!p || p.v !== 1 || typeof p.a !== 'object' || p.a === null) return null;
    const answers = {};
    for (const [k, v] of Object.entries(p.a)) if (typeof v === 'string' && v.trim()) answers[k] = v.trim();
    return { rid: String(p.rid || ''), answers, note: typeof p.n === 'string' ? p.n : '' };
  } catch {
    return null;
  }
}

/**
 * Apply a client reply to a brief. Dimension answers fill the matching field (or are appended to an
 * existing value, never silently overwriting it). Vague-term answers become "clarifications" and
 * remove the matching open item. Every applied value is tagged as coming from the client's answer.
 */
export function applyReply(brief, reply) {
  let fields = brief.fields;
  let openItems = brief.openItems;
  const clarifications = [...(brief.clarifications || [])];
  let applied = 0;

  for (const [id, answer] of Object.entries(reply.answers)) {
    if (id.startsWith('d:')) {
      const field = id.slice(2);
      fields = fields.map((f) => {
        if (f.id !== field) return f;
        applied += 1;
        const value = isTbc(f.value) ? answer : `${f.value}; client clarified: ${answer}`;
        return { ...f, value, hint: undefined, edited: true, answered: true };
      });
    } else if (id.startsWith('u:')) {
      const key = id.slice(2);
      const match = openItems.find((o) => o.term.toLowerCase() === key);
      clarifications.push({ term: match ? match.term : key, answer });
      openItems = openItems.filter((o) => o.term.toLowerCase() !== key);
      applied += 1;
    }
  }
  return { brief: { ...brief, fields, openItems, clarifications, clientNote: reply.note || brief.clientNote || '' }, applied };
}

export { TBC };

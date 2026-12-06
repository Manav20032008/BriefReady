import { PRIORITY_LABEL } from './constants.js';

export const CHANNELS = [
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'email', label: 'Email' },
  { id: 'plain', label: 'Plain text' },
];

function grouped(questions) {
  const out = [];
  let n = 1;
  let last = null;
  for (const q of questions) {
    out.push({ n: n++, label: q.priority !== last ? PRIORITY_LABEL[q.priority] : null, q });
    last = q.priority;
  }
  return out;
}

/**
 * Format the (max 6) prioritised questions for pasting into a chat or email.
 * WhatsApp uses *bold* markers; email adds a subject + greeting; plain is channel-neutral.
 */
export function formatQuestions(questions, { channel = 'whatsapp', clientName = '', freelancerName = '' } = {}) {
  if (!questions.length) return '';
  const rows = grouped(questions);
  const hi = clientName ? `Hi ${clientName},` : 'Hi,';

  if (channel === 'email') {
    const body = rows.map((r) => `${r.n}. ${r.q.question}`).join('\n');
    const sign = freelancerName ? `\n\nThanks,\n${freelancerName}` : '\n\nThanks!';
    return `Subject: A few quick questions about your project\n\n${hi}\n\nThanks for the details. So I can give you an accurate quote, could you confirm the points below? Short answers are perfect, and numbers are easiest to match back.\n\n${body}${sign}\n`;
  }

  if (channel === 'whatsapp') {
    const parts = [`${hi} thanks for the details! To give you an accurate quote, could you confirm a few things?`, ''];
    for (const r of rows) {
      if (r.label) parts.push(`*${r.label}*`);
      parts.push(`${r.n}. ${r.q.question}`);
    }
    parts.push('', 'Short answers are perfect. Reply with the numbers 🙂');
    return parts.join('\n') + '\n';
  }

  return rows.map((r) => `${r.n}. [${r.q.priority}] ${r.q.question}`).join('\n') + '\n';
}

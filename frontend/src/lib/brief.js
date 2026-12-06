import { TBC } from './constants.js';

/** Fixed brief layout: every field is either filled from client evidence or "To be confirmed". */
export const FIELD_DEFS = [
  { id: 'deliverables', label: 'What will be delivered' },
  { id: 'pages_screens', label: 'Pages / screens' },
  { id: 'features', label: 'Features' },
  { id: 'content_source', label: 'Content & assets (who provides)' },
  { id: 'deadline', label: 'Deadline' },
  { id: 'budget', label: 'Budget' },
  { id: 'revisions', label: 'Revision rounds' },
  { id: 'definition_of_done', label: 'Definition of done' },
  { id: 'responsibilities', label: 'Responsibilities' },
  { id: 'constraints', label: 'Constraints (mobile, technology, language)' },
];

const join = (arr) => arr.filter(Boolean).join('; ');
const dim = (analysis, id) => (analysis.dimensions || []).find((d) => d.id === id);

function fromDimension(analysis, id) {
  const d = dim(analysis, id);
  if (d && d.status === 'covered' && d.evidence) return { value: d.evidence, source: d.evidence };
  return { value: TBC, hint: d && d.status === 'unclear' && d.evidence ? `Detected "${d.evidence}" but it may not be settled` : undefined };
}

/**
 * Build the editable brief from an analysis. Values come ONLY from confirmed, quoted
 * evidence; everything else is "To be confirmed".
 */
export function buildBrief(analysis) {
  const confirmed = analysis.confirmed || [];
  const byCat = (cat) => confirmed.filter((c) => c.category === cat);
  const budgetEvidence = dim(analysis, 'budget')?.evidence;

  const values = {
    deliverables: byCat('deliverable').length ? { value: join(byCat('deliverable').map((c) => c.quote)), source: 'client message' } : { value: TBC },
    pages_screens: fromDimension(analysis, 'pages_screens'),
    features: byCat('feature').length ? { value: join(byCat('feature').map((c) => c.item)), source: 'client message' } : { value: TBC },
    content_source: fromDimension(analysis, 'content_source'),
    deadline: byCat('date').length ? { value: byCat('date')[0].quote, source: 'client message' } : fromDimension(analysis, 'deadline'),
    budget: fromDimension(analysis, 'budget'),
    revisions: fromDimension(analysis, 'revisions'),
    definition_of_done: fromDimension(analysis, 'definition_of_done'),
    responsibilities: byCat('responsibility').length ? { value: join(byCat('responsibility').map((c) => c.quote)), source: 'client message' } : { value: TBC },
    constraints: (() => {
      const items = byCat('constraint').filter((c) => !budgetEvidence || c.quote !== budgetEvidence);
      return items.length ? { value: join(items.map((c) => c.quote)), source: 'client message' } : { value: TBC };
    })(),
  };

  return {
    fields: FIELD_DEFS.map((f) => ({
      ...f,
      value: values[f.id].value,
      hint: values[f.id].hint,
      edited: false,
    })),
    openItems: (analysis.unclear || []).map((u) => ({ term: u.term, issue: u.issue })),
  };
}

export function isTbc(value) {
  return !value || value.trim() === '' || value.trim().toLowerCase() === TBC.toLowerCase();
}

/** Immutable field update. Empty input reverts to "To be confirmed". */
export function setFieldValue(brief, id, value) {
  const clean = value.trim();
  return {
    ...brief,
    fields: brief.fields.map((f) => (f.id === id ? { ...f, value: clean === '' ? TBC : value, edited: true } : f)),
  };
}

export function countTbc(brief) {
  return brief.fields.filter((f) => isTbc(f.value)).length;
}

export function toMarkdown(brief, { title = 'Project' } = {}) {
  const lines = [`# Project brief: ${title}`, '', '_Draft built from the client\'s own words. Items marked "To be confirmed" are not agreed yet._', '', '## Scope'];
  for (const f of brief.fields) lines.push(`- **${f.label}:** ${isTbc(f.value) ? TBC : f.value}`);
  if ((brief.clarifications || []).length) {
    lines.push('', '## Clarified by the client');
    for (const c of brief.clarifications) lines.push(`- "${c.term}": ${c.answer}`);
  }
  if (brief.clientNote) lines.push('', '## Client note', brief.clientNote);
  if (brief.openItems.length) {
    lines.push('', '## Wording to clarify');
    for (const o of brief.openItems) lines.push(`- "${o.term}": ${o.issue}`);
  }
  return lines.join('\n') + '\n';
}

export function toPlainText(brief, { title = 'Project' } = {}) {
  const lines = [`PROJECT BRIEF: ${title}`, `Draft built from the client's own words. Items marked "${TBC}" are not agreed yet.`, ''];
  for (const f of brief.fields) lines.push(`${f.label}: ${isTbc(f.value) ? TBC : f.value}`);
  if ((brief.clarifications || []).length) {
    lines.push('', 'CLARIFIED BY THE CLIENT');
    for (const c of brief.clarifications) lines.push(`- "${c.term}": ${c.answer}`);
  }
  if (brief.clientNote) lines.push('', 'CLIENT NOTE', brief.clientNote);
  if (brief.openItems.length) {
    lines.push('', 'WORDING TO CLARIFY');
    for (const o of brief.openItems) lines.push(`- "${o.term}": ${o.issue}`);
  }
  return lines.join('\n') + '\n';
}

export function suggestTitle(analysis, text) {
  const first = (analysis.confirmed || []).find((c) => c.category === 'deliverable');
  const base = first ? first.quote : text.trim().split(/\s+/).slice(0, 6).join(' ');
  return base.length > 48 ? base.slice(0, 47) + '…' : base;
}

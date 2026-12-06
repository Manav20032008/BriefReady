import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBrief, setFieldValue, countTbc, toMarkdown, toPlainText, isTbc } from './brief.js';
import { TBC } from './constants.js';

const analysis = {
  confirmed: [
    { item: 'Landing page', quote: 'landing page for my coaching business', category: 'deliverable', span: [30, 67] },
    { item: 'Must work on mobile', quote: 'on mobile', category: 'constraint', span: [90, 99] },
  ],
  unclear: [{ term: 'asap', quote: 'asap', issue: 'No concrete date.', span: [70, 74] }],
  missing: [],
  questions: [],
  dimensions: [
    { id: 'pages_screens', label: 'Pages', status: 'missing', evidence: null },
    { id: 'deadline', label: 'Deadline', status: 'missing', evidence: null },
    { id: 'budget', label: 'Budget', status: 'covered', evidence: '$800' },
    { id: 'revisions', label: 'Revisions', status: 'unclear', evidence: 'revision' },
  ],
};

test('values come only from confirmed evidence; the rest is To be confirmed', () => {
  const b = buildBrief(analysis);
  const f = Object.fromEntries(b.fields.map((x) => [x.id, x]));
  assert.equal(f.deliverables.value, 'landing page for my coaching business');
  assert.equal(f.budget.value, '$800');
  assert.equal(f.constraints.value, 'on mobile');
  assert.equal(f.pages_screens.value, TBC);
  assert.equal(f.deadline.value, TBC);
  assert.equal(f.revisions.value, TBC);
  assert.match(f.revisions.hint, /may not be settled/);
});

test('budget evidence is not duplicated under constraints', () => {
  const a = { ...analysis, confirmed: [...analysis.confirmed, { item: 'Budget', quote: '$800', category: 'constraint', span: [1, 5] }] };
  const f = Object.fromEntries(buildBrief(a).fields.map((x) => [x.id, x]));
  assert.equal(f.constraints.value, 'on mobile');
});

test('editing locks a value; clearing reverts to To be confirmed', () => {
  let b = buildBrief(analysis);
  const before = countTbc(b);
  b = setFieldValue(b, 'deadline', '15 March');
  assert.equal(countTbc(b), before - 1);
  assert.equal(b.fields.find((x) => x.id === 'deadline').edited, true);
  b = setFieldValue(b, 'deadline', '   ');
  assert.equal(b.fields.find((x) => x.id === 'deadline').value, TBC);
  assert.ok(isTbc(TBC.toUpperCase()));
});

test('exports contain TBC placeholders and open wording', () => {
  const b = buildBrief(analysis);
  const md = toMarkdown(b, { title: 'Coaching site' });
  assert.match(md, /^# Project brief: Coaching site/);
  assert.match(md, /\*\*Deadline:\*\* To be confirmed/);
  assert.match(md, /"asap": No concrete date\./);
  const txt = toPlainText(b, { title: 'x' });
  assert.match(txt, /Budget: \$800/);
  assert.ok(!txt.includes('**'));
});

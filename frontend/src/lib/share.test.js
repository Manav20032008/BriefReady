import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBrief } from './brief.js';
import { TBC } from './constants.js';
import { buildShareQuestions, encodeShare, decodeShare, buildReply, parseReply, applyReply, shareUrl, tokenFromHash, fromB64Url, toB64Url } from './share.js';

const analysis = {
  confirmed: [{ item: 'Landing page', quote: 'landing page', category: 'deliverable', span: [0, 12] }],
  unclear: [{ term: 'modern', quote: 'modern', issue: 'Subjective.', span: [13, 19] }, { term: 'Modern', quote: 'Modern', issue: 'dup', span: [20, 26] }],
  missing: [],
  questions: [],
  dimensions: [
    { id: 'pages_screens', label: 'Pages', status: 'missing', evidence: null },
    { id: 'budget', label: 'Budget', status: 'covered', evidence: '$800' },
    { id: 'deadline', label: 'Deadline', status: 'unclear', evidence: 'asap' },
  ],
};

test('only open dimensions and de-duplicated vague terms are asked', () => {
  const qs = buildShareQuestions(analysis);
  assert.deepEqual(qs.map((q) => q.id), ['d:pages_screens', 'd:deadline', 'u:modern']);
});

test('question count is capped', () => {
  const dims = Array.from({ length: 30 }, (_, i) => ({ id: 'pages_screens', status: 'missing' }));
  const unclear = Array.from({ length: 30 }, (_, i) => ({ term: 't' + i, issue: 'x' }));
  assert.ok(buildShareQuestions({ dimensions: dims, unclear }).length <= 12);
});

test('base64url round-trips unicode (Hinglish, emoji)', () => {
  const s = 'Mujhe ek simple site chahiye 🙂 — ₹5000';
  assert.equal(fromB64Url(toB64Url(s)), s);
});

test('share token round-trips and lives in the URL fragment', () => {
  const qs = buildShareQuestions(analysis);
  const { token, rid } = encodeShare({ title: 'Coaching site', freelancer: 'Asha', questions: qs });
  const url = shareUrl('https://briefready.app/', token);
  assert.ok(url.includes('/#/answer/'));
  const back = decodeShare(tokenFromHash(new URL(url).hash));
  assert.equal(back.rid, rid);
  assert.equal(back.title, 'Coaching site');
  assert.equal(back.questions.length, qs.length);
});

test('malformed or hostile tokens decode to null', () => {
  assert.equal(decodeShare('%%%'), null);
  assert.equal(decodeShare(toB64Url('{"v":2}')), null);
  assert.equal(decodeShare(toB64Url('not json')), null);
  assert.equal(tokenFromHash('#/other'), null);
});

test('reply round-trips; blank answers are dropped', () => {
  const qs = buildShareQuestions(analysis);
  const text = buildReply({ rid: 'abc', title: 'T', questions: qs, answers: { 'd:pages_screens': 'Home, About, Contact', 'd:deadline': '  ' }, note: 'Call me after 5' });
  assert.match(text, /\(not answered\)/);
  const r = parseReply('Hi!\n' + text + '\nthanks');
  assert.equal(r.rid, 'abc');
  assert.deepEqual(r.answers, { 'd:pages_screens': 'Home, About, Contact' });
  assert.equal(r.note, 'Call me after 5');
  assert.equal(parseReply('no code here'), null);
  assert.equal(parseReply('BRIEFREADY-REPLY:@@@'), null);
});

test('applyReply fills TBC fields, appends to filled ones, resolves vague terms', () => {
  let brief = buildBrief(analysis);
  const reply = { rid: 'x', answers: { 'd:pages_screens': '5 pages', 'd:budget': '$900', 'u:modern': 'Like stripe.com' }, note: 'n' };
  const { brief: out, applied } = applyReply(brief, reply);
  const f = Object.fromEntries(out.fields.map((x) => [x.id, x]));
  assert.equal(applied, 3);
  assert.equal(f.pages_screens.value, '5 pages');
  assert.equal(f.pages_screens.answered, true);
  assert.equal(f.budget.value, '$800; client clarified: $900'); // never silently overwritten
  assert.equal(out.openItems.length, 0);
  assert.deepEqual(out.clarifications, [{ term: 'modern', answer: 'Like stripe.com' }]);
  assert.equal(f.deadline.value, TBC);
});

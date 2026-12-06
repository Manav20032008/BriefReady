import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSegments, spansFromAnalysis } from './highlight.js';

const text = 'make a clean landing page asap';

test('splits text into plain and highlighted segments in order', () => {
  const seg = buildSegments(text, [
    { start: 15, end: 25, kind: 'confirmed', id: 'c-0' },
    { start: 7, end: 12, kind: 'unclear', id: 'u-0' },
  ]);
  assert.deepEqual(seg.map((s) => s.kind), ['plain', 'unclear', 'plain', 'confirmed', 'plain']);
  assert.equal(seg.map((s) => s.text).join(''), text);
});

test('overlaps and bad spans are skipped, text is never lost', () => {
  const seg = buildSegments(text, [
    { start: 7, end: 20, kind: 'confirmed', id: 'a' },
    { start: 10, end: 15, kind: 'unclear', id: 'b' },
    { start: -3, end: 4, kind: 'unclear', id: 'c' },
    { start: 5, end: 999, kind: 'unclear', id: 'd' },
  ]);
  assert.equal(seg.map((s) => s.text).join(''), text);
  assert.equal(seg.filter((s) => s.kind !== 'plain').length, 1);
});

test('spansFromAnalysis maps ids', () => {
  const spans = spansFromAnalysis({ confirmed: [{ span: [0, 4] }], unclear: [{ span: [5, 6] }, {}] });
  assert.deepEqual(spans.map((s) => s.id), ['c-0', 'u-0']);
});

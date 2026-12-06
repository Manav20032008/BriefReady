/**
 * Split `text` into plain / highlighted segments.
 * spans: [{ start, end, kind: 'confirmed' | 'unclear', id }]
 * Invalid or overlapping spans are skipped (earlier start wins) so rendering never breaks.
 */
export function buildSegments(text, spans) {
  const valid = (spans || [])
    .filter((s) => Number.isInteger(s.start) && Number.isInteger(s.end) && s.start >= 0 && s.end <= text.length && s.end > s.start)
    .sort((a, b) => a.start - b.start || b.end - a.end);

  const segments = [];
  let cursor = 0;
  for (const s of valid) {
    if (s.start < cursor) continue; // overlap
    if (s.start > cursor) segments.push({ kind: 'plain', text: text.slice(cursor, s.start) });
    segments.push({ kind: s.kind, id: s.id, text: text.slice(s.start, s.end) });
    cursor = s.end;
  }
  if (cursor < text.length) segments.push({ kind: 'plain', text: text.slice(cursor) });
  return segments;
}

/** Turn an analysis response into highlight spans with stable ids. */
export function spansFromAnalysis(analysis) {
  const spans = [];
  (analysis?.confirmed || []).forEach((c, i) => {
    if (c.span) spans.push({ start: c.span[0], end: c.span[1], kind: 'confirmed', id: `c-${i}` });
  });
  (analysis?.unclear || []).forEach((u, i) => {
    if (u.span) spans.push({ start: u.span[0], end: u.span[1], kind: 'unclear', id: `u-${i}` });
  });
  return spans;
}

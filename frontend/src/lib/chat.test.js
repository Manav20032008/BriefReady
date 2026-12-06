import test from 'node:test';
import assert from 'node:assert/strict';
import { formatQuestions } from './chat.js';

const qs = [
  { question: 'What is your budget?', priority: 'high' },
  { question: 'What is the deadline?', priority: 'high' },
  { question: 'How many revisions?', priority: 'medium' },
  { question: 'Any reference sites?', priority: 'low' },
];

test('whatsapp groups by priority with bold labels and continuous numbering', () => {
  const t = formatQuestions(qs, { channel: 'whatsapp', clientName: 'Asha' });
  assert.match(t, /^Hi Asha,/);
  assert.equal(t.match(/\*Most important\*/g).length, 1);
  assert.match(t, /\*Also needed\*\n3\. How many revisions\?/);
  assert.match(t, /\*If you can\*\n4\./);
});

test('email has subject and sign-off', () => {
  const t = formatQuestions(qs, { channel: 'email', freelancerName: 'Gopi' });
  assert.match(t, /^Subject: /);
  assert.match(t, /Thanks,\nGopi/);
  assert.match(t, /1\. What is your budget\?/);
});

test('plain shows priority tags; empty list gives empty string', () => {
  assert.match(formatQuestions(qs, { channel: 'plain' }), /1\. \[high\] What is your budget\?/);
  assert.equal(formatQuestions([], {}), '');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from './storage.js';

function fakeStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
}

test('save, list (newest first), remove, clear', async () => {
  const s = createStore(fakeStorage());
  s.save({ id: 'a', title: 'A' });
  await new Promise((r) => setTimeout(r, 5));
  s.save({ id: 'b', title: 'B' });
  assert.deepEqual(s.list().map((d) => d.id), ['b', 'a']);
  s.save({ id: 'a', title: 'A2' });
  assert.equal(s.list().length, 2);
  assert.equal(s.list()[0].title, 'A2');
  s.remove('a');
  assert.deepEqual(s.list().map((d) => d.id), ['b']);
  s.clear();
  assert.deepEqual(s.list(), []);
});

test('caps at 20 drafts and survives corrupt JSON / quota errors', () => {
  const st = fakeStorage();
  const s = createStore(st);
  for (let i = 0; i < 25; i++) s.save({ id: String(i) });
  assert.equal(s.list().length, 20);
  st.setItem('briefready:drafts:v1', '{not json');
  assert.deepEqual(s.list(), []);
  const full = { getItem: () => null, setItem: () => { throw new Error('quota'); }, removeItem() {} };
  assert.equal(createStore(full).save({ id: 'x' }), false);
});

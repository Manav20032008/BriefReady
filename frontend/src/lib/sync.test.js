import test from 'node:test';
import assert from 'node:assert/strict';
import { projectSignature, shouldApplyRemoteProject } from './sync.js';

const base = {
  id: 'prj_1',
  updated_at: '2026-12-01T00:00:00Z',
  status: 'active',
  messages: [{ id: 'm1' }],
  change_requests: [],
  previews: [],
  deliverables: [],
  briefs: [{ version: 1, freelancer_approved: true, client_approved: true }],
  progress: { percent: 20 },
  clarifications: [{ answer: 'yes' }],
};

test('shouldApplyRemoteProject ignores an identical snapshot', () => {
  assert.equal(shouldApplyRemoteProject(base, { ...base, messages: [{ id: 'm1' }] }), false);
});

test('shouldApplyRemoteProject accepts a newer message, brief, or different project id rules', () => {
  assert.equal(shouldApplyRemoteProject(base, { ...base, messages: [{ id: 'm1' }, { id: 'm2' }] }), true);
  assert.equal(shouldApplyRemoteProject(base, { ...base, updated_at: '2026-12-02T00:00:00Z' }), true);
  assert.equal(shouldApplyRemoteProject(base, { ...base, id: 'prj_2' }), false);
  assert.equal(shouldApplyRemoteProject(null, base), true);
  assert.notEqual(projectSignature(base), projectSignature({ ...base, progress: { percent: 40 } }));
});

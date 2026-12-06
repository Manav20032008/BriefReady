import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BRIEF_SECTIONS,
  STATUS_META,
  computePhaseStep,
  exportStructuredBriefMarkdown,
  filterProjectsByTab,
} from './platformHelpers.js';

test('computePhaseStep reflects project lifecycle phase accurately', () => {
  assert.equal(computePhaseStep({ status: 'requested' }), 1);
  assert.equal(computePhaseStep({ status: 'clarification' }), 2);
  assert.equal(computePhaseStep({ status: 'brief_review' }), 3);
  assert.equal(computePhaseStep({ status: 'active', previews: [] }), 4);
  assert.equal(computePhaseStep({ status: 'active', previews: [{ id: 'p1' }] }), 5);
  assert.equal(computePhaseStep({ status: 'completed', previews: [] }), 6);
});

test('exportStructuredBriefMarkdown includes all 8 sections and approval metadata', () => {
  const project = { title: 'NovaShop', client_name: 'Sarah', freelancer_name: 'Aarav', status: 'active' };
  const brief = {
    version: 2,
    freelancer_approved: true,
    client_approved: false,
    sections: {
      project_overview: 'Online store for handmade items.',
      objectives: 'Launch MVP.',
    },
  };
  const md = exportStructuredBriefMarkdown(project, brief);
  assert.match(md, /NovaShop — Project Brief \(v2\)/);
  assert.match(md, /Freelancer Approved:\*\* Yes/);
  assert.match(md, /Client Approved:\*\* Pending/);
  for (const sec of BRIEF_SECTIONS) {
    assert.ok(md.includes(`## ${sec.label}`), `Missing section ${sec.label}`);
  }
});

test('filterProjectsByTab groups projects by workflow stage', () => {
  const list = [
    { id: '1', status: 'requested' },
    { id: '2', status: 'clarification' },
    { id: '3', status: 'brief_review' },
    { id: '4', status: 'active' },
    { id: '5', status: 'completed' },
  ];
  assert.deepEqual(filterProjectsByTab(list, 'requests').map((p) => p.id), ['1']);
  assert.deepEqual(filterProjectsByTab(list, 'clarifications').map((p) => p.id), ['2', '3']);
  assert.deepEqual(filterProjectsByTab(list, 'active').map((p) => p.id), ['4']);
  assert.deepEqual(filterProjectsByTab(list, 'completed').map((p) => p.id), ['5']);
  assert.equal(filterProjectsByTab(list, 'all').length, 5);
  assert.ok(STATUS_META.requested);
});

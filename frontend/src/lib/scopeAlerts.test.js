import test from 'node:test';
import assert from 'node:assert/strict';
import { collectScopeAlerts } from './scopeAlerts.js';

test('collectScopeAlerts includes analysis risks, open questions, and pending changes', () => {
  const alerts = collectScopeAlerts({
    analysis: {
      risks: [
        { severity: 'high', title: 'Unbounded Budget Risk', detail: 'No budget yet.' },
        { severity: 'low', title: 'Minor wording', detail: 'Soft language.' },
      ],
    },
    clarifications: [
      { id: '1', answer: '' },
      { id: '2', answer: '   ' },
      { id: '3', answer: '' },
    ],
    change_requests: [
      { id: 'c1', status: 'pending', what_changed: 'Added a blog', timeline_impact: '+4 days' },
      { id: 'c2', status: 'approved', what_changed: 'Already shipped' },
    ],
  });

  assert.equal(alerts.length, 4);
  assert.equal(alerts[0].severity, 'high');
  assert.equal(alerts[1].severity, 'medium');
  assert.equal(alerts.find((a) => a.source === 'questions').detail.includes('3 clarification'), true);
  assert.equal(alerts.some((a) => a.id === 'change:c1'), true);
  assert.equal(alerts.some((a) => a.id === 'change:c2'), false);
});

test('collectScopeAlerts returns nothing for an empty project', () => {
  assert.deepEqual(collectScopeAlerts(null), []);
  assert.deepEqual(collectScopeAlerts({ clarifications: [{ answer: 'Done' }], change_requests: [] }), []);
});

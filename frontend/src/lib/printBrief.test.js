import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBriefPrintHtml } from './printBrief.js';

const project = {
  title: 'NovaShop <E-Commerce>',
  client_name: 'Sarah',
  freelancer_name: 'Aarav',
  status: 'active',
};

const brief = {
  version: 2,
  freelancer_approved: true,
  client_approved: false,
  sections: {
    project_overview: 'Sell products online.',
    objectives: 'Launch checkout.',
    functional_requirements: 'Cart & payments',
    technical_requirements: 'React',
    ui_ux_requirements: 'Mobile first',
    deliverables: 'Repo + docs',
    constraints: 'Budget $3,500',
    pending_decisions: 'Refund policy',
  },
};

test('buildBriefPrintHtml includes every brief section and escapes the title', () => {
  const html = buildBriefPrintHtml(project, brief);
  assert.match(html, /NovaShop &lt;E-Commerce&gt;/);
  assert.match(html, /Brief v2|v2/);
  assert.match(html, /Sell products online/);
  assert.match(html, /Refund policy/);
  assert.match(html, /Freelancer approved: Yes/);
  assert.match(html, /Client approved: Pending/);
  assert.equal(buildBriefPrintHtml(null, brief), '');
});

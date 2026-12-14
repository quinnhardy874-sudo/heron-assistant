const test = require('node:test');
const assert = require('node:assert');
const { newLead } = require('../lib/leads');
const { buildReport } = require('../lib/report');

const NOW = new Date('2026-12-21T13:00:00Z');
const at = (days, o) => ({ ...newLead({ source: 'Facebook ad', ...o }, new Date(NOW - days * 86400000)) });

test('counts, close rate, revenue and cost per booked job by source', () => {
  const leads = [
    at(1, { name: 'A' }), at(2, { name: 'B' }), at(3, { name: 'C' }),
    { ...at(2, { name: 'D', quote: 275, jobValue: 275 }), status: 'Done' }
  ];
  const r = buildReport(leads, [{ source: 'Facebook ad', amount: 35 }], NOW);
  const fb = r.rows.find(x => x.source === 'Facebook ad');
  assert.strictEqual(fb.leads, 4); assert.strictEqual(fb.booked, 1);
  assert.strictEqual(fb.revenue, 275); assert.strictEqual(fb.costPerBooked, 35);
  assert.strictEqual(r.newThisWeek, 4);
});

test('stop rule fires after $70 with fewer than 5 leads', () => {
  const r = buildReport([at(1, {}), at(2, {})], [{ source: 'Facebook ad', amount: 72 }], NOW);
  assert.match(r.killRule, /Stop rule/);
});

test('stop rule stays quiet under $70', () => {
  assert.strictEqual(buildReport([at(1, {})], [{ source: 'Facebook ad', amount: 40 }], NOW).killRule, null);
});

test('overdue: unpaid, quotes with no answer, and new leads nobody replied to', () => {
  const leads = [
    { ...at(10, { name: 'Robyn', jobValue: 720 }), status: 'Done', doneAt: new Date(NOW - 5 * 86400000).toISOString() },
    { ...at(5, {}), status: 'Quoted', quotedAt: new Date(NOW - 3 * 86400000).toISOString() },
    at(0.5, {})
  ];
  const r = buildReport(leads, [], NOW);
  assert.strictEqual(r.overdue.unpaid.length, 1); assert.strictEqual(r.owed, 720);
  assert.strictEqual(r.overdue.quotesNoAnswer, 1); assert.strictEqual(r.overdue.unansweredNew, 1);
});

test('empty table does not crash', () => {
  const r = buildReport([], [], NOW);
  assert.match(r.text, /New leads this week: 0/);
});

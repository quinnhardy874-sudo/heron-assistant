const test = require('node:test');
const assert = require('node:assert');
process.env.SIGNING_SECRET = 's'; delete process.env.NTFY_TOPIC;
const claude = require('../lib/claude');
const store = require('../lib/store');
const { handleNewLead } = require('../lib/leadbot');
const fixtures = require('./fixtures/leads.json');

function stub(parsedByText) {
  claude.setTransport(async body => {
    const user = body.messages[0].content;
    if (body.system.startsWith('Extract')) return JSON.stringify(parsedByText(user));
    return `Hi, it's Quinn. What's your address? I can look tomorrow at 3:45pm or Wednesday at 3:45pm, yes or no works.\n- Quinn, Heron Landscaping`;
  });
}

test('5 realistic leads: each gets a lead row, a pending draft, no invented prices', async () => {
  store.reset();
  stub(t => ({ name: 'Dana', contact: '410-555-0101', zip: '21212', address: '', service: 'leaf_cleanup', commercial: /commercial/.test(t) }));
  for (const f of fixtures) {
    const { lead, draft } = await handleNewLead(f, new Date('2026-12-14T20:00:00Z'));
    assert.strictEqual(lead.status, 'New');
    assert.strictEqual(draft.state, 'pending');
    assert.ok(!/\$\d/.test(draft.text), 'no price in first reply');
    assert.ok(draft.text.includes('Heron Landscaping'));
  }
  assert.strictEqual((await store.listLeads()).length, 5);
});

test('commercial lead is flagged; missing phone is flagged', async () => {
  store.reset();
  stub(() => ({ name: '', contact: '', zip: '', address: '', service: 'snow_removal', commercial: true }));
  const { draft } = await handleNewLead(fixtures[1]);
  assert.ok(draft.flags.some(f => f.includes('commercial')));
  assert.ok(draft.flags.some(f => f.includes('phone')));
});

test('if the model tries to quote a price, fall back to the safe template', async () => {
  store.reset();
  claude.setTransport(async body => body.system.startsWith('Extract') ? '{"name":"Pat","contact":"4105550188"}' : 'Sure, $200 works. - Quinn, Heron Landscaping');
  const { draft } = await handleNewLead(fixtures[3]);
  assert.ok(!/\$\d/.test(draft.text));
});

test('if Claude is down entirely, the lead is still saved with a template draft', async () => {
  store.reset();
  claude.setTransport(async () => { throw new Error('down'); });
  const { lead, draft } = await handleNewLead({ text: 'mow my lawn?', name: 'Pat', contact: '4105550188' });
  assert.ok(lead.id); assert.ok(draft.text.includes('address'));
});

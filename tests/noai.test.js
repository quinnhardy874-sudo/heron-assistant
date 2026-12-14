const test = require('node:test');
const assert = require('node:assert');
process.env.SIGNING_SECRET = 's'; delete process.env.NTFY_TOPIC; delete process.env.ANTHROPIC_API_KEY;
const claude = require('../lib/claude');
const store = require('../lib/store');
const { handleNewLead, quickParse } = require('../lib/leadbot');
const { handleQuote } = require('../lib/quotebot');
const { newLead } = require('../lib/leads');
const { runChasers } = require('../lib/chasers');
const fixtures = require('./fixtures/leads.json');

test.beforeEach(() => { store.reset(); claude.setTransport(null); });

test('no key: claude.available() is false', () => assert.strictEqual(claude.available(), false));

test('no key: lead still parsed (phone, zip, service) and drafted from the template', async () => {
  const { lead, draft } = await handleNewLead(fixtures[2]);
  assert.strictEqual(lead.contact, '4435550144');
  assert.strictEqual(lead.service, 'mulch');
  assert.ok(draft.text.includes('address') && draft.text.includes('Heron Landscaping'));
  assert.doesNotMatch(draft.text, /\$\d/);
});

test('quickParse: phone formats and zip', () => {
  assert.strictEqual(quickParse('call (410) 555-0101 in 21212').contact, '4105550101');
  assert.strictEqual(quickParse('410.555.0188, 21204').zip, '21204');
});

test('no key: manual pick gives the table price and a template text', async () => {
  const lead = newLead({ name: 'Dana Lee' }); await store.saveLead(lead);
  const r = await handleQuote({ service: 'leaf_cleanup', tier: 'townhouse_small', leadId: lead.id });
  assert.strictEqual(r.price, 275);
  assert.match(r.draft.text, /\$275/);
});

test('no key and no pick: asks Quinn to pick, quotes nothing', async () => {
  const r = await handleQuote({ images: [{ data: 'A' }] });
  assert.strictEqual(r.needsOwnerPrice, true);
  assert.strictEqual(r.price, undefined);
});

test('manual pick with no table price still refuses to quote', async () => {
  const r = await handleQuote({ service: 'snow_removal', tier: '4_8_in' });
  assert.strictEqual(r.needsOwnerPrice, true);
  assert.ok(r.flags.includes('needs insurance confirmed'));
});

test('no key: chasers still draft from templates', async () => {
  const T0 = new Date('2026-12-01T15:00:00Z');
  await store.saveLead({ ...newLead({ name: 'Dana Lee', quote: 275 }, T0), status: 'Quoted', quotedAt: T0.toISOString() });
  const r = await runChasers(new Date(T0.getTime() + 2 * 86400000));
  assert.strictEqual(r.drafted.length, 1);
});

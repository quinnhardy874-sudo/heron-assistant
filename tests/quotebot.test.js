const test = require('node:test');
const assert = require('node:assert');
process.env.SIGNING_SECRET = 's'; delete process.env.NTFY_TOPIC;
const claude = require('../lib/claude');
const store = require('../lib/store');
const { newLead } = require('../lib/leads');
const { handleQuote } = require('../lib/quotebot');

const img = [{ media_type: 'image/jpeg', data: 'AAAA' }];
const cls = o => JSON.stringify({ confidence: 0.9, hours: '1-2', risks: ['wire'], assumption: 'flat lot', ask: '', ...o });

function stub(classification, textReply) {
  claude.setTransport(async body => body.system.includes('classify') ? classification : textReply);
}

test('price comes from the table, not the model', async () => {
  store.reset(); const lead = newLead({ name: 'Dana Lee' }); await store.saveLead(lead);
  stub(cls({ service: 'leaf_cleanup', tier: 'townhouse_small' }), 'Hi Dana, leaves are $275. Want on the schedule?\n- Quinn, Heron Landscaping');
  const r = await handleQuote({ images: img, leadId: lead.id });
  assert.strictEqual(r.price, 275);
  assert.strictEqual(r.needsOwnerPrice, false);
  assert.match(r.draft.text, /\$275/);
});

test('model text with a different price is replaced by the safe template', async () => {
  store.reset(); const lead = newLead({ name: 'Dana' }); await store.saveLead(lead);
  stub(cls({ service: 'leaf_cleanup', tier: 'townhouse_small' }), 'It would be $199 for you.\n- Quinn, Heron Landscaping');
  const r = await handleQuote({ images: img, leadId: lead.id });
  assert.match(r.draft.text, /\$275/);
  assert.doesNotMatch(r.draft.text, /\$199/);
});

test('tier with no table price: asks Quinn, quotes nothing', async () => {
  stub(cls({ service: 'snow_removal', tier: '4_8_in' }), 'x');
  const r = await handleQuote({ images: img });
  assert.strictEqual(r.needsOwnerPrice, true);
  assert.ok(r.flags.includes('needs insurance confirmed'));
  assert.strictEqual(r.price, undefined);
});

test('low confidence: asks Quinn even if the table has a price', async () => {
  stub(cls({ service: 'leaf_cleanup', tier: 'standard', confidence: 0.4, ask: 'How big is the back yard?' }), 'x');
  const r = await handleQuote({ images: img });
  assert.strictEqual(r.needsOwnerPrice, true);
  assert.match(r.ask, /back yard/);
});

test('snow quote draft carries the insurance flag', async () => {
  store.reset(); const lead = newLead({ name: 'Pat' }); await store.saveLead(lead);
  stub(cls({ service: 'snow_removal', tier: '2_4_in' }), 'Snow is $120 per visit.\n- Quinn, Heron Landscaping');
  const r = await handleQuote({ images: img, leadId: lead.id });
  assert.deepStrictEqual(r.draft.flags, ['needs insurance confirmed']);
});

test('unknown service never produces a price', async () => {
  stub(cls({ service: 'unknown', tier: 'unknown', confidence: 0.2 }), 'x');
  const r = await handleQuote({ images: img });
  assert.strictEqual(r.needsOwnerPrice, true);
});

const test = require('node:test');
const assert = require('node:assert');
process.env.SIGNING_SECRET = 'test-secret';
const { sign, verify } = require('../lib/auth');
const pricing = require('../lib/pricing');
const { nextSlots } = require('../lib/slots');
const { newLead, applyPatch, applyApproval } = require('../lib/leads');
const store = require('../lib/store');
const { buildPayload } = require('../lib/notify');

test('signed links verify, tampered ones do not', () => {
  const s = sign('abc', 'send');
  assert.ok(verify('abc', 'send', s));
  assert.ok(!verify('abc', 'skip', s));
  assert.ok(!verify('abd', 'send', s));
  assert.ok(!verify('abc', 'send', ''));
});

test('pricing: table prices come back, missing prices refuse to quote', () => {
  assert.strictEqual(pricing.lookup('leaf_cleanup', 'light_coverage').price, 225);
  const snow = pricing.lookup('snow_removal', '4_8_in');
  assert.strictEqual(snow.ok, false);
  assert.ok(snow.flags.includes('needs insurance confirmed'));
  assert.strictEqual(pricing.lookup('mowing', 'x').ok, false);
  assert.strictEqual(pricing.lookup('lawn_mowing', 'any').ok, false);
});

test('slots: two future slots inside the configured windows', () => {
  const s = nextSlots(new Date('2026-12-14T20:00:00Z'));
  assert.strictEqual(s.length, 2);
  assert.ok(s.every(x => x.minutes >= 9 * 60 && x.minutes <= 18 * 60));
});

test('lead lifecycle stamps the timestamps the chasers need', () => {
  const t0 = new Date('2026-12-14T15:00:00Z');
  let l = newLead({ name: 'Dana', contact: '4105550101' }, t0);
  l = applyApproval(l, { kind: 'lead_reply' }, new Date('2026-12-14T15:07:00Z'));
  assert.strictEqual(l.replyMinutes, 7);
  l = applyPatch(l, { status: 'Quoted', quote: 275 }, t0);
  assert.ok(l.quotedAt);
  l = applyPatch(l, { status: 'Done' }, t0);
  assert.strictEqual(l.jobValue, 275);
  assert.throws(() => applyPatch(l, { status: 'Weird' }));
});

test('store round trip (memory fallback)', async () => {
  store.reset();
  const l = newLead({ name: 'Pat' });
  await store.saveLead(l);
  assert.strictEqual((await store.getLead(l.id)).name, 'Pat');
  assert.strictEqual((await store.listLeads()).length, 1);
});

test('push payload never puts the phone number in the message body', () => {
  process.env.NTFY_TOPIC = 't'; process.env.APP_URL = 'https://x.app';
  const p = buildPayload({ id: 'd1', kind: 'lead_reply', text: 'Hi', flags: [] }, { name: 'Dana', contact: '4105550101' });
  assert.ok(!JSON.stringify(p).includes('4105550101'));
  assert.strictEqual(p.actions.length, 3);
});

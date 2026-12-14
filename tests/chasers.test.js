const test = require('node:test');
const assert = require('node:assert');
process.env.SIGNING_SECRET = 's'; delete process.env.NTFY_TOPIC;
const claude = require('../lib/claude');
const store = require('../lib/store');
const { newLead, applyApproval } = require('../lib/leads');
const { runChasers } = require('../lib/chasers');

const T0 = new Date('2026-12-01T15:00:00Z');
const plus = d => new Date(T0.getTime() + d * 86400000);
const quoted = (o = {}) => ({ ...newLead({ name: 'Dana Lee', service: 'leaf_cleanup', quote: 275 }, T0), status: 'Quoted', quotedAt: T0.toISOString(), ...o });

test.beforeEach(() => { store.reset(); claude.setTransport(async () => 'Hi Dana, just checking on the $275 quote.\n- Quinn, Heron Landscaping'); });

test('quote chaser: nothing at 1 day, draft at 2 days', async () => {
  const l = quoted(); await store.saveLead(l);
  assert.strictEqual((await runChasers(plus(1))).drafted.length, 0);
  assert.strictEqual((await runChasers(plus(2))).drafted.length, 1);
});

test('does not stack a second pending draft', async () => {
  await store.saveLead(quoted());
  await runChasers(plus(2));
  const r = await runChasers(plus(2.5));
  assert.strictEqual(r.drafted.length, 0); assert.strictEqual(r.skipped, 1);
});

test('customer replied after the quote: no chase', async () => {
  await store.saveLead(quoted({ customerRepliedAt: plus(1).toISOString() }));
  assert.strictEqual((await runChasers(plus(3))).drafted.length, 0);
});

test('max 2 follow-ups, then Lost 3 days after the second', async () => {
  let l = quoted();
  await store.saveLead(l);
  await runChasers(plus(2));
  let d = (await store.listDrafts())[0];
  l = applyApproval(await store.getLead(l.id), d, plus(2)); await store.saveLead(l);
  assert.strictEqual(l.followUps, 1);
  await store.saveDraft({ ...d, state: 'approved' });
  await runChasers(plus(4));
  d = (await store.listDrafts()).find(x => x.state === 'pending');
  l = applyApproval(await store.getLead(l.id), d, plus(4)); await store.saveLead(l);
  await store.saveDraft({ ...d, state: 'approved' });
  assert.strictEqual(l.followUps, 2);
  assert.strictEqual((await runChasers(plus(5))).drafted.length, 0);
  const r = await runChasers(plus(7));
  assert.strictEqual(r.lost.length, 1);
  assert.strictEqual((await store.getLead(l.id)).status, 'Lost');
});

test('a draft quoting a wrong price is replaced by the template', async () => {
  claude.setTransport(async () => 'Still $199 if you want it.\n- Quinn, Heron Landscaping');
  await store.saveLead(quoted()); await runChasers(plus(2));
  const d = (await store.listDrafts())[0];
  assert.doesNotMatch(d.text, /\$199/);
});

test('kill switch turns the bot off', async () => {
  process.env.BOT_QUOTE_CHASER = 'false';
  await store.saveLead(quoted());
  assert.strictEqual((await runChasers(plus(5))).drafted.length, 0);
  delete process.env.BOT_QUOTE_CHASER;
});

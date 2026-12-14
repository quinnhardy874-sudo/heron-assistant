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

// ---- bot 4 ----
const done = (o = {}) => ({ ...newLead({ name: 'Robyn', service: 'mulch', quote: 720, jobValue: 720 }, T0), status: 'Done', doneAt: T0.toISOString(), ...o });

test('payment chaser: silent before day 3, polite at day 3', async () => {
  claude.setTransport(async () => 'Hi Robyn, quick reminder on the $720.\n- Quinn, Heron Landscaping');
  await store.saveLead(done());
  assert.strictEqual((await runChasers(plus(2.9))).drafted.length, 0);
  const r = await runChasers(plus(3));
  assert.deepStrictEqual(r.drafted.map(d => d.kind), ['pay_chase']);
});

test('paid jobs are never chased', async () => {
  await store.saveLead(done({ paid: true, paidAt: plus(1).toISOString() }));
  assert.ok((await runChasers(plus(10))).drafted.every(d => d.kind !== 'pay_chase'));
});

test('second reminder only at day 7+, then it stops', async () => {
  claude.setTransport(async () => 'Payment of $720 is overdue, please send today.\n- Quinn, Heron Landscaping');
  let l = done({ payReminders: 1, lastPayReminderAt: plus(3).toISOString() });
  await store.saveLead(l);
  assert.strictEqual((await runChasers(plus(6))).drafted.length, 0);
  assert.strictEqual((await runChasers(plus(7))).drafted.length, 1);
  store.reset();
  await store.saveLead({ ...l, payReminders: 2, lastPayReminderAt: plus(7).toISOString() });
  assert.strictEqual((await runChasers(plus(30))).drafted.length, 0);
});

test('payment text can only use the real amount', async () => {
  claude.setTransport(async () => 'You owe $999 now.\n- Quinn, Heron Landscaping');
  await store.saveLead(done()); await runChasers(plus(3));
  assert.doesNotMatch((await store.listDrafts())[0].text, /\$999/);
});

// ---- bot 5 ----
test('review ask: only after paid + 2 days, once', async () => {
  claude.setTransport(async () => 'Thanks Robyn! A quick review would help, and $50 off for a friend.\n- Quinn, Heron Landscaping');
  await store.saveLead(done({ paid: true, paidAt: T0.toISOString() }));
  assert.strictEqual((await runChasers(plus(1))).drafted.length, 0);
  const r = await runChasers(plus(2));
  assert.deepStrictEqual(r.drafted.map(d => d.kind), ['review_ask']);
  const l = (await store.listLeads())[0];
  await store.saveLead(applyApproval(l, { kind: 'review_ask' }, plus(2)));
  store.reset(); await store.saveLead({ ...l, reviewAskedAt: plus(2).toISOString() });
  assert.strictEqual((await runChasers(plus(20))).drafted.length, 0);
});

test('unpaid job gets a payment chase, never a review ask', async () => {
  await store.saveLead(done());
  const r = await runChasers(plus(5));
  assert.ok(r.drafted.every(d => d.kind === 'pay_chase'));
});

test('review text cannot invent other dollar amounts', async () => {
  claude.setTransport(async () => 'Thanks! $100 off for friends.\n- Quinn, Heron Landscaping');
  await store.saveLead(done({ paid: true, paidAt: T0.toISOString() })); await runChasers(plus(2));
  assert.doesNotMatch((await store.listDrafts())[0].text, /\$100/);
});

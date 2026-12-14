const test = require('node:test');
const assert = require('node:assert');
const store = require('../lib/store');
const { newLead } = require('../lib/leads');
const { verdict, suggestDays, buildEvent, bookJob } = require('../lib/scheduler');

const day = (o = {}) => ({ ymd: '2026-12-20', code: 1, precip: 10, tempF: 45, windMph: 8, ...o });

test('verdict: clear day is go', () => assert.strictEqual(verdict(day(), 'leaf_cleanup').level, 'go'));
test('verdict: likely rain reschedules outdoor jobs', () => assert.strictEqual(verdict(day({ code: 63, precip: 80 }), 'mulch').level, 'reschedule'));
test('verdict: snow reschedules a mulch job but NOT a snow removal job', () => {
  assert.strictEqual(verdict(day({ code: 73, precip: 90 }), 'mulch').level, 'reschedule');
  assert.strictEqual(verdict(day({ code: 73, precip: 90 }), 'snow_removal').level, 'go');
});
test('verdict: wind and 40% rain are caution', () => {
  assert.strictEqual(verdict(day({ windMph: 30 }), 'leaf_cleanup').level, 'caution');
  assert.strictEqual(verdict(day({ precip: 40 }), 'lawn_mowing').level, 'caution');
});
test('suggestDays: only later, go days', () => {
  const fc = [day({ ymd: '2026-12-20' }), day({ ymd: '2026-12-21', code: 63, precip: 90 }), day({ ymd: '2026-12-22' }), day({ ymd: '2026-12-23' }), day({ ymd: '2026-12-24' })];
  assert.deepStrictEqual(suggestDays(fc, '2026-12-20', 'mulch'), ['2026-12-22', '2026-12-23']);
});
test('event has address, price, weather, and Eastern time', () => {
  const ev = buildEvent({ name: 'Dana', service: 'leaf_cleanup', address: '1 Main St', quote: 275 }, '2026-12-20T14:00:00Z', 90, { level: 'go', reasons: [] });
  assert.match(ev.description, /\$275/); assert.match(ev.description, /GO/);
  assert.strictEqual(ev.location, '1 Main St'); assert.strictEqual(ev.start.timeZone, 'America/New_York');
});
test('bookJob: marks Booked, creates event, offers alternatives on a bad day', async () => {
  store.reset(); const l = newLead({ name: 'Dana', service: 'mulch', quote: 720 }); await store.saveLead(l);
  const fc = [day({ ymd: '2026-12-20', code: 65, precip: 95 }), day({ ymd: '2026-12-21' }), day({ ymd: '2026-12-22' })];
  const r = await bookJob({ leadId: l.id, start: '2026-12-20T15:00:00Z' }, {
    fetchForecast: async () => fc, insertEvent: async e => ({ eventId: 'e1', eventLink: 'x', newTokens: {} })
  });
  assert.strictEqual(r.lead.status, 'Booked');
  assert.strictEqual(r.weather.level, 'reschedule');
  assert.deepStrictEqual(r.rescheduleOptions, ['2026-12-21', '2026-12-22']);
});
test('bookJob still books if the weather service is down', async () => {
  store.reset(); const l = newLead({ name: 'Pat', service: 'lawn_mowing' }); await store.saveLead(l);
  const r = await bookJob({ leadId: l.id, start: '2026-12-20T15:00:00Z' }, { fetchForecast: async () => { throw new Error('down'); }, insertEvent: async () => ({ eventId: 'e2' }) });
  assert.strictEqual(r.lead.status, 'Booked'); assert.strictEqual(r.weather, null);
});

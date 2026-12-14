// The model picks a service+tier. THIS file turns that into a price. The model never invents numbers.
const table = require('../config/pricing.json');

function catalog() {
  return Object.entries(table.services).map(([key, s]) => ({
    service: key,
    tiers: Object.entries(s.tiers).map(([t, v]) => ({ tier: t, desc: v.desc }))
  }));
}

// Returns { ok, price, range, flags, label, desc } - ok=false means "ask Quinn for a number".
function lookup(service, tier) {
  const s = table.services[service];
  if (!s) return { ok: false, reason: `unknown service "${service}"`, flags: [] };
  const t = s.tiers[tier];
  if (!t) return { ok: false, reason: `unknown tier "${tier}" for ${service}`, flags: [] };
  const flags = [];
  if (s.needsInsurance && !table.insuranceCleared) flags.push('needs insurance confirmed');
  if (t.price == null) {
    return { ok: false, reason: 'no price in table', range: t.range || null, flags, label: s.label, desc: t.desc };
  }
  return { ok: true, price: Math.max(t.price, table.minimumQuote || 0), floor: t.floor || null, flags, label: s.label, desc: t.desc };
}

const insuranceCleared = () => !!table.insuranceCleared;

module.exports = { catalog, lookup, insuranceCleared, table };

// Job + size list for the app's dropdowns (prices stay server-side until a quote is built).
const { requireKey } = require('../lib/auth');
const { table } = require('../lib/pricing');

module.exports = async (req, res) => {
  if (!requireKey(req, res)) return;
  res.json({
    services: Object.entries(table.services).map(([key, s]) => ({
      key, label: s.label,
      tiers: Object.entries(s.tiers).map(([t, v]) => ({ key: t, desc: v.desc, hasPrice: v.price != null }))
    }))
  });
};

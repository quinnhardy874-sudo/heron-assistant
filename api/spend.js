// Ad spend by source, entered by hand (or by a future ad-sync). POST {source, amount}; GET lists.
const store = require('../lib/store');
const { requireKey } = require('../lib/auth');
const { SOURCES } = require('../lib/leads');

module.exports = async (req, res) => {
  if (!requireKey(req, res)) return;
  if (req.method === 'GET') return res.json({ spend: await store.listSpend() });
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const { source, amount } = req.body || {};
  if (!SOURCES.includes(source) || !(Number(amount) >= 0)) return res.status(400).json({ error: 'valid source and amount required' });
  res.json({ spend: await store.setSpend(source, amount) });
};

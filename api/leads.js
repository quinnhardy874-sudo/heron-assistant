// POST: new lead (paste text) -> draft + push.  GET: list.  PATCH ?id=: update status/quote/paid etc.
const store = require('../lib/store');
const { requireKey } = require('../lib/auth');
const { enabled } = require('../lib/flags');
const { handleNewLead } = require('../lib/leadbot');
const { applyPatch } = require('../lib/leads');

module.exports = async (req, res) => {
  if (!requireKey(req, res)) return;
  try {
    if (req.method === 'GET') {
      const leads = (await store.listLeads()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return res.json({ leads });
    }
    if (req.method === 'POST') {
      if (!enabled('LEAD_RESPONDER')) return res.status(503).json({ error: 'lead responder is turned off' });
      const { text } = req.body || {};
      if (!text || !String(text).trim()) return res.status(400).json({ error: 'text required' });
      return res.json(await handleNewLead(req.body));
    }
    if (req.method === 'PATCH') {
      const lead = await store.getLead(req.query.id);
      if (!lead) return res.status(404).json({ error: 'not found' });
      const next = applyPatch(lead, req.body || {});
      await store.saveLead(next);
      return res.json({ lead: next });
    }
    res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

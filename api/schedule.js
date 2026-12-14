const { requireKey } = require('../lib/auth');
const { enabled } = require('../lib/flags');
const { bookJob } = require('../lib/scheduler');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!requireKey(req, res)) return;
  if (!enabled('SCHEDULER')) return res.status(503).json({ error: 'scheduler is turned off' });
  try {
    const { leadId, start, durationMin, tokens } = req.body || {};
    if (!leadId || !start || Number.isNaN(new Date(start).getTime())) return res.status(400).json({ error: 'leadId and valid start required' });
    res.json(await bookJob({ leadId, start, durationMin, tokens }));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

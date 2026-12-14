const { requireKey } = require('../lib/auth');
const { enabled } = require('../lib/flags');
const { handleQuote } = require('../lib/quotebot');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!requireKey(req, res)) return;
  if (!enabled('QUOTE')) return res.status(503).json({ error: 'quote bot is turned off' });
  try {
    const { images, note, leadId, serviceHint, service, tier } = req.body || {};
    const manual = service && tier;
    if (!manual && (!Array.isArray(images) || !images.length)) return res.status(400).json({ error: 'choose a job and size, or send a photo' });
    res.json(await handleQuote({ images: images || [], note, leadId, serviceHint, service, tier }));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// Keeps the Anthropic key on the server. Used by the existing Price/Schedule screens.
const { ask } = require('../lib/claude');
const { requireKey } = require('../lib/auth');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!requireKey(req, res)) return;
  if (!require('../lib/claude').available()) return res.status(503).json({ error: 'AI is off (no key). Use the manual pickers.' });
  try {
    const { system, messages, max_tokens } = req.body || {};
    if (!Array.isArray(messages)) return res.status(400).json({ error: 'messages required' });
    const text = await ask({ system, messages, maxTokens: Math.min(max_tokens || 1000, 2000) });
    res.json({ text });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

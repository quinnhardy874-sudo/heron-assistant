// GET ?id=: read a draft for editing.  PATCH ?id=: edit its text (still needs the Text it tap).
const store = require('../lib/store');
const { requireKey, sign } = require('../lib/auth');

module.exports = async (req, res) => {
  if (!requireKey(req, res)) return;
  const draft = await store.getDraft(req.query.id);
  if (!draft) return res.status(404).json({ error: 'not found' });
  if (req.method === 'PATCH') {
    const text = String((req.body || {}).text || '').trim();
    if (!text) return res.status(400).json({ error: 'text required' });
    const next = { ...draft, text, edited: true };
    await store.saveDraft(next);
    return res.json({ draft: next, sendSig: sign(next.id, 'send') });
  }
  res.json({ draft, sendSig: sign(draft.id, 'send') });
};

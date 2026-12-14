// Monday-morning report pushed to Quinn's phone.
const { requireCron } = require('../../lib/auth');
const { enabled } = require('../../lib/flags');
const store = require('../../lib/store');
const { buildReport } = require('../../lib/report');
const { notifyText } = require('../../lib/notify');

module.exports = async (req, res) => {
  if (!requireCron(req, res)) return;
  if (!enabled('WEEKLY_REPORT')) return res.status(503).json({ error: 'weekly report is turned off' });
  try {
    const r = buildReport(await store.listLeads(), await store.listSpend());
    const pushed = await notifyText('Heron weekly report', r.text);
    res.json({ ...r, pushed });
  } catch (err) { res.status(500).json({ error: err.message }); }
};

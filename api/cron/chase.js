// Vercel cron (see vercel.json): daily follow-up / payment / review drafts.
const { requireCron } = require('../../lib/auth');
const { runChasers } = require('../../lib/chasers');

module.exports = async (req, res) => {
  if (!requireCron(req, res)) return;
  try { res.json(await runChasers()); } catch (err) { res.status(500).json({ error: err.message }); }
};

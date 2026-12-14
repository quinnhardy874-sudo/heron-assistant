const crypto = require('crypto');

function secret() {
  const s = process.env.SIGNING_SECRET;
  if (!s) throw new Error('SIGNING_SECRET is not set');
  return s;
}

// Signed one-tap links for push-notification buttons (no API key in the URL).
function sign(id, action) {
  return crypto.createHmac('sha256', secret()).update(`${id}:${action}`).digest('hex').slice(0, 32);
}
function verify(id, action, sig) {
  if (!sig) return false;
  const good = Buffer.from(sign(id, action));
  const given = Buffer.from(String(sig));
  return good.length === given.length && crypto.timingSafeEqual(good, given);
}

// API routes called by the app need the shared key in a header.
function requireKey(req, res) {
  const key = process.env.HERON_API_KEY;
  const given = req.headers['x-heron-key'];
  if (!key || !given || given.length !== key.length ||
      !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(key))) {
    res.status(401).json({ error: 'Unauthorized' });
    return false;
  }
  return true;
}

// Vercel cron sends: Authorization: Bearer <CRON_SECRET>
function requireCron(req, res) {
  const s = process.env.CRON_SECRET;
  if (!s || req.headers.authorization !== `Bearer ${s}`) {
    res.status(401).json({ error: 'Unauthorized' });
    return false;
  }
  return true;
}

module.exports = { sign, verify, requireKey, requireCron };

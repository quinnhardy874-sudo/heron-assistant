// One-tap approval pages linked from the push notification. Signed links, no API key in the URL.
const store = require('../lib/store');
const { verify } = require('../lib/auth');
const { applyApproval } = require('../lib/leads');

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const page = body => `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{font-family:system-ui;background:#111a0e;color:#f5f0e8;margin:0;padding:24px;line-height:1.4}
.box{max-width:480px;margin:0 auto}pre{white-space:pre-wrap;background:#1c2a17;padding:14px;border-radius:10px;font-family:inherit}
a.btn,button{display:block;width:100%;box-sizing:border-box;text-align:center;background:#6dbf5e;color:#111;font-weight:700;padding:16px;border:0;border-radius:10px;font-size:17px;margin:10px 0;text-decoration:none}
.warn{background:#5a1d1d;padding:12px;border-radius:10px}</style></head><body><div class="box">${body}</div></body></html>`;

module.exports = async (req, res) => {
  const { id, action, sig, ack } = req.query;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  if (!id || !['send', 'skip'].includes(action) || !verify(id, action, sig)) {
    return res.status(403).send(page('<h2>Link not valid</h2>'));
  }
  const draft = await store.getDraft(id);
  if (!draft) return res.status(404).send(page('<h2>Draft not found</h2>'));
  const lead = await store.getLead(draft.leadId);

  if (action === 'skip') {
    if (draft.state === 'pending') await store.saveDraft({ ...draft, state: 'skipped' });
    return res.status(200).send(page('<h2>Skipped</h2>'));
  }

  // Customer-facing text about a flagged service (e.g. snow with no insurance) needs a second, deliberate tap.
  if (draft.flags && draft.flags.length && ack !== '1') {
    return res.status(200).send(page(`<h2>Hold on</h2><div class="warn">Flags: ${esc(draft.flags.join(', '))}.<br>
      Only continue if you have confirmed this is covered.</div><pre>${esc(draft.text)}</pre>
      <a class="btn" href="?id=${esc(id)}&action=send&sig=${esc(sig)}&ack=1">I confirmed it, continue</a>`));
  }

  if (draft.state === 'pending' && lead) {
    await store.saveDraft({ ...draft, state: 'approved', approvedAt: new Date().toISOString() });
    await store.saveLead(applyApproval(lead, draft));
  }
  const sms = `sms:${encodeURIComponent((lead && lead.contact) || '')}?&body=${encodeURIComponent(draft.text)}`;
  res.status(200).send(page(`<h2>Ready to send</h2><pre>${esc(draft.text)}</pre>
    <a class="btn" href="${esc(sms)}">Open in Messages</a>
    <script>setTimeout(function(){location.href=${JSON.stringify(sms)}},400)</script>`));
};

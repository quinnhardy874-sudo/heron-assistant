// Push alerts to Quinn's phone through ntfy (free, no account). Topic name = secret, keep it unguessable.
const { sign } = require('./auth');

const appUrl = () => (process.env.APP_URL || '').replace(/\/$/, '');

function draftLink(id, action, extra = '') {
  return `${appUrl()}/api/draft?id=${id}&action=${action}&sig=${sign(id, action)}${extra}`;
}

// Build the ntfy payload (pure, testable). Customer contact info is NOT put in the message body.
function buildPayload(draft, lead) {
  const flagged = draft.flags && draft.flags.length;
  return {
    topic: process.env.NTFY_TOPIC,
    title: `${draft.kindLabel || draft.kind}: ${lead.name || 'New lead'}${flagged ? ' ⚠' : ''}`,
    message: `${draft.text}${flagged ? `\n\nFLAGS: ${draft.flags.join(', ')}` : ''}`,
    priority: draft.kind === 'lead_reply' ? 4 : 3,
    actions: [
      { action: 'view', label: 'Text it', url: draftLink(draft.id, 'send'), clear: true },
      { action: 'view', label: 'Edit', url: `${appUrl()}/?draft=${draft.id}` },
      { action: 'http', label: 'Skip', url: draftLink(draft.id, 'skip'), method: 'POST', clear: true }
    ]
  };
}

async function notifyDraft(draft, lead) {
  if (!process.env.NTFY_TOPIC) return { sent: false, reason: 'NTFY_TOPIC not set' };
  const res = await fetch('https://ntfy.sh/', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(buildPayload(draft, lead))
  });
  return { sent: res.ok };
}

async function notifyText(title, message) {
  if (!process.env.NTFY_TOPIC) return { sent: false, reason: 'NTFY_TOPIC not set' };
  const res = await fetch('https://ntfy.sh/', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ topic: process.env.NTFY_TOPIC, title, message })
  });
  return { sent: res.ok };
}

module.exports = { buildPayload, notifyDraft, notifyText, draftLink };

// Lead lifecycle rules. Status values: New, Quoted, Booked, Done, Lost.
const STATUSES = ['New', 'Quoted', 'Booked', 'Done', 'Lost'];
const SOURCES = ['Facebook ad', 'Facebook organic', 'Nextdoor', 'Door hanger', 'Referral', 'Google', 'Other'];
const { uid } = require('./store');

function newLead(f = {}, now = new Date()) {
  return {
    id: uid(),
    date: now.toISOString().slice(0, 10),
    createdAt: now.toISOString(),
    name: f.name || '', contact: f.contact || '', zip: f.zip || '', address: f.address || '',
    source: SOURCES.includes(f.source) ? f.source : 'Other',
    service: f.service || '', quote: f.quote ?? null, jobValue: f.jobValue ?? null,
    status: 'New', paid: false, nextStep: f.nextStep || 'Reply with address ask + 2 time slots',
    notes: f.notes || '',
    firstReplyAt: null, replyMinutes: null, customerRepliedAt: null,
    quotedAt: null, bookedAt: null, doneAt: null, paidAt: null,
    followUps: 0, lastFollowUpAt: null, payReminders: 0, lastPayReminderAt: null, reviewAskedAt: null
  };
}

// Manual updates from the app. Stamps the timestamps the chaser bots depend on.
function applyPatch(lead, patch, now = new Date()) {
  const iso = now.toISOString();
  const next = { ...lead };
  const allowed = ['name', 'contact', 'zip', 'address', 'source', 'service', 'quote', 'jobValue', 'nextStep', 'notes'];
  for (const k of allowed) if (patch[k] !== undefined) next[k] = patch[k];
  if (patch.customerReplied) next.customerRepliedAt = iso;
  if (patch.paid === true && !next.paid) { next.paid = true; next.paidAt = iso; }
  if (patch.status && patch.status !== next.status) {
    if (!STATUSES.includes(patch.status)) throw new Error(`bad status ${patch.status}`);
    next.status = patch.status;
    if (patch.status === 'Quoted') next.quotedAt = next.quotedAt || iso;
    if (patch.status === 'Booked') next.bookedAt = iso;
    if (patch.status === 'Done') { next.doneAt = iso; if (next.jobValue == null) next.jobValue = next.quote; }
  }
  return next;
}

// What actually changes once Quinn taps "Text it" (skipped drafts change nothing).
function applyApproval(lead, draft, now = new Date()) {
  const iso = now.toISOString();
  const next = { ...lead };
  switch (draft.kind) {
    case 'lead_reply':
      if (!next.firstReplyAt) {
        next.firstReplyAt = iso;
        next.replyMinutes = Math.max(0, Math.round((now - new Date(next.createdAt)) / 60000));
      }
      next.nextStep = 'Waiting on address / time slot';
      break;
    case 'quote_text':
      next.status = 'Quoted'; next.quotedAt = iso;
      if (draft.price != null) next.quote = draft.price;
      next.nextStep = 'Waiting on customer answer to quote';
      break;
    case 'quote_chase':
      next.followUps += 1; next.lastFollowUpAt = iso; next.nextStep = `Follow-up ${next.followUps} sent`;
      break;
    case 'pay_chase':
      next.payReminders += 1; next.lastPayReminderAt = iso; next.nextStep = `Payment reminder ${next.payReminders} sent`;
      break;
    case 'review_ask':
      next.reviewAskedAt = iso; next.nextStep = 'Review/referral asked';
      break;
  }
  return next;
}

module.exports = { STATUSES, SOURCES, newLead, applyPatch, applyApproval };

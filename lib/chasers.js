// Bots 3-5: daily check of the leads table -> drafts for follow-ups, payment reminders, review asks.
// Each rule is a pure function of (lead, now) so it is easy to test. Rules never send anything.
const claude = require('./claude');
const store = require('./store');
const notify = require('./notify');
const { enabled } = require('./flags');
const { VOICE, withSignature } = require('./voice');

const DAY = 86400000;
const days = (iso, now) => (now - new Date(iso)) / DAY;
const first = l => (l.name || '').split(' ')[0];

const RULES = [];

// ---- Bot 3: quote chaser ----------------------------------------------------------------
// Quoted 2+ days ago, customer silent: follow up (max 2, 2 days apart). 3 days after the 2nd with no reply: mark Lost.
RULES.push({
  bot: 'QUOTE_CHASER', kind: 'quote_chase', label: 'Quote follow-up',
  due(lead, now) {
    if (lead.status !== 'Quoted' || !lead.quotedAt) return null;
    const silentSince = lead.customerRepliedAt && new Date(lead.customerRepliedAt) > new Date(lead.lastFollowUpAt || lead.quotedAt);
    if (silentSince) return null;
    if (lead.followUps >= 2) {
      return days(lead.lastFollowUpAt, now) >= 3 ? { action: 'lose' } : null;
    }
    const since = lead.lastFollowUpAt || lead.quotedAt;
    return days(since, now) >= 2 ? { action: 'draft', n: lead.followUps + 1 } : null;
  },
  task(lead, due) {
    return `Customer ${first(lead) || 'there'} was quoted ${lead.quote ? '$' + lead.quote : 'a price'} for ${lead.service || 'the job'} and has not answered.
This is follow-up ${due.n} of 2. ${due.n === 1 ? 'Light check-in, offer to answer questions.' : 'Last gentle nudge, say no pressure and the quote still stands for now.'}
${lead.quote ? 'You may repeat the price $' + lead.quote + ' exactly, or leave it out.' : 'Do not mention any price.'}`;
  },
  fallback(lead, due) {
    return due.n === 1
      ? `Hi ${first(lead) || 'there'}, it's Quinn with Heron Landscaping. Just checking in on the quote. Any questions I can answer?`
      : `Hi ${first(lead) || 'there'}, Quinn again. No pressure at all, just let me know if you'd still like to get on the schedule.`;
  }
});

// ---- Bot 4: payment chaser --------------------------------------------------------------
// Done + unpaid 3 days: polite reminder. 7 days: firmer. After that it stops (the weekly report lists it).
RULES.push({
  bot: 'PAYMENT_CHASER', kind: 'pay_chase', label: 'Payment reminder',
  due(lead, now) {
    if (lead.status !== 'Done' || lead.paid || !lead.doneAt) return null;
    const age = days(lead.doneAt, now);
    if (lead.payReminders === 0 && age >= 3) return { action: 'draft', n: 1 };
    if (lead.payReminders === 1 && age >= 7 && days(lead.lastPayReminderAt, now) >= 2) return { action: 'draft', n: 2 };
    return null;
  },
  task(lead, due) {
    const amt = lead.jobValue != null ? `$${lead.jobValue}` : null;
    return `${first(lead) || 'The customer'} has not paid for finished work (${lead.service || 'the job'}).
${due.n === 1 ? 'Friendly, brief reminder. Ask them to pay today and say thanks.' : 'Firm but polite second reminder. Say payment is now overdue and ask for same-day payment. No threats.'}
${amt ? 'The amount owed is ' + amt + ' (use exactly this).' : 'Do not state any amount.'}`;
  },
  fallback(lead, due) {
    const amt = lead.jobValue != null ? ` ($${lead.jobValue})` : '';
    return due.n === 1
      ? `Hi ${first(lead) || 'there'}, it's Quinn with Heron Landscaping. Quick reminder about the payment${amt} for the work we finished. Could you take care of it today? Thanks!`
      : `Hi ${first(lead) || 'there'}, Quinn again. The payment${amt} is now past due. Please send it today so we can close this out. Thank you.`;
  }
});

// ---- Bot 5: review / referral asker -----------------------------------------------------
// Done AND paid 2+ days ago, never asked: one friendly ask with the $50 mutual referral offer.
RULES.push({
  bot: 'REVIEW_ASKER', kind: 'review_ask', label: 'Review + referral ask',
  due(lead, now) {
    if (lead.status !== 'Done' || !lead.paid || !lead.paidAt || lead.reviewAskedAt) return null;
    return days(lead.paidAt, now) >= 2 ? { action: 'draft', n: 1 } : null;
  },
  task(lead) {
    const link = process.env.REVIEW_LINK ? `Include this review link exactly: ${process.env.REVIEW_LINK}` : 'Do not include any link.';
    return `Thank ${first(lead) || 'the customer'} for the ${lead.service || 'job'} and ask for a short Google review. Also say that if they send a friend our way, both of them get $50 off. ${link}
Do not mention any other dollar amount.`;
  },
  fallback(lead) {
    return `Hi ${first(lead) || 'there'}, it's Quinn with Heron Landscaping. Thanks again for having us out! If you have a minute, a quick review would mean a lot. And if you send a friend our way, you both get $50 off.${process.env.REVIEW_LINK ? ' ' + process.env.REVIEW_LINK : ''}`;
  }
});

async function draftText(rule, lead, due) {
  try {
    const text = await claude.ask({ system: VOICE, messages: [{ role: 'user', content: rule.task(lead, due) }], maxTokens: 250 });
    const prices = (text.match(/\$\s?[\d,]+/g) || []).map(p => p.replace(/[\s,$]/g, ''));
    const allowed = [lead.quote, lead.jobValue, 50].filter(v => v != null).map(String);
    if (prices.some(p => !allowed.includes(p))) throw new Error('unexpected price');
    return withSignature(text);
  } catch {
    return withSignature(rule.fallback(lead, due));
  }
}

async function runChasers(now = new Date()) {
  const out = { drafted: [], lost: [], skipped: 0 };
  const leads = await store.listLeads();
  const drafts = await store.listDrafts();
  for (const lead of leads) {
    for (const rule of RULES) {
      if (!enabled(rule.bot)) continue;
      const due = rule.due(lead, now);
      if (!due) continue;
      if (due.action === 'lose') {
        const next = { ...lead, status: 'Lost', nextStep: 'Auto-marked Lost: no reply after 2 follow-ups (reply flips it back)' };
        await store.saveLead(next);
        out.lost.push(lead.id);
        continue;
      }
      // never stack a second pending draft of the same kind for the same lead
      if (drafts.some(d => d.leadId === lead.id && d.kind === rule.kind && d.state === 'pending')) { out.skipped++; continue; }
      const draft = {
        id: store.uid(), leadId: lead.id, kind: rule.kind, kindLabel: rule.label,
        text: await draftText(rule, lead, due), flags: [], state: 'pending', createdAt: now.toISOString()
      };
      await store.saveDraft(draft);
      await notify.notifyDraft(draft, lead);
      out.drafted.push({ leadId: lead.id, kind: rule.kind });
    }
  }
  return out;
}

module.exports = { runChasers, RULES };

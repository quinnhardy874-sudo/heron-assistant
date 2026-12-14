// Bot 1: pasted/forwarded lead -> parsed lead -> drafted first reply -> push to Quinn.
const claude = require('./claude');
const store = require('./store');
const { newLead } = require('./leads');
const { VOICE, withSignature } = require('./voice');
const { nextSlots } = require('./slots');
const notify = require('./notify');

const PARSE_SYSTEM = `Extract lead details from a customer's message for a landscaping business. Return ONLY JSON:
{"name":"","contact":"phone digits only, or empty","zip":"5 digits or empty","address":"","service":"one of: leaf_cleanup, snow_removal, root_removal, bed_weeding, mulch, lawn_mowing, full_cleanup, holiday_lights, other","commercial":false}
Use empty strings when unknown. Never guess a phone number or address.`;

function fallbackReply(lead, slots) {
  const s = slots.map(x => x.label).join(' or ');
  return `Hi${lead.name ? ' ' + lead.name.split(' ')[0] : ''}, it's Quinn with Heron Landscaping. Can you send your address? I can come take a look ${s}, just reply yes or no. ${'- Quinn, Heron Landscaping'}`;
}

async function draftReply(lead, rawText, slots) {
  const task = `A new lead wrote: """${rawText}"""
Write the first reply. Ask for their street address, and offer exactly these two times to come look: ${slots.map(s => s.label).join(' OR ')}.
Make it easy to answer with yes or no. Do NOT mention any price.`;
  try {
    const text = await claude.ask({ system: VOICE, messages: [{ role: 'user', content: task }], maxTokens: 300 });
    if (/\$\d/.test(text)) throw new Error('model quoted a price'); // rule: bots never invent prices
    return withSignature(text);
  } catch {
    return fallbackReply(lead, slots);
  }
}

// No-model extraction: phone and zip are easy to pull out with plain rules.
function quickParse(text) {
  const phone = (text.match(/(?:\+?1[\s.-]?)?\(?(\d{3})\)?[\s.-]?(\d{3})[\s.-]?(\d{4})/) || []).slice(1).join('');
  const zip = (text.match(/\b(21\d{3})\b/) || [])[1] || '';
  const svc = [['snow', 'snow_removal'], ['leaf', 'leaf_cleanup'], ['leaves', 'leaf_cleanup'], ['mulch', 'mulch'], ['mow', 'lawn_mowing'],
    ['root', 'root_removal'], ['weed', 'bed_weeding'], ['light', 'holiday_lights'], ['cleanup', 'full_cleanup']]
    .find(([k]) => text.toLowerCase().includes(k));
  return { contact: phone, zip, service: svc ? svc[1] : '', commercial: /commercial|propert(y|ies)|lots?\b/i.test(text) };
}

async function handleNewLead({ text, source, name, contact, zip }, now = new Date()) {
  let parsed = quickParse(text);
  if (claude.available()) try { parsed = { ...parsed, ...Object.fromEntries(Object.entries(await claude.askJson({ system: PARSE_SYSTEM, messages: [{ role: 'user', content: text }], maxTokens: 300 })).filter(([, v]) => v)) }; } catch { /* keep the plain-rule result */ }
  const lead = newLead({
    source, name: name || parsed.name, contact: (contact || parsed.contact || '').replace(/\D/g, ''),
    zip: zip || parsed.zip, address: parsed.address, service: parsed.service === 'other' ? '' : parsed.service,
    notes: text.slice(0, 500)
  }, now);
  const flags = [];
  if (parsed.commercial) flags.push('commercial lead: verify ownership before quoting');
  if (!lead.contact) flags.push('no phone number captured');
  const slots = nextSlots(now);
  const draft = {
    id: store.uid(), leadId: lead.id, kind: 'lead_reply', kindLabel: 'New lead',
    text: await draftReply(lead, text, slots), flags, state: 'pending', createdAt: now.toISOString()
  };
  await store.saveLead(lead);
  await store.saveDraft(draft);
  const pushed = await notify.notifyDraft(draft, lead);
  return { lead, draft, pushed };
}

module.exports = { handleNewLead, draftReply, quickParse };

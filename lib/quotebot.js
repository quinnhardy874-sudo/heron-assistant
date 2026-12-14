// Bot 2: photos + note -> model picks service/tier -> CODE sets the price from config/pricing.json.
const claude = require('./claude');
const store = require('./store');
const pricing = require('./pricing');
const { VOICE, withSignature } = require('./voice');
const notify = require('./notify');

const CONFIDENCE_MIN = 0.6;

const CLASSIFY_SYSTEM = `You help Heron Landscaping (Towson, MD) classify a job from photos and notes so a price can be looked up.
You do NOT set prices. Pick one service and one tier from this catalog (exact keys):
${JSON.stringify(pricing.catalog())}
Return ONLY JSON:
{"service":"key","tier":"key","confidence":0.0-1.0,"hours":"X-Y","risks":["..."],"assumption":"the single biggest assumption you made","ask":"one question for Quinn if confidence is low, else empty"}
If nothing fits, use service "unknown" and tier "unknown" with low confidence.`;

function templateText(name, label, price) {
  return `Hi${name ? ' ' + name.split(' ')[0] : ''}, it's Quinn with Heron Landscaping. ${label.split(' (')[0]} for your place would be $${price}. Want me to get you on the schedule?\n- Quinn, Heron Landscaping`;
}

async function customerText(lead, label, price) {
  if (!claude.available()) return templateText(lead.name, label, price);
  const task = `Write the customer text quoting "${label}" at exactly $${price}. Customer name: ${lead.name || 'unknown'}. End by asking if they want to be put on the schedule. Use the price exactly once. Do not mention scope details not listed here.`;
  try {
    const text = await claude.ask({ system: VOICE, messages: [{ role: 'user', content: task }], maxTokens: 250 });
    const prices = text.match(/\$\s?[\d,]+/g) || [];
    const ok = prices.length === 1 && prices[0].replace(/[\s,$]/g, '') === String(price);
    return ok ? withSignature(text) : templateText(lead.name, label, price);
  } catch {
    return templateText(lead.name, label, price);
  }
}

// images: [{ media_type, data(base64) }], leadId optional
async function handleQuote({ images = [], note = '', leadId, serviceHint, service, tier }, now = new Date()) {
  const lead = (leadId && await store.getLead(leadId)) || { id: null, name: '' };
  // Manual mode: Quinn picked job + size, or there is no model key. No AI involved at all.
  const manual = !!(service && tier) || !claude.available();
  if (manual && !(service && tier)) {
    return { needsOwnerPrice: true, flags: [], risks: [], assumption: '', hours: '', service: '', tier: '',
      ask: 'AI is off. Pick the job and size from the list.', reason: 'no model key' };
  }
  const content = [
    ...images.slice(0, 6).map(i => ({ type: 'image', source: { type: 'base64', media_type: i.media_type || 'image/jpeg', data: i.data } })),
    { type: 'text', text: `Job note: ${note || 'none'}\nService hint: ${serviceHint || 'none'}` }
  ];
  const cls = manual
    ? { service, tier, confidence: 1, hours: '', risks: [], assumption: 'You chose the job and size', ask: '' }
    : await claude.askJson({ system: CLASSIFY_SYSTEM, messages: [{ role: 'user', content }], maxTokens: 500 });
  const found = pricing.lookup(cls.service, cls.tier);
  const lowConfidence = !(cls.confidence >= CONFIDENCE_MIN);
  const base = {
    service: cls.service, tier: cls.tier, confidence: cls.confidence, hours: cls.hours || '',
    risks: cls.risks || [], assumption: cls.assumption || '', flags: found.flags || []
  };

  if (!found.ok || lowConfidence) {
    // Rule 2: below threshold or no table price -> ask Quinn, quote nothing.
    return {
      ...base, needsOwnerPrice: true,
      reason: !found.ok ? found.reason : `confidence ${cls.confidence} is below ${CONFIDENCE_MIN}`,
      range: found.range || null, ask: cls.ask || 'What number do you want to quote for this?'
    };
  }

  const draft = {
    id: store.uid(), leadId: lead.id, kind: 'quote_text', kindLabel: 'Quote', price: found.price,
    text: await customerText(lead, found.label, found.price), flags: found.flags,
    state: 'pending', createdAt: now.toISOString()
  };
  if (lead.id) {
    await store.saveDraft(draft);
    await notify.notifyDraft(draft, lead);
  }
  return { ...base, needsOwnerPrice: false, price: found.price, label: found.label, floor: found.floor, draft };
}

module.exports = { handleQuote, CONFIDENCE_MIN };

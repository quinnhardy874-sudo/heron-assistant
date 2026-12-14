// One shared leads table. Upstash Redis (REST) in production, in-memory for tests/dev.
const mem = { leads: new Map(), drafts: new Map(), spend: new Map(), flags: new Map() };

const url = () => process.env.UPSTASH_REDIS_REST_URL;
const useRedis = () => !!(url() && process.env.UPSTASH_REDIS_REST_TOKEN);

async function redis(cmd) {
  const res = await fetch(url(), {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify(cmd)
  });
  const data = await res.json();
  if (data.error) throw new Error(data.error);
  return data.result;
}

const NS = { leads: 'heron:leads', drafts: 'heron:drafts', spend: 'heron:spend', flags: 'heron:flags' };

async function put(ns, id, obj) {
  if (useRedis()) await redis(['HSET', NS[ns], id, JSON.stringify(obj)]);
  else mem[ns].set(id, JSON.stringify(obj));
  return obj;
}
async function get(ns, id) {
  const raw = useRedis() ? await redis(['HGET', NS[ns], id]) : mem[ns].get(id);
  return raw ? JSON.parse(raw) : null;
}
async function all(ns) {
  if (useRedis()) {
    const flat = (await redis(['HGETALL', NS[ns]])) || [];
    const out = [];
    for (let i = 1; i < flat.length; i += 2) out.push(JSON.parse(flat[i]));
    return out;
  }
  return [...mem[ns].values()].map(v => JSON.parse(v));
}

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

const saveLead = lead => put('leads', lead.id, lead);
const getLead = id => get('leads', id);
const listLeads = () => all('leads');
const saveDraft = d => put('drafts', d.id, d);
const getDraft = id => get('drafts', id);
const listDrafts = () => all('drafts');
const setSpend = (source, amount) => put('spend', source, { source, amount: Number(amount) });
const listSpend = () => all('spend');
const reset = () => Object.values(mem).forEach(m => m.clear());

module.exports = { uid, saveLead, getLead, listLeads, saveDraft, getDraft, listDrafts, setSpend, listSpend, reset };

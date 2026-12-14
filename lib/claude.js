// Server-side Claude calls. The key lives in env vars, never in the browser or the repo.
let transport = null; // tests inject a stub

function setTransport(fn) { transport = fn; }
const available = () => !!(transport || process.env.ANTHROPIC_API_KEY);

async function ask({ system, messages, maxTokens = 800 }) {
  const body = {
    model: process.env.CLAUDE_MODEL || 'claude-sonnet-5-5',
    max_tokens: maxTokens,
    system,
    messages
  };
  if (transport) return transport(body);
  if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set');
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': process.env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify(body)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || 'Claude API error');
  return data.content.filter(b => b.type === 'text').map(b => b.text).join('');
}

// Ask for JSON and parse it, tolerating code fences.
async function askJson(opts) {
  const text = await ask(opts);
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) throw new Error('Claude did not return JSON');
  return JSON.parse(m[0]);
}

module.exports = { ask, askJson, setTransport, available };

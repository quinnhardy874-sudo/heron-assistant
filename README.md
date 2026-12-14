# Heron Assistant

Lead, quote and follow-up bots for Heron Landscaping. One Vercel app, one shared leads table.

**Rules every bot follows**
- Bots only DRAFT. Nothing reaches a customer until Quinn taps **Text it** on his phone (it opens Messages with the text filled in).
- Prices come from `config/pricing.json`. The model never invents a number. If a price is missing or the model is unsure, the bot asks Quinn.
- No secrets in this repo (it is public). Everything sensitive is a Vercel environment variable (see `.env.example`).
- Snow removal drafts carry a "needs insurance confirmed" flag and need a second deliberate tap, until `insuranceCleared` is set to `true` in `config/pricing.json`.

## No AI key? Fine.
Leave `ANTHROPIC_API_KEY` out. Everything still runs: phone/zip/service are pulled out with plain rules, you pick the job and size from the Price tab dropdown, prices come from the table, and every text is a template. You lose: reading photos, and nicer-sounding custom wording.
The other "keys" below (HERON_API_KEY, SIGNING_SECRET, CRON_SECRET, NTFY_TOPIC) are just passwords you make up. Only Upstash (storage) is an outside account.

## One-time setup (about 20 minutes)
1. Vercel project > Settings > Environment Variables: fill in everything in `.env.example`.
2. Free Upstash Redis database (upstash.com), paste its REST URL and token.
3. Install the free **ntfy** app on your phone, subscribe to your `NTFY_TOPIC`. Make the topic long and random: anyone who knows it can read your alerts (alerts never include phone numbers, only first name, service and the draft text).
4. Open the app, it asks for your `HERON_API_KEY` once.
5. Edit `config/pricing.json` (these are YOUR past quotes, review them) and `config/availability.json`.

Turn any bot off: set its `BOT_...` variable to `false`.

## Bot 1: Lead responder  (`lib/leadbot.js`, `api/leads.js`)
Paste a lead in the Leads tab. It parses name/phone/zip/service, drafts a reply asking for the address and offering two real time slots, saves the lead, and pushes it to your phone. Commercial leads and missing phone numbers get flagged. **Off:** `BOT_LEAD_RESPONDER=false`. **Cost:** about $0.01 per lead in Claude usage. **Setup:** ANTHROPIC_API_KEY, NTFY_TOPIC, Upstash.

## Bot 2: Quote bot  (`lib/quotebot.js`, `api/quote.js`)
Price tab: photo plus note. The model only picks a service and tier. Code looks up the price. Below 0.6 confidence or with no table price it says "you set it". The customer text is checked to contain exactly the table price, otherwise a template is used. **Off:** `BOT_QUOTE=false`. **Cost:** about $0.02 per quote.

## Bot 3: Quote chaser  (`lib/chasers.js`, `api/cron/chase.js`)
Daily. Quoted 2+ days with no customer reply: drafts follow-up 1, then 2 (2 days apart). 3 days after the second with no reply the lead is marked Lost (a reply flips it back via the "they replied" button). **Off:** `BOT_QUOTE_CHASER=false`.

## Bot 4: Payment chaser  (same file)
Job marked Done and unpaid: polite reminder at day 3, firmer at day 7, then it stops and the weekly report lists the job as owed. Only the real job value can appear in the text. **Off:** `BOT_PAYMENT_CHASER=false`.

## Bot 5: Review and referral asker  (same file)
Paid for 2+ days, never asked: one friendly review request with the $50 mutual referral offer. Optional `REVIEW_LINK`. **Off:** `BOT_REVIEW_ASKER=false`.

## Bot 6: Scheduler  (`lib/scheduler.js`, `api/schedule.js`)
Books a lead into Google Calendar (address, scope, price, weather line), sets status Booked, and suggests the next two good days if the forecast is bad for that service (Open-Meteo, free). For server-side booking set `GOOGLE_REFRESH_TOKEN`. **Off:** `BOT_SCHEDULER=false`.

## Bot 7: Weekly report  (`lib/report.js`, `api/cron/report.js`)
Mondays 8am Eastern (winter), pushed to your phone: leads by source, close rate, revenue, cost per booked job, average reply time, overdue quotes, unpaid jobs, and the $70 ad stop rule. Enter ad spend in the Leads tab. **Off:** `BOT_WEEKLY_REPORT=false`.

## Monthly cost
Vercel Hobby, Upstash free tier and ntfy are free. Claude usage for a normal month is a few dollars. Hobby crons run once a day.

## Tests
`npm test` (Claude calls are stubbed, no network needed).

## Not built on purpose
Auto-sending customer texts, social posting, ad changes, anything that spends money. Revisit auto-send for bot 1 after about 20 drafts you approved with under 10% edits.

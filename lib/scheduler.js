// Bot 6: Booked job -> Google Calendar event with a weather check, plus reschedule suggestions.
const { google } = require('googleapis');
const store = require('./store');
const { applyPatch } = require('./leads');

// One forecast point for the whole Towson area (forecast grids are km-scale anyway).
const TOWSON = { lat: 39.4015, lon: -76.6019 };

const SNOW_CODES = [71, 73, 75, 77, 85, 86, 56, 57, 66, 67];   // snow + freezing rain/drizzle
const WET_CODES = [51, 53, 55, 61, 63, 65, 80, 81, 82];
const STORM_CODES = [95, 96, 99];

async function fetchForecast(days = 7) {
  const u = `https://api.open-meteo.com/v1/forecast?latitude=${TOWSON.lat}&longitude=${TOWSON.lon}&daily=weathercode,precipitation_probability_max,temperature_2m_max,wind_speed_10m_max&timezone=America%2FNew_York&forecast_days=${days}`;
  const res = await fetch(u);
  const d = (await res.json()).daily;
  if (!d) throw new Error('weather unavailable');
  return d.time.map((ymd, i) => ({
    ymd, code: d.weathercode[i], precip: d.precipitation_probability_max[i],
    tempF: Math.round(d.temperature_2m_max[i] * 9 / 5 + 32), windMph: Math.round(d.wind_speed_10m_max[i] * 0.621)
  }));
}

// -> { level: 'go'|'caution'|'reschedule', reasons: [] }   (pure)
function verdict(day, service) {
  const reasons = []; let level = 'go';
  const bump = (l, r) => { reasons.push(r); if (l === 'reschedule' || (l === 'caution' && level === 'go')) level = l; };
  const wantsSnow = service === 'snow_removal';
  if (!wantsSnow) {
    if (SNOW_CODES.includes(day.code)) bump('reschedule', 'snow or ice forecast');
    if (STORM_CODES.includes(day.code)) bump('reschedule', 'thunderstorms forecast');
    if (WET_CODES.includes(day.code) && day.precip >= 60) bump('reschedule', `rain likely (${day.precip}%)`);
    else if (day.precip >= 30) bump('caution', `${day.precip}% chance of rain`);
    if (day.tempF <= 25) bump('caution', `cold (${day.tempF}F high)`);
  }
  if (day.windMph >= 25) bump(service === 'leaf_cleanup' ? 'caution' : 'caution', `windy (${day.windMph} mph)`);
  return { level, reasons };
}

// Next `count` days after `ymd` that are "go" for this service, skipping blackout handled by caller.
function suggestDays(forecast, ymd, service, count = 2) {
  return forecast.filter(d => d.ymd > ymd && verdict(d, service).level === 'go').slice(0, count).map(d => d.ymd);
}

function buildEvent(lead, startIso, durationMin, wx) {
  const start = new Date(startIso);
  const end = new Date(start.getTime() + durationMin * 60000);
  const wxLine = wx ? `Weather: ${wx.level.toUpperCase()}${wx.reasons.length ? ' (' + wx.reasons.join(', ') + ')' : ''}` : 'Weather: not checked';
  return {
    summary: `Heron: ${lead.service || 'job'} - ${lead.name || lead.address || 'customer'}`,
    location: lead.address || '',
    description: [
      `Service: ${lead.service || 'n/a'}`, `Customer: ${lead.name || 'n/a'}`,
      `Price: ${lead.quote != null ? '$' + lead.quote : 'TBD'}`, `Duration: ${durationMin} min`, wxLine,
      lead.notes ? `Notes: ${lead.notes.slice(0, 300)}` : '', '', 'Scheduled by Heron Assistant'
    ].filter(Boolean).join('\n'),
    start: { dateTime: start.toISOString(), timeZone: 'America/New_York' },
    end: { dateTime: end.toISOString(), timeZone: 'America/New_York' },
    colorId: '2'
  };
}

function oauthClient(tokens) {
  const c = new google.auth.OAuth2(process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET, process.env.REDIRECT_URI);
  c.setCredentials(tokens || { refresh_token: process.env.GOOGLE_REFRESH_TOKEN });
  return c;
}

async function insertEvent(event, tokens) {
  if (!tokens && !process.env.GOOGLE_REFRESH_TOKEN) throw new Error('Google Calendar not connected (set GOOGLE_REFRESH_TOKEN or pass tokens)');
  const auth = oauthClient(tokens);
  const r = await google.calendar({ version: 'v3', auth }).events.insert({ calendarId: 'primary', resource: event });
  return { eventId: r.data.id, eventLink: r.data.htmlLink, newTokens: auth.credentials };
}

// deps injectable for tests
async function bookJob({ leadId, start, durationMin = 90, tokens }, deps = {}) {
  const forecastFn = deps.fetchForecast || fetchForecast;
  const insert = deps.insertEvent || insertEvent;
  const lead = await store.getLead(leadId);
  if (!lead) throw new Error('lead not found');
  const ymd = new Date(start).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  let wx = null, alternatives = [];
  try {
    const fc = await forecastFn(10);
    const day = fc.find(d => d.ymd === ymd);
    if (day) { wx = { ...verdict(day, lead.service), ...day }; alternatives = suggestDays(fc, ymd, lead.service); }
  } catch { /* weather is advisory; booking still goes ahead */ }
  const ev = await insert(buildEvent(lead, start, durationMin, wx), tokens);
  const next = applyPatch(lead, { status: 'Booked', nextStep: `Booked ${ymd}${wx && wx.level !== 'go' ? ' (weather ' + wx.level + ')' : ''}` });
  await store.saveLead(next);
  return { lead: next, event: ev, weather: wx, rescheduleOptions: wx && wx.level === 'reschedule' ? alternatives : [] };
}

module.exports = { verdict, suggestDays, buildEvent, bookJob, fetchForecast };

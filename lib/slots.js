// Two concrete look-at-the-job slots, from config/availability.json. Pure: pass `now`.
const cfg = require('../config/availability.json');

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// Parts of `date` in the configured timezone.
function parts(date) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: cfg.timezone, weekday: 'long', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false
  });
  const o = Object.fromEntries(f.formatToParts(date).map(p => [p.type, p.value]));
  return { weekday: o.weekday, ymd: `${o.year}-${o.month}-${o.day}`, minutes: (+o.hour % 24) * 60 + +o.minute };
}

const toMin = hhmm => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

function pretty(minutes) {
  let h = Math.floor(minutes / 60); const m = minutes % 60;
  const ap = h >= 12 ? 'pm' : 'am'; h = h % 12 || 12;
  return m ? `${h}:${String(m).padStart(2, '0')}${ap}` : `${h}${ap}`;
}

function nextSlots(now = new Date(), count = 2) {
  const out = [];
  for (let d = 0; d < 10 && out.length < count; d++) {
    const day = new Date(now.getTime() + d * 86400000);
    const p = parts(day);
    if (cfg.blackoutDates.includes(p.ymd)) continue;
    const weekend = p.weekday === 'Saturday' || p.weekday === 'Sunday';
    const win = weekend ? cfg.weekend : cfg.weekday;
    let start = toMin(win.from);
    if (d === 0) start = Math.max(start, Math.ceil((p.minutes + 90) / 30) * 30); // at least 90 min out
    if (start + 30 > toMin(win.to)) continue;
    out.push({ ymd: p.ymd, weekday: p.weekday, minutes: start, label: `${d === 0 ? 'today' : d === 1 ? 'tomorrow' : p.weekday} at ${pretty(start)}` });
  }
  return out;
}

module.exports = { nextSlots, DAYS };

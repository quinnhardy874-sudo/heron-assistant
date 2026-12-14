// Bot 7: Monday report. Pure function of (leads, spend, now) so it is testable.
const DAY = 86400000;
const money = n => `$${Math.round(n).toLocaleString('en-US')}`;

function buildReport(leads, spend = [], now = new Date()) {
  const weekAgo = new Date(now - 7 * DAY);
  const inWeek = leads.filter(l => new Date(l.createdAt) >= weekAgo);
  const booked = l => ['Booked', 'Done'].includes(l.status);

  const bySource = {};
  for (const l of leads) {
    const s = (bySource[l.source] ||= { leads: 0, booked: 0, revenue: 0, newThisWeek: 0 });
    s.leads++; if (booked(l)) s.booked++;
    if (l.status === 'Done' || l.status === 'Booked') s.revenue += Number(l.jobValue ?? l.quote ?? 0);
    if (new Date(l.createdAt) >= weekAgo) s.newThisWeek++;
  }
  const spendBy = Object.fromEntries(spend.map(s => [s.source, Number(s.amount) || 0]));
  const rows = Object.entries(bySource).map(([source, s]) => ({
    source, ...s, closeRate: s.leads ? s.booked / s.leads : 0,
    spend: spendBy[source] || 0, costPerBooked: spendBy[source] && s.booked ? spendBy[source] / s.booked : null
  })).sort((a, b) => b.revenue - a.revenue);

  const replied = leads.filter(l => l.replyMinutes != null);
  const avgReply = replied.length ? replied.reduce((n, l) => n + l.replyMinutes, 0) / replied.length : null;

  const overdue = {
    quotesNoAnswer: leads.filter(l => l.status === 'Quoted' && l.quotedAt && (now - new Date(l.quotedAt)) / DAY >= 2).length,
    unpaid: leads.filter(l => l.status === 'Done' && !l.paid).map(l => ({ name: l.name, amount: l.jobValue })),
    unansweredNew: leads.filter(l => l.status === 'New' && !l.firstReplyAt && (now - new Date(l.createdAt)) / 3600000 >= 1).length
  };
  const owed = overdue.unpaid.reduce((n, u) => n + Number(u.amount || 0), 0);

  const adSpend = spendBy['Facebook ad'] || 0;
  const ad = bySource['Facebook ad'];
  const killRule = adSpend >= 70 && (!ad || ad.leads < 5 || ad.booked === 0)
    ? `Facebook ad: ${money(adSpend)} spent, ${ad ? ad.leads : 0} leads, ${ad ? ad.booked : 0} booked. Stop rule hit, rework the offer.` : null;

  const lines = [
    `New leads this week: ${inWeek.length}. Total on file: ${leads.length}.`,
    avgReply == null ? 'Average reply time: no replies logged yet.' : `Average reply time: ${Math.round(avgReply)} min.`,
    ...rows.map(r => `${r.source}: ${r.leads} leads, ${r.booked} booked (${Math.round(r.closeRate * 100)}%), ${money(r.revenue)}${r.costPerBooked ? `, ${money(r.costPerBooked)} per booked job` : ''}`),
    `Overdue: ${overdue.quotesNoAnswer} quotes with no answer, ${overdue.unpaid.length} unpaid jobs (${money(owed)}), ${overdue.unansweredNew} new leads with no reply.`
  ];
  if (killRule) lines.push('ALERT: ' + killRule);
  return { text: lines.join('\n'), rows, avgReply, overdue, owed, killRule, newThisWeek: inWeek.length };
}

module.exports = { buildReport };

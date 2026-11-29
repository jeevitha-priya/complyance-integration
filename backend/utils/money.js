const toCents = (v) => Math.round((Number(v) || 0) * 100);
const fromCents = (c) => Math.round(c) / 100;
const round2 = (v) => fromCents(toCents(v));
const sum = (arr, pick = (x) => x) => round2(arr.reduce((t, x) => t + toCents(pick(x)), 0) / 100);

/**
 * Split `total` by percentages without losing a cent.
 * Every part is rounded to 2dp and the last part absorbs the rounding remainder,
 * so the parts always add up to the total exactly.
 */
function splitByPercent(total, percents) {
  const totalCents = toCents(total);
  const parts = [];
  let allocated = 0;
  percents.forEach((p, i) => {
    if (i === percents.length - 1) {
      parts.push(totalCents - allocated);
    } else {
      const c = Math.round((totalCents * p) / 100);
      parts.push(c);
      allocated += c;
    }
  });
  return parts.map(fromCents);
}

/** "Advance:30:0,Delivery:40:30" -> [{name, percent, dueDays}] */
function parseMilestonePlan(text) {
  const items = String(text || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((chunk) => {
      const [name, percent, dueDays] = chunk.split(':').map((s) => s.trim());
      return { name, percent: Number(percent), dueDays: Number(dueDays || 0) };
    });
  if (!items.length) throw new Error('Milestone plan is empty');
  for (const m of items) {
    if (!m.name || !Number.isFinite(m.percent) || m.percent <= 0 || !Number.isFinite(m.dueDays) || m.dueDays < 0) {
      throw new Error(`Invalid milestone "${m.name}:${m.percent}:${m.dueDays}"`);
    }
  }
  const total = items.reduce((t, m) => t + m.percent, 0);
  if (Math.abs(total - 100) > 0.001) throw new Error(`Milestone percentages add up to ${total}, expected 100`);
  return items;
}

module.exports = { toCents, fromCents, round2, sum, splitByPercent, parseMilestonePlan };

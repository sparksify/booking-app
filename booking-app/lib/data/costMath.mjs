// @ts-check
/** @typedef {import('./types').CostSplit} CostSplit */
/** @typedef {import('./types').CostTeam} CostTeam */
/** @typedef {import('./types').TrendDirection} TrendDirection */

const FLAT_BAND = 0.03;

/** @param {CostSplit} split */
export function totalSpend(split) {
  return split.ai + split.tools + split.data;
}

/** @param {Array<{category: 'ai' | 'tools' | 'data', week: number, mtd: number}>} items @param {'week' | 'mtd'} period @returns {CostSplit} */
export function splitFromItems(items, period) {
  const out = { ai: 0, tools: 0, data: 0 };
  for (const item of items) out[item.category] += item[period];
  return { ai: round(out.ai), tools: round(out.tools), data: round(out.data) };
}

/** Dollars per output, or null when there is nothing to divide by. @param {number} spend @param {number} count */
export function costPer(spend, count) {
  return count > 0 ? round(spend / count) : null;
}

/** @param {number} value */
function round(value) {
  return Math.round(value * 100) / 100;
}

/** @param {number} now @param {number} before @returns {{ direction: TrendDirection, pct: number }} */
export function trendBetween(now, before) {
  if (before <= 0) return { direction: 'flat', pct: 0 };
  const change = (now - before) / before;
  if (Math.abs(change) < FLAT_BAND) return { direction: 'flat', pct: Math.round(change * 100) };
  return { direction: change > 0 ? 'up' : 'down', pct: Math.round(Math.abs(change) * 100) };
}

/**
 * Headline cost per output for a team this week and month to date, plus the
 * week-over-week trend. The trend follows cost per output when the team has
 * outputs, and falls back to total spend when it does not.
 * @param {CostTeam} team
 */
export function teamHeadline(team) {
  const week = totalSpend(team.weekSpend);
  const mtd = totalSpend(team.mtdSpend);
  const output = team.outputs.find(item => item.key === team.primaryOutput) || null;
  if (!output) {
    return { output: null, weekCost: null, mtdCost: null, basis: /** @type {'spend'} */ ('spend'), trend: trendBetween(week, team.previousWeekSpend) };
  }
  const weekCost = costPer(week, output.week);
  const before = costPer(team.previousWeekSpend, team.previousWeekPrimaryOutput);
  return {
    output,
    weekCost,
    mtdCost: costPer(mtd, output.mtd),
    basis: /** @type {'cost_per_output' | 'spend'} */ (weekCost !== null && before !== null ? 'cost_per_output' : 'spend'),
    trend: weekCost !== null && before !== null ? trendBetween(weekCost, before) : trendBetween(week, team.previousWeekSpend),
  };
}

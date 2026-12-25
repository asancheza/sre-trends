const DAY = 86_400_000;
export const GROWTH_WINDOW_DAYS = 7;
const KEEP_DAYS = 8;
// Runs closer together than this say more about rounding than about growth.
const MIN_GAP_DAYS = 0.5;

export function trackedValue(item) {
  // GitHub reports stars of a rolling week, so a difference between runs is not growth.
  if (item.source === 'github') return null;
  const { views, points, likes, comments, shares } = item.metrics;
  if (views !== null) return views;
  if (points !== null) return points;
  return likes === null ? null : likes + (comments || 0) + (shares || 0);
}

/** Adds growth against the oldest snapshot of the past week and appends this run to the history. */
export function addGrowth(report, history = { version: 1, snapshots: [] }) {
  const now = Date.parse(report.generatedAt);
  const earlier = history.snapshots
    .filter((entry) => { const age = now - Date.parse(entry.at); return age > 0 && age <= KEEP_DAYS * DAY; })
    .toSorted((a, b) => a.at.localeCompare(b.at));
  const window = earlier.filter((entry) => {
    const days = (now - Date.parse(entry.at)) / DAY;
    return days >= MIN_GAP_DAYS && days <= GROWTH_WINDOW_DAYS + 0.5;
  });
  const values = {};
  const items = report.items.map(({ growth: _, ...item }) => {
    const value = trackedValue(item);
    if (value === null) return item;
    values[item.id] = value;
    const base = window.find((entry) => Number.isFinite(entry.values[item.id]));
    if (!base) return item;
    const days = (now - Date.parse(base.at)) / DAY;
    const delta = value - base.values[item.id];
    const perDay = Math.round(delta / days);
    if (perDay < 1) return item;
    return { ...item, growth: {
      perDay, days: Math.round(days * 10) / 10,
      percent: base.values[item.id] > 0 ? Math.round(delta / base.values[item.id] * 100) : null,
    } };
  });
  return {
    report: { ...report, items },
    history: { version: 1, snapshots: [...earlier, { at: report.generatedAt, values }] },
  };
}

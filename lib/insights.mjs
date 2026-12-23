// YouTube renders "4d ago", "3w ago", "11mo ago" or the long "4 days ago" form.
const UNIT_DAYS = { s: 1 / 86_400, second: 1 / 86_400, m: 1 / 1440, minute: 1 / 1440, h: 1 / 24, hour: 1 / 24, d: 1, day: 1, w: 7, week: 7, mo: 30, month: 30, y: 365, year: 365 };

export const BREAKOUT_MULTIPLIER = 2;
export const HIDDEN_GEM_SUBSCRIBERS = 100_000;

export function ageInDays(item) {
  const collected = Date.parse(item.collectedAt);
  if (item.publishedAt) return Math.max(0, (collected - Date.parse(item.publishedAt)) / 86_400_000);
  const match = item.publishedLabel?.match(/(\d+)\s*(second|minute|hour|day|week|month|year|mo|s|m|h|d|w|y)s?\s+ago/i);
  return match ? Number(match[1]) * UNIT_DAYS[match[2].toLowerCase()] : null;
}

// Approximate: YouTube only exposes relative dates, and items younger than a day are floored to one.
export function viewsPerDay(item) {
  const age = ageInDays(item);
  return item.metrics.views === null || age === null ? null : Math.round(item.metrics.views / Math.max(1, age));
}

export function creatorFor(item, creators) {
  return item.source === 'youtube' ? creators.find((creator) =>
    creator.id === item.creatorId || creator.sourceVideoIds.includes(item.id)) : undefined;
}

export function outlierMultiplier(views, creator) {
  return views !== null && creator?.medianViews >= 100 ? views / creator.medianViews : null;
}

export const formatMultiplier = (value) => value >= 100 ? '100×+' : `${value.toFixed(1)}×`;

export function itemSignals(item, creators) {
  const creator = creatorFor(item, creators);
  const outlier = outlierMultiplier(item.metrics.views, creator);
  const breakout = outlier !== null && outlier >= BREAKOUT_MULTIPLIER;
  return {
    creator, outlier, breakout, velocity: viewsPerDay(item),
    hiddenGem: breakout && creator.subscribersLowerBound < HIDDEN_GEM_SUBSCRIBERS,
  };
}

const PATTERNS = [
  ['Numbered list', /^\s*(top\s+)?\d+\s|\b\d+\s+(ways|things|tips|tools|mistakes|reasons|steps|lessons|skills)\b/i,
    'Keep the count honest and lead with the item your audience is least likely to know.'],
  ['Comparison', /\bvs\.?\b|\bversus\b/i,
    'State the workload you compared on, show the trade-off and say when each choice wins.'],
  ['Warning or mistake', /\b(mistakes?|stop|never|don'?t|avoid|wrong|fail(ed|ure)?|broke|killed|dead)\b/i,
    'Open with the failure mode, reproduce it safely, then show the fix and how to detect it.'],
  ['Question', /\?|^\s*(why|what|how come|is|are|should|can|do|does)\b/i,
    'Answer in the first lines, then earn the rest of the time with evidence.'],
  ['How-to', /\bhow (to|i|we)\b|\bbuild(ing)?\b|\bsetup\b|\bset up\b/i,
    'Show the finished result first, then the smallest reproducible path to it.'],
  ['Tutorial or course', /\b(tutorial|course|beginners?|explained|introduction|guide|crash course|101)\b/i,
    'Pick one concept, one runnable example and one common pitfall instead of covering everything.'],
  ['First-person story', /^\s*(i|my|we|our)\b/i,
    'Use your own incident or project; concrete constraints and numbers you measured.'],
];

export function titlePattern(title) {
  const match = PATTERNS.find(([, expression]) => /** @type {RegExp} */ (expression).test(title));
  return match ? { name: String(match[0]), angle: String(match[2]) }
    : { name: 'Plain statement', angle: 'Add a concrete outcome or constraint so the reader knows why it matters.' };
}

export function topOutliers(report, { topic, limit = 10 } = {}) {
  return report.items
    .filter((item) => !topic || item.topics.some((name) => name.toLowerCase() === topic.toLowerCase()))
    .map((item) => ({ item, signals: itemSignals(item, report.creators) }))
    .filter(({ signals }) => signals.breakout)
    .sort((a, b) => b.signals.outlier - a.signals.outlier)
    .slice(0, limit)
    .map(({ item, signals }) => ({
      title: item.title, url: item.url, author: item.author, topics: item.topics, views: item.metrics.views,
      outlier: Number(signals.outlier.toFixed(1)), viewsPerDay: signals.velocity, hiddenGem: signals.hiddenGem,
      prompt: contentBrief(item, report.creators),
    }));
}

export function contentBrief(item, creators = []) {
  const { outlier, velocity } = itemSignals(item, creators);
  const pattern = titlePattern(item.title);
  return [
    'Act as a technical content editor. Create an original explainer inspired by this topic, not a copy of the source.',
    `Topic: ${item.topics.join(', ')}`,
    `Reference title: ${item.title}`,
    `Source: ${item.url}`,
    `Evidence: ${item.evidence}`,
    outlier !== null ? `Outlier signal: ${outlier.toFixed(1)}x this channel's median recent video.` : null,
    velocity !== null ? `Approximate views per day: ${velocity}.` : null,
    `Title pattern: ${pattern.name}. ${pattern.angle}`,
    'Deliver: 5 original title options, 3 opening hooks, an outline with a reproducible demo, technical caveats and a clear takeaway.',
    'Do not invent incidents, metrics or growth. Verify technical claims against primary documentation.',
  ].filter(Boolean).join('\n');
}

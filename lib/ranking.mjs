const labels = { youtube: 'YouTube', x: 'X', hackernews: 'Hacker News', reddit: 'Reddit', tiktok: 'TikTok', substack: 'Substack', medium: 'Medium', techcrunch: 'TechCrunch', devto: 'dev.to', github: 'GitHub', instagram: 'Instagram', threads: 'Threads' };
export const MIN_VIDEO_VIEWS = 1001;

export function engagement(item) {
  if (item.source === 'youtube' || item.source === 'tiktok') return item.metrics.views ?? 0;
  if (['hackernews', 'reddit', 'github'].includes(item.source)) return item.metrics.points ?? 0;
  return (item.metrics.likes ?? 0) + (item.metrics.comments ?? 0) + (item.metrics.shares ?? 0);
}

const byDate = (item) => ['substack', 'medium', 'techcrunch'].includes(item.source);
const weight = (item) => byDate(item) ? Date.parse(item.publishedAt || '') || 0 : engagement(item);

export function rankItems(items, limit) {
  const unique = [...new Map(items.map((item) => [item.id, item])).values()];
  unique.sort((a, b) => weight(b) - weight(a) || (b.publishedAt || '').localeCompare(a.publishedAt || ''));
  return unique.slice(0, limit).map((item, index) => {
    const lower = unique.filter((candidate) => weight(candidate) < weight(item)).length;
    return {
      ...item, rank: index + 1,
      score: unique.length > 1 ? Math.round(lower / (unique.length - 1) * 100) : 100,
      evidence: `#${index + 1} of ${unique.length} collected ${labels[item.source]} items. Ranked by ${
        byDate(item) ? 'publish date only (no public engagement metrics)'
          : item.source === 'youtube' || item.source === 'tiktok' ? 'total views'
            : item.source === 'github' ? 'stars gained this week'
            : item.source === 'hackernews' || item.source === 'reddit' ? 'points'
              : item.source === 'instagram' ? 'likes + comments' : 'likes + replies + reposts + quotes'
      }; not a platform-wide viral ranking. No growth measurement is available.`,
    };
  });
}

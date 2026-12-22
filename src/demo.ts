import type { Item, Report, Source } from './types';
import { redditResearchLinks } from '../lib/research.mjs';

const seeds: { source: Source; title: string; topic: string; author: string; count: number; comments: number }[] = [
  { source: 'youtube', title: 'Your Kubernetes cluster is healthy. Your users disagree.', topic: 'kubernetes', author: 'The Reliability Lab', count: 48200, comments: 186 },
  { source: 'x', title: 'The best on-call improvement we made wasn’t another dashboard. It was deleting 80% of our alerts.', topic: 'observability', author: '@example_sre', count: 2840, comments: 142 },
  { source: 'hackernews', title: 'We replaced our monitoring stack with something we actually understand', topic: 'observability', author: 'example_engineer', count: 428, comments: 213 },
  { source: 'youtube', title: 'The $12,000 AWS bill nobody saw coming', topic: 'cloud costs', author: 'Cloud, Explained', count: 36100, comments: 94 },
  { source: 'hackernews', title: 'A practical guide to building a platform your developers will use', topic: 'platform engineering', author: 'example_platform', count: 315, comments: 87 },
  { source: 'x', title: 'A blameless postmortem is not a document. It’s what happens in the room before anyone opens one.', topic: 'incident management', author: '@example_oncall', count: 1960, comments: 73 },
  { source: 'youtube', title: 'OpenTelemetry, without the 47 architecture diagrams', topic: 'opentelemetry', author: 'Systems, Simply', count: 28700, comments: 67 },
  { source: 'hackernews', title: 'What twenty years of running production taught us about reliability', topic: 'site reliability', author: 'example_systems', count: 264, comments: 109 },
  { source: 'x', title: 'Your error budget is a product decision disguised as a monitoring metric.', topic: 'site reliability', author: '@example_reliability', count: 1450, comments: 51 },
  { source: 'youtube', title: 'A production incident, from first alert to the real root cause', topic: 'incident management', author: 'The Reliability Lab', count: 21400, comments: 82 },
  { source: 'hackernews', title: 'The hidden cost of keeping every log forever', topic: 'cloud costs', author: 'example_infra', count: 186, comments: 64 },
  { source: 'x', title: 'Platform engineering works when the paved road is easier than the shortcut.', topic: 'platform engineering', author: '@example_platform', count: 890, comments: 38 },
];

export function createDemo(): Report {
  const now = new Date();
  const items: Item[] = seeds.map((seed, index) => ({
    id: `demo:${index}`, source: seed.source, title: seed.title,
    excerpt: 'Illustrative content for exploring the interface. This is not a real post or a measured trend.',
    author: seed.author,
    url: 'https://sre.google/',
    discussionUrl: 'https://sre.google/',
    publishedAt: new Date(now.getTime() - (index + 2) * 3_600_000).toISOString(),
    collectedAt: now.toISOString(), topics: [seed.topic],
    metrics: {
      views: seed.source === 'youtube' ? seed.count : null,
      likes: seed.source === 'x' ? seed.count : null,
      points: seed.source === 'hackernews' ? seed.count : null,
      comments: seed.comments, shares: seed.source === 'x' ? 100 - index : null,
    },
    rank: Math.floor(index / 3) + 1,
    score: Math.max(0, 100 - Math.floor(index / 3) * 25),
    evidence: 'DEMO: all titles, authors, counts and rankings in this view are illustrative, not collected evidence.',
  }));
  return {
    version: 1, mode: 'demo', status: 'complete',
    generatedAt: now.toISOString(), windowDays: 7,
    topics: [...new Set(seeds.map((seed) => seed.topic))],
    ranking: 'Demo data. Illustrative counts only; no real-world popularity or growth claims.',
    researchLinks: redditResearchLinks,
    sources: (['youtube', 'x', 'hackernews'] as const).map((id) => ({
      id, label: id === 'youtube' ? 'YouTube' : id === 'x' ? 'X' : 'Hacker News',
      status: 'ok', message: 'Illustrative demo source, not a live connection.',
      count: 4, requests: 0, windowDays: 7,
    })),
    items,
  };
}

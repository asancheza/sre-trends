import { configSchema, reportSchema } from './schema.mjs';
import { redditResearchLinks } from './research.mjs';

const DAY = 86_400_000;
const labels = { youtube: 'YouTube', x: 'X', hackernews: 'Hacker News' };
const emptyMetrics = () => ({ views: null, likes: null, comments: null, shares: null, points: null });
const numeric = (value) => {
  if (value === undefined || value === null) return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) throw new Error('Invalid metric in provider response');
  return number;
};
const excerpt = (value = '') => value.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, 180);
const withinWindow = (date, since, now) => {
  const time = Date.parse(date);
  return Number.isFinite(time) && time >= since && time <= now.getTime();
};

async function requestJson(url, { fetchImpl, headers, onRequest }) {
  onRequest();
  let response;
  try {
    response = await fetchImpl(url, {
      headers: { Accept: 'application/json', ...headers },
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    // Provider URLs can contain API keys. Never forward raw fetch errors.
    throw new Error('Provider request failed or timed out');
  }
  if (!response.ok) {
    throw new Error(`Provider returned HTTP ${response.status}${response.status === 429 ? ' (rate limit)' : ''}`);
  }
  try {
    return await response.json();
  } catch {
    throw new Error('Provider returned invalid JSON');
  }
}

function baseItem(source, id, now) {
  return {
    id: `${source}:${id}`, source, collectedAt: now.toISOString(),
    metrics: emptyMetrics(), score: 0, rank: 1,
  };
}

export async function collectHackerNews(config, context) {
  const since = context.now.getTime() - config.days * DAY;
  const items = new Map();
  for (const topic of config.topics) {
    const url = new URL('https://hn.algolia.com/api/v1/search');
    url.search = new URLSearchParams({
      query: topic, tags: 'story', hitsPerPage: '50',
      numericFilters: `created_at_i>=${Math.ceil(since / 1000)}`,
    }).toString();
    const data = await requestJson(url, context);
    if (!Array.isArray(data.hits)) throw new Error('Hacker News response is missing hits');
    for (const hit of data.hits) {
      if (!hit.objectID || !hit.title || !withinWindow(hit.created_at, since, context.now)) continue;
      const id = `hackernews:${hit.objectID}`;
      const existing = items.get(id);
      if (existing) {
        existing.topics = [...new Set([...existing.topics, topic])];
        continue;
      }
      const discussionUrl = `https://news.ycombinator.com/item?id=${encodeURIComponent(hit.objectID)}`;
      let articleUrl = discussionUrl;
      if (hit.url) {
        try {
          const parsed = new URL(hit.url);
          if (['https:', 'http:'].includes(parsed.protocol)) articleUrl = parsed.href;
        } catch {
          throw new Error('Hacker News returned a malformed article URL');
        }
      }
      items.set(id, {
        ...baseItem('hackernews', hit.objectID, context.now),
        title: hit.title, excerpt: '', author: hit.author || 'Unknown author',
        url: articleUrl, discussionUrl, publishedAt: hit.created_at, topics: [topic],
        metrics: { ...emptyMetrics(), points: numeric(hit.points), comments: numeric(hit.num_comments) },
      });
    }
  }
  return [...items.values()];
}

export async function collectYouTube(config, context) {
  const since = context.now.getTime() - config.days * DAY;
  const videos = new Map();
  for (const topic of config.topics) {
    const url = new URL('https://www.googleapis.com/youtube/v3/search');
    url.search = new URLSearchParams({
      key: context.env.YOUTUBE_API_KEY, part: 'snippet', type: 'video',
      q: topic, order: 'viewCount', maxResults: '25',
      publishedAfter: new Date(since).toISOString(),
    }).toString();
    const data = await requestJson(url, context);
    if (!Array.isArray(data.items)) throw new Error('YouTube search response is missing items');
    for (const item of data.items) {
      const id = item.id?.videoId;
      if (id) videos.set(id, [...new Set([...(videos.get(id) || []), topic])]);
    }
  }
  const ids = [...videos.keys()];
  const items = [];
  for (let offset = 0; offset < ids.length; offset += 50) {
    const url = new URL('https://www.googleapis.com/youtube/v3/videos');
    url.search = new URLSearchParams({
      key: context.env.YOUTUBE_API_KEY, part: 'snippet,statistics',
      id: ids.slice(offset, offset + 50).join(','),
    }).toString();
    const data = await requestJson(url, context);
    if (!Array.isArray(data.items)) throw new Error('YouTube statistics response is missing items');
    for (const video of data.items) {
      if (!videos.has(video.id) || !video.snippet?.title ||
          !withinWindow(video.snippet.publishedAt, since, context.now)) continue;
      const link = `https://www.youtube.com/watch?v=${encodeURIComponent(video.id)}`;
      items.push({
        ...baseItem('youtube', video.id, context.now),
        title: video.snippet.title, excerpt: excerpt(video.snippet.description),
        author: video.snippet.channelTitle || 'Unknown channel',
        url: link, discussionUrl: link, publishedAt: video.snippet.publishedAt,
        topics: videos.get(video.id),
        metrics: {
          ...emptyMetrics(), views: numeric(video.statistics?.viewCount),
          likes: numeric(video.statistics?.likeCount), comments: numeric(video.statistics?.commentCount),
        },
      });
    }
  }
  return items;
}

export async function collectX(config, context) {
  const days = Math.min(config.days, 7);
  // Leave one minute of headroom inside the API's rolling seven-day boundary.
  const since = context.now.getTime() - days * DAY + 60_000;
  const query = `(${config.topics.map((topic) => `"${topic.replace(/["\\]/g, '')}"`).join(' OR ')}) -is:retweet`;
  if (query.length > 512) throw new Error('X query exceeds the conservative 512-character limit; shorten topics');
  const url = new URL('https://api.x.com/2/tweets/search/recent');
  url.search = new URLSearchParams({
    query, max_results: '100', sort_order: 'relevancy',
    start_time: new Date(since).toISOString(),
    'tweet.fields': 'created_at,public_metrics,author_id',
    expansions: 'author_id', 'user.fields': 'username',
  }).toString();
  const data = await requestJson(url, {
    ...context, headers: { Authorization: `Bearer ${context.env.X_BEARER_TOKEN}` },
  });
  if (data.errors?.length) throw new Error('X returned provider errors; verify token permissions and access');
  if (!Array.isArray(data.data) && data.meta?.result_count !== 0) throw new Error('X response is missing posts');
  const authors = new Map((data.includes?.users || []).map((user) => [user.id, user.username]));
  return (data.data || []).filter((post) => withinWindow(post.created_at, since, context.now)).map((post) => {
    const link = `https://x.com/i/status/${encodeURIComponent(post.id)}`;
    const metrics = post.public_metrics || {};
    const text = excerpt(post.text);
    return {
      ...baseItem('x', post.id, context.now),
      title: text, excerpt: '', author: authors.has(post.author_id) ? `@${authors.get(post.author_id)}` : 'X author',
      url: link, discussionUrl: link, publishedAt: post.created_at,
      topics: config.topics.filter((topic) => post.text.toLowerCase().includes(topic.toLowerCase())),
      metrics: {
        ...emptyMetrics(), views: numeric(metrics.impression_count),
        likes: numeric(metrics.like_count), comments: numeric(metrics.reply_count),
        shares: metrics.retweet_count == null && metrics.quote_count == null
          ? null : (numeric(metrics.retweet_count) || 0) + (numeric(metrics.quote_count) || 0),
      },
    };
  });
}

export function engagement(item) {
  if (item.source === 'youtube') return item.metrics.views ?? 0;
  if (item.source === 'hackernews') return item.metrics.points ?? 0;
  return (item.metrics.likes ?? 0) + (item.metrics.comments ?? 0) + (item.metrics.shares ?? 0);
}

export function rankItems(items, limit) {
  const unique = [...new Map(items.map((item) => [item.id, item])).values()];
  unique.sort((a, b) => engagement(b) - engagement(a) || b.publishedAt.localeCompare(a.publishedAt));
  return unique.slice(0, limit).map((item, index) => {
    const lower = unique.filter((candidate) => engagement(candidate) < engagement(item)).length;
    return {
      ...item, rank: index + 1,
      score: unique.length > 1 ? Math.round(lower / (unique.length - 1) * 100) : 100,
      evidence: `#${index + 1} of ${unique.length} collected ${labels[item.source]} items. Ranked by ${
        item.source === 'youtube' ? 'total views' : item.source === 'hackernews' ? 'points' : 'likes + replies + reposts + quotes'
      }; not a platform-wide viral ranking. No growth measurement is available.`,
    };
  });
}

export async function discover(input, {
  env = process.env, fetchImpl = fetch, now = new Date(),
} = {}) {
  const config = configSchema.parse(input);
  const sources = [];
  const items = [];
  const collectors = { youtube: collectYouTube, x: collectX, hackernews: collectHackerNews };
  for (const id of ['youtube', 'x', 'hackernews']) {
    const source = {
      id, label: labels[id], status: 'ok', message: '', count: 0, requests: 0,
      windowDays: id === 'x' ? Math.min(config.days, 7) : config.days,
    };
    sources.push(source);
    if (!config.sources.includes(id)) {
      source.status = 'disabled';
      source.message = 'Disabled in configuration.';
      continue;
    }
    const secret = id === 'youtube' ? 'YOUTUBE_API_KEY' : id === 'x' ? 'X_BEARER_TOKEN' : null;
    if (secret && !env[secret]?.trim()) {
      source.status = 'not_configured';
      source.message = `Set ${secret} as a repository Actions secret to enable this source.`;
      continue;
    }
    try {
      const results = await collectors[id](config, {
        env, fetchImpl, now, onRequest: () => { source.requests += 1; },
      });
      const ranked = rankItems(results, config.limitPerSource);
      items.push(...ranked);
      source.count = ranked.length;
      source.message = `${results.length} matching items sampled; ${ranked.length} retained. Bounded search, not exhaustive.${
        id === 'x' ? ' X searches at most the last 7 days and 100 posts per run.' : ''
      }`;
    } catch (error) {
      source.status = 'error';
      source.message = error instanceof Error ? error.message : 'Unknown source error';
    }
  }
  const enabled = sources.filter((source) => source.status !== 'disabled');
  const status = enabled.every((source) => source.status === 'ok') ? 'complete'
    : enabled.some((source) => source.status === 'ok') ? 'partial' : 'failed';
  return reportSchema.parse({
    version: 1, generatedAt: now.toISOString(), windowDays: config.days,
    topics: config.topics, status, mode: 'live', sources, items,
    researchLinks: redditResearchLinks,
    ranking: 'Within-source sample percentile. YouTube: views; X: likes + replies + reposts + quotes; Hacker News: points. Scores are not comparable traffic measurements, growth rates, or proof of virality.',
  });
}

const escapeMarkdown = (value) => value.replace(/[\\`*_{}[\]<>|]/g, '\\$&').replace(/[\r\n]+/g, ' ');

export function renderMarkdown(report) {
  const lines = [
    '# sre-trends / Weekly signal', '',
    `Collected: ${report.generatedAt} · Window: ${report.windowDays} days · Status: **${report.status}**`, '',
    report.ranking, '',
  ];
  for (const source of report.sources) {
    lines.push(`## ${source.label}`, '', `**${source.status}** — ${escapeMarkdown(source.message)}`, '');
    for (const item of report.items.filter((entry) => entry.source === source.id)) {
      const metrics = Object.entries(item.metrics).filter(([, value]) => value !== null)
        .map(([key, value]) => `${value} ${key}`).join(' · ');
      lines.push(
        `### ${item.rank}. [${escapeMarkdown(item.title)}](${item.url.replace(/[()]/g, (char) => encodeURIComponent(char))})`,
        '', `${escapeMarkdown(item.author)} · ${item.publishedAt.slice(0, 10)} · ${metrics}`,
        '', escapeMarkdown(item.evidence), '',
      );
    }
    if (report.researchLinks?.length) {
      lines.push('## Reddit / manual research', '',
        'These links open Reddit itself. No Reddit posts, votes, or comments were collected or ranked.', '');
      for (const link of report.researchLinks) {
        lines.push(`- [${escapeMarkdown(link.label)}](${link.url})`);
      }
      lines.push('');
    }
  }
  return `${lines.join('\n').trimEnd()}\n`;
}

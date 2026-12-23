import test from 'node:test';
import assert from 'node:assert/strict';
import { discover, rankItems, renderMarkdown } from '../lib/discovery.mjs';
import { reportSchema } from '../lib/schema.mjs';

const now = new Date('2026-12-22T20:00:00.000Z');
const config = {
  topics: ['kubernetes'], days: 7, limitPerSource: 20,
  sources: ['youtube', 'x', 'hackernews'],
};
const json = (data, status = 200) => new Response(JSON.stringify(data), { status });
const hit = (id, points = 100, extra = {}) => ({
  objectID: id, title: 'Kubernetes in production', author: 'engineer',
  url: 'https://example.com/article', created_at: '2026-12-20T12:00:00.000Z',
  points, num_comments: 12, ...extra,
});
const hnOnly = { ...config, sources: ['hackernews'] };

test('missing credentials are explicit; real HN results remain available', async () => {
  const report = await discover(config, { env: {}, now, fetchImpl: async () => json({ hits: [hit('123')] }) });
  assert.equal(report.status, 'partial');
  assert.deepEqual(report.sources.map((source) => source.status), ['not_configured', 'not_configured', 'ok']);
  assert.equal(report.items.length, 1);
  assert.equal(report.items[0].metrics.views, null);
  assert.equal(report.items[0].metrics.points, 100);
  assert.equal(reportSchema.safeParse(report).success, true);
});

test('HN deduplicates topics, filters old/future items and rejects unsafe link protocols', async () => {
  const report = await discover({ ...hnOnly, topics: ['kubernetes', 'observability'] }, {
    env: {}, now, fetchImpl: async () => json({ hits: [
      hit('123'), hit('old', 900, { created_at: '2020-01-01T00:00:00Z' }),
      hit('future', 900, { created_at: '2027-01-01T00:00:00Z' }),
      hit('unsafe', 20, { url: 'javascript:alert(1)' }),
    ] }),
  });
  assert.equal(report.items.length, 2);
  assert.deepEqual(report.items[0].topics, ['kubernetes', 'observability']);
  assert.equal(report.items[1].url, report.items[1].discussionUrl);
});

test('provider failures fail the source, without exposing API keys or raw fetch errors', async () => {
  const key = 'secret-not-for-report';
  const report = await discover({ ...config, sources: ['youtube'] }, {
    env: { YOUTUBE_API_KEY: key }, now,
    fetchImpl: async (url) => { throw new Error(`Network error at ${url}`); },
  });
  assert.equal(report.status, 'failed');
  assert.equal(report.sources[0].status, 'error');
  assert.match(report.sources[0].message, /failed or timed out/);
  assert.equal(JSON.stringify(report).includes(key), false);
});

test('YouTube combines searches and fetches exact statistics, preserving missing likes', async () => {
  const requests = [];
  const report = await discover({ ...config, sources: ['youtube'], topics: ['kubernetes', 'observability'] }, {
    env: { YOUTUBE_API_KEY: 'test-key' }, now,
    fetchImpl: async (input) => {
      const url = new URL(input);
      requests.push(url);
      if (url.pathname.endsWith('/search')) {
        assert.equal(url.searchParams.get('order'), 'viewCount');
        assert.equal(url.searchParams.get('type'), 'video');
        return json({ items: [{ id: { videoId: 'v1' } }] });
      }
      assert.equal(url.searchParams.get('id'), 'v1');
      return json({ items: [{
        id: 'v1', snippet: { title: 'A practical demo', publishedAt: '2026-12-20T12:00:00Z', channelTitle: 'SRE channel', channelId: `UC${'a'.repeat(22)}` },
        statistics: { viewCount: '12345', commentCount: '18' },
      }] });
    },
  });
  assert.equal(requests.length, 3);
  assert.equal(report.status, 'complete');
  assert.equal(report.items.length, 1);
  assert.equal(report.items[0].metrics.views, 12345);
  assert.equal(report.items[0].metrics.likes, null);
  assert.equal(report.items[0].creatorId, `UC${'a'.repeat(22)}`);
  assert.deepEqual(report.items[0].topics, ['kubernetes', 'observability']);
});

test('X caps lookback to seven days, requests public metrics and sums interactions', async () => {
  const report = await discover({ ...config, days: 30, sources: ['x'] }, {
    env: { X_BEARER_TOKEN: 'test-token' }, now,
    fetchImpl: async (input, options) => {
      const url = new URL(input);
      assert.equal(url.hostname, 'api.x.com');
      assert.equal(options.headers.Authorization, 'Bearer test-token');
      assert.equal(url.searchParams.get('tweet.fields'), 'created_at,public_metrics,author_id');
      assert.ok(Date.parse(url.searchParams.get('start_time')) > now.getTime() - 7 * 86_400_000);
      return json({ data: [{
        id: '456', text: 'Kubernetes incident learnings', author_id: 'a1',
        created_at: '2026-12-21T12:00:00Z',
        public_metrics: { like_count: 10, reply_count: 2, retweet_count: 3, quote_count: 1 },
      }], includes: { users: [{ id: 'a1', username: 'sre_author' }] } });
    },
  });
  assert.equal(report.items[0].author, '@sre_author');
  assert.equal(report.items[0].metrics.shares, 4);
  assert.equal(report.items[0].metrics.views, null);
  assert.equal(report.sources[1].windowDays, 7);
});

test('X empty results are valid but partial API errors are not silently accepted', async () => {
  const options = { env: { X_BEARER_TOKEN: 'test-token' }, now };
  const empty = await discover({ ...config, sources: ['x'] }, {
    ...options, fetchImpl: async () => json({ meta: { result_count: 0 } }),
  });
  assert.equal(empty.status, 'complete');
  assert.equal(empty.items.length, 0);
  const partial = await discover({ ...config, sources: ['x'] }, {
    ...options, fetchImpl: async () => json({ data: [], errors: [{ detail: 'No permission' }] }),
  });
  assert.equal(partial.status, 'failed');
  assert.match(partial.sources[1].message, /provider errors/);
});

test('rankings are source-local, bounded, and ties share a percentile', async () => {
  const report = await discover(hnOnly, {
    env: {}, now, fetchImpl: async () => json({ hits: [hit('a', 100), hit('b', 100), hit('c', 10)] }),
  });
  const ranked = rankItems(report.items, 2);
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].score, ranked[1].score);
  assert.match(ranked[0].evidence, /not a platform-wide/);
  assert.match(ranked[0].evidence, /No growth measurement/);
});

test('malformed provider shapes and invalid metrics surface as source errors', async () => {
  for (const payload of [{}, { hits: [hit('bad', -1)] }]) {
    const report = await discover(hnOnly, { env: {}, now, fetchImpl: async () => json(payload) });
    assert.equal(report.status, 'failed');
    assert.equal(report.sources[2].status, 'error');
  }
});

test('rate limits are visible and do not claim a complete report', async () => {
  const report = await discover(hnOnly, { env: {}, now, fetchImpl: async () => json({}, 429) });
  assert.equal(report.status, 'failed');
  assert.match(report.sources[2].message, /429.*rate limit/);
});

test('Markdown escapes untrusted titles and mentions incomplete coverage', async () => {
  const report = await discover(config, {
    env: {}, now, fetchImpl: async () => json({ hits: [hit('123', 10, { title: '[fake](https://bad.example) <script>' })] }),
  });
  const markdown = renderMarkdown(report);
  assert.match(markdown, /Status: \*\*partial\*\*/);
  assert.ok(markdown.includes('\\[fake\\]'));
  assert.ok(markdown.includes('\\<script\\>'));
  assert.ok(markdown.includes('not_configured'));
});

test('Reddit research links are separate from collected and ranked content', async () => {
  const calls = [];
  const report = await discover(hnOnly, {
    env: {}, now,
    fetchImpl: async (url) => { calls.push(new URL(url)); return json({ hits: [] }); },
  });
  assert.equal(report.items.length, 0);
  assert.equal(report.sources.some((source) => source.id === 'reddit'), false);
  assert.equal(report.researchLinks.length, 3);
  for (const link of report.researchLinks) {
    const url = new URL(link.url);
    assert.equal(link.platform, 'Reddit');
    assert.equal(url.hostname, 'www.reddit.com');
    assert.equal(url.searchParams.get('t'), 'week');
    assert.match(url.pathname, /^\/r\/(sre|devops|kubernetes)\/top\/$/);
  }
  assert.ok(calls.every((url) => url.hostname === 'hn.algolia.com'));
  const markdown = renderMarkdown(report);
  assert.match(markdown, /Reddit \/ manual research/);
  assert.match(markdown, /No Reddit posts, votes, or comments were collected/);
});

test('existing snapshots without research links remain readable', async () => {
  const report = await discover(hnOnly, { env: {}, now, fetchImpl: async () => json({ hits: [] }) });
  const { researchLinks, ...legacy } = report;
  assert.equal(researchLinks.length, 3);
  assert.deepEqual(reportSchema.parse(legacy).researchLinks, []);
});

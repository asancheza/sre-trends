import test from 'node:test';
import assert from 'node:assert/strict';
import { assignedJson, parseYouTubeHtml, parseTikTokHtml, redditPostFromAttributes, rankManualItems } from '../lib/public-html.mjs';
import { manualReportSchema } from '../lib/manual-schema.mjs';
import { browserDiscover, fetchPublicHtml } from '../lib/browser-discovery.mjs';
import { mergeCollectedItems } from '../lib/merge-discovery.mjs';

const video = (id = 'abcdefghijk', views = '1,234 views') => ({
  videoRenderer: {
    videoId: id, title: { runs: [{ text: 'SRE { demo } "quoted"' }] },
    ownerText: { runs: [{ text: 'Channel' }] },
    viewCountText: { simpleText: views }, publishedTimeText: { simpleText: '2 days ago' },
  },
});
const html = (data) => `<script>var ytInitialData = ${JSON.stringify(data)};</script>`;
const reddit = (extra = {}) => ({
  'post-title': 'An actual title', permalink: '/r/sre/comments/abc123/a_title/',
  author: 'engineer', score: '42', 'comment-count': '7',
  'created-timestamp': '2026-12-20T14:00:00.123000+0000', 'is-promoted': null, ...extra,
});

test('YouTube parses inert embedded JSON, deduplicates and preserves unavailable values', () => {
  const items = parseYouTubeHtml(html({ contents: [video(), video(), video('lmnopqrstuv', '1.2M views')] }));
  assert.equal(items.length, 2);
  const exact = items.find((item) => item.id === 'youtube:abcdefghijk');
  assert.equal(exact.title, 'SRE { demo } "quoted"');
  assert.equal(exact.metrics.views, 1234);
  assert.equal(exact.publishedAt, null);
  assert.equal(exact.publishedLabel, '2 days ago');
  assert.equal(items.find((item) => item.id === 'youtube:lmnopqrstuv').metrics.views, null);
  assert.throws(() => assignedJson('var ytInitialData = {"broken":', 'var ytInitialData ='), /incomplete/);
  assert.throws(() => parseYouTubeHtml('<html>Log in</html>'), /expected embedded data/);
  assert.throws(() => parseYouTubeHtml(html({ contents: [] })), /no video results/);
});

test('Reddit extracts metadata, normalizes timestamps, rejects ads and foreign links', () => {
  const item = redditPostFromAttributes(reddit());
  assert.equal(item.metrics.points, 42);
  assert.equal(item.metrics.comments, 7);
  assert.equal(item.publishedAt, '2026-12-20T14:00:00.123Z');
  assert.equal(item.url, 'https://www.reddit.com/r/sre/comments/abc123/');
  assert.equal(redditPostFromAttributes(reddit({ 'is-promoted': '' })), null);
  assert.equal(redditPostFromAttributes(reddit({ permalink: 'https://evil.example/r/sre/comments/abc123/' })), null);
  assert.equal(redditPostFromAttributes(reddit({ permalink: 'javascript:alert(1)' })), null);
  assert.equal(redditPostFromAttributes(reddit({ score: '-3' })).metrics.points, -3);
  assert.equal(redditPostFromAttributes(reddit({ score: 'hidden', 'comment-count': null })).metrics.points, null);
});

test('TikTok reads structured public metadata and reports missing search data', () => {
  const content = `<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__">${JSON.stringify({
    search: [{ id: '123456789', desc: 'SRE demo', video: {}, author: { uniqueId: 'sre.engineer' },
      createTime: 1797768000, stats: { playCount: 12345, diggCount: 80, commentCount: 4 } }],
  })}</script>`;
  const [item] = parseTikTokHtml(content);
  assert.equal(item.metrics.views, 12345);
  assert.equal(item.metrics.shares, null);
  assert.equal(item.url, 'https://www.tiktok.com/@sre.engineer/video/123456789');
  assert.throws(() => parseTikTokHtml('<html>Log in</html>'), /no structured public video results/);
});

test('manual ranking keeps missing views below known zero views and preserves negative Reddit scores', () => {
  const items = [redditPostFromAttributes(reddit({ score: '-3' })),
    redditPostFromAttributes(reddit({ permalink: '/r/sre/comments/def456/', score: '0' }))];
  assert.deepEqual(rankManualItems(items, 2).map((item) => item.metrics.points), [0, -3]);
});

test('HTML downloader fails visibly on denied, non-HTML and oversized responses', async () => {
  await assert.rejects(fetchPublicHtml('https://example.com', async () => new Response('', { status: 403 })), /403/);
  await assert.rejects(fetchPublicHtml('https://example.com', async () => new Response('{}', { headers: { 'Content-Type': 'application/json' } })), /HTML/);
  await assert.rejects(fetchPublicHtml('https://example.com', async () =>
    new Response('a'.repeat(5 * 1024 * 1024 + 1), { headers: { 'Content-Type': 'text/html' } })), /5 MiB/);
});

test('browser collection uses HTML without Chromium when available and exposes partial failures', async () => {
  let browserClosed = false;
  const report = await browserDiscover({
    query: 'sre', sources: ['youtube', 'reddit'], communities: ['sre'], days: 7, limit: 10,
  }, {
    now: new Date('2026-12-22T12:00:00Z'),
    fetchImpl: async (url) => {
      assert.match(url.searchParams.get('search_query'), /after:2026-12-15/);
      return new Response(html({ results: [video()] }), { headers: { 'Content-Type': 'text/html' } });
    },
    launch: async () => ({
      newPage: async () => ({
        goto: async () => ({ ok: () => false, status: () => 403 }),
        close: async () => {},
      }),
      close: async () => { browserClosed = true; },
    }),
  });

  assert.equal(report.sources[0].method, 'html');
  assert.equal(report.sources[0].status, 'ok');
  assert.equal(report.sources[1].status, 'error');
  assert.match(report.sources[1].message, /403/);
  assert.equal(report.items.length, 1);
  assert.equal(browserClosed, true);
  assert.equal(manualReportSchema.safeParse(report).success, true);
  report.items[0].url = 'https://evil.example/';
  assert.equal(manualReportSchema.safeParse(report).success, false);
});

test('multiple topic searches retain more than 20 eligible videos and preserve deduplicated topic matches', async () => {
    let requests = 0;
    const report = await browserDiscover({
      query: 'cloud engineering,ai engineering', sources: ['youtube'], communities: ['sre'],
      days: 30, limit: 200, perTopic: 20, minViews: 1001,
    }, {
      fetchImpl: async (url) => {
        requests += 1;
        const offset = url.searchParams.get('search_query').startsWith('cloud') ? 0 : 15;
        const data = { contents: Array.from({ length: 16 }, (_, index) =>
          video(String(index + offset).padStart(11, '0'), index + offset === 0 ? '1,000 views' : '1,001 views')) };
        return new Response(html(data), { headers: { 'Content-Type': 'text/html' } });
      },
      launch: async () => { throw new Error('Chromium should not be needed'); },
    });
    assert.equal(requests, 2);
    assert.equal(report.items.length, 30);
    assert.ok(report.items.every((item) => item.metrics.views > 1000));
    assert.deepEqual(new Set(report.items.find((item) => item.id === 'youtube:00000000015').topics),
      new Set(['cloud engineering', 'ai engineering']));
  });

test('career and tooling topics extend existing searches without losing overlapping matches', async () => {
  const topics = ['site reliability engineering', 'kubernetes', 'observability', 'platform engineering',
    'cloud engineering', 'ai engineering', 'llm engineering', 'cloud costs',
    'software engineer career', 'staff engineer career', 'system design interview',
    'sre tools', 'devops tools', 'kubernetes troubleshooting', 'terraform tutorial', 'opentelemetry tutorial',
    'cncf', 'kubecon', 'devsecops'];
  const report = await browserDiscover({
    query: topics.join(','), sources: ['youtube'], communities: ['sre'],
    days: 30, limit: 200, perTopic: 20, minViews: 1001,
  }, {
    fetchImpl: async () => new Response(html({ results: [video()] }), {
      headers: { 'Content-Type': 'text/html' },
    }),
    launch: async () => { throw new Error('Chromium should not be needed'); },
  });
  assert.equal(report.sources[0].status, 'ok');
  assert.equal(report.items.length, 1);
  assert.deepEqual(new Set(report.items[0].topics), new Set(topics));
  assert.equal(manualReportSchema.safeParse(report).success, true);
});

  test('the normal feed falls back per source, excludes unknown or low views and keeps Reddit points independent', () => {
    const [boundary] = parseYouTubeHtml(html({ contents: [video('00000000000', '1,000 views')] }));
    const [eligible] = parseYouTubeHtml(html({ contents: [video('00000000001', '1,001 views')] }));
    const [unknown] = parseYouTubeHtml(html({ contents: [video('00000000002', '1.2M views')] }));
    const browserReport = manualReportSchema.parse({
      version: 1, mode: 'manual-discovery', generatedAt: '2026-12-22T12:00:00Z',
      query: 'cloud engineering', windowDays: 30,
      sources: [
        { id: 'youtube', method: 'html', status: 'ok', message: 'Public results.', count: 3 },
        { id: 'reddit', method: 'chromium', status: 'ok', message: 'Public results.', count: 1 },
      ],
      items: [boundary, eligible, unknown, redditPostFromAttributes(reddit())],
    });
    const collected = mergeCollectedItems(null, browserReport);
    assert.deepEqual(collected.map((item) => item.source), ['youtube', 'reddit']);
    assert.equal(collected[0].publishedAt, null);
    assert.equal(collected[0].publishedLabel, '2 days ago');
    assert.equal(collected[0].origin, 'html');
    const apiItem = { ...collected[0], title: 'API result', origin: undefined };
    const preferred = mergeCollectedItems({ items: [apiItem] }, browserReport);
    assert.equal(preferred.filter((item) => item.source === 'youtube').length, 1);
    assert.equal(preferred[0].title, 'API result');
  });

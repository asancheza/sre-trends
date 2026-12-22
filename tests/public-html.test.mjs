import test from 'node:test';
import assert from 'node:assert/strict';
import { assignedJson, parseYouTubeHtml, parseTikTokHtml, redditPostFromAttributes, rankManualItems } from '../lib/public-html.mjs';
import { manualReportSchema } from '../lib/manual-schema.mjs';
import { browserDiscover, fetchPublicHtml } from '../lib/browser-discovery.mjs';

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

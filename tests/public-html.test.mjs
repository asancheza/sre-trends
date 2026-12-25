import test from 'node:test';
import assert from 'node:assert/strict';
import { assignedJson, parseYouTubeHtml, redditPostFromAttributes, rankManualItems } from '../lib/public-html.mjs';
import { parseTikTokEmbed, parseRedditIndex, parseDevto, parseGithubTrending, parseXTimeline } from '../lib/feeds.mjs';
import { manualReportSchema, manualItemSchema } from '../lib/manual-schema.mjs';
import { browserDiscover, fetchPublicHtml } from '../lib/browser-discovery.mjs';
import { mergeCollectedItems } from '../lib/merge-discovery.mjs';
import { collectYouTubeCreators, medianRecentViews, publicCountLowerBound } from '../lib/youtube-creators.mjs';
import { allowedImageUrl } from '../lib/image-url.mjs';
import { collectAds, parseDetail, parseReach } from '../lib/ad-libraries.mjs';
import { instagramPostFromMeta, threadsPost } from '../lib/social.mjs';
import { cleanTitle, isRelevant } from '../lib/relevance.mjs';
import { itemSignals, matchesCreatorSize, matchesSignal, relativeScores, topOutliers, viewsPerDay, workingPatterns, hookType, structureType, withinPeriod } from '../lib/insights.mjs';

const channelId = `UC${'a'.repeat(22)}`;
const video = (id = 'abcdefghijk', views = '1,234 views') => ({
  videoRenderer: {
    videoId: id, title: { runs: [{ text: 'SRE { demo } "quoted"' }] },
    ownerText: { runs: [{ text: 'Channel', navigationEndpoint: { browseEndpoint: { browseId: channelId } } }] },
    viewCountText: { simpleText: views }, publishedTimeText: { simpleText: '2 days ago' },
  },
});
const html = (data) => `<script>var ytInitialData = ${JSON.stringify(data)};</script>`;
const reddit = (extra = {}) => ({
  'post-title': 'An actual title', permalink: '/r/sre/comments/abc123/a_title/',
  author: 'engineer', score: '42', 'comment-count': '7',
  'created-timestamp': '2026-12-20T14:00:00.123000+0000', 'is-promoted': null, ...extra,
});

test('Instagram and Threads posts keep public counts, dates and canonical links', () => {
  const reel = instagramPostFromMeta({
    url: 'https://www.instagram.com/reel/Abc_1-2/',
    description: '152K likes, 1,052 comments - dev.ops on May 21, 2026: "Kubernetes\nin 2 minutes". ',
    image: 'https://scontent-x.cdninstagram.com/a.jpg',
  });
  assert.equal(reel.id, 'instagram:Abc_1-2');
  assert.equal(reel.title, 'Kubernetes in 2 minutes');
  assert.equal(reel.publishedAt, '2026-05-21T00:00:00.000Z');
  assert.deepEqual([reel.metrics.likes, reel.metrics.comments], [152000, 1052]);
  assert.equal(instagramPostFromMeta({ url: 'https://www.instagram.com/reel/x/', description: 'Log in to Instagram' }), null);

  const record = { path: '/@some.one/post/DeJ_1', publishedAt: '2026-12-01T10:00:00.000Z', text: 'On-call tips', image: null, likes: '1.2K', comments: '', shares: '3' };
  const post = threadsPost(record);
  assert.equal(post.url, 'https://www.threads.com/@some.one/post/DeJ_1');
  assert.deepEqual([post.metrics.likes, post.metrics.comments, post.metrics.shares], [1200, 0, 3]);
  assert.equal(threadsPost({ ...record, path: 'https://evil.example/@a/post/b' }), null);
});

test('images are limited to known platform CDNs over HTTPS', () => {
  assert.ok(allowedImageUrl('https://scontent-sjc3-1.xx.fbcdn.net/a.jpg'));
  assert.ok(allowedImageUrl('https://p16-sign.tiktokcdn-us.com/a.webp'));
  for (const url of ['http://miro.medium.com/a.png', 'https://evil.example/a.png', 'https://fbcdn.net.evil.example/a.png',
    'https://user@miro.medium.com/a.png', 'javascript:alert(1)']) assert.equal(allowedImageUrl(url), false, url);
});

test('ad samples dedupe creative variants, drop unsafe values and report blocked queries', async () => {
  const record = (id, extra = {}) => ({ id, advertiser: 'Datadog', text: 'Watch your  clusters', imageUrl: 'https://evil.example/x.png', ...extra });
  const result = await collectAds(['kubernetes', 'devops'], {
    render: async (url) => {
      if (url.endsWith('?id=1213377857224400')) return { text: 'EU ad delivery\nReach\n9,100', links: [] };
      if (url.includes('?id=') || url.includes('/detail/')) throw new Error('no detail');
      if (url.includes('devops')) throw new Error('blocked');
      return url.includes('linkedin') ? [record('1744809586', { advertiser: '' })]
        : [record('1720435155650819'), record('1213377857224400'), record('"><script>')];
    },
  });
  assert.deepEqual(result.ads.map((ad) => [ad.id, ad.text, ad.imageUrl]),
    [['meta:1720435155650819', 'Watch your clusters', undefined]]);
  assert.equal(result.ads[0].url, 'https://www.facebook.com/ads/library/?id=1720435155650819');
  assert.equal(result.ads[0].reach, undefined);
  assert.deepEqual(parseReach('meta', 'EU ad delivery\n\u200b\nReach\n695,832'), { metric: 'reach', label: '695,832', min: 695832 });
  assert.deepEqual(['< 1k', '20k-30k', '500k-1M'].map((range) => parseReach('linkedin', `Total Impressions\n${range}`).min), [0, 20000, 500000]);
  assert.equal(result.adCollection.status, 'partial');
  assert.match(result.adCollection.message, /no accessible results for devops/);
});

test('X profile widget keeps original posts with public counts', () => {
  const tweet = (id_str, extra = {}) => ({ content: { tweet: {
    id_str, full_text: 'Deleting alerts &amp; sleeping better https://t.co/abc', created_at: 'Wed Nov 12 21:08:00 +0000 2025',
    favorite_count: 202, reply_count: 3, retweet_count: 76, user: { screen_name: 'sre_person' }, ...extra,
  } } });
  const entries = [tweet('1'), tweet('2', { full_text: 'RT @other: something long enough here' }),
    tweet('3', { in_reply_to_screen_name: 'other' })];
  const items = parseXTimeline(`<script id="__NEXT_DATA__" type="application/json">${
    JSON.stringify({ props: { pageProps: { timeline: { entries } } } })}</script>`);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'Deleting alerts & sleeping better');
  assert.deepEqual(items[0].metrics, { views: null, likes: 202, comments: 3, shares: 76, points: null });
  assert.equal(manualItemSchema.parse(items[0]).url, 'https://x.com/sre_person/status/1');
  assert.throws(() => parseXTimeline('<html>Rate limit exceeded</html>'), /no timeline/);
});

test('a rate-limited X widget falls back to the snapshot after a single request', async () => {
  const post = { id: 'x:1', source: 'x', title: 'Deleting alerts and sleeping better', author: '@b0rk', url: 'https://x.com/b0rk/status/1',
    publishedAt: '2025-11-12T21:08:00.000Z', publishedLabel: null, metrics: { views: null, likes: 202, comments: 3, shares: 76, points: null } };
  let requests = 0;
  const report = await browserDiscover({ query: 'sre', sources: ['x'], communities: ['sre'], days: 7, limit: 10 }, {
    fetchImpl: async () => { requests += 1; return new Response('', { status: 429 }); },
    xSnapshot: { capturedAt: '2026-12-23T00:00:00.000Z', accounts: { b0rk: [post] } },
  });
  assert.equal(requests, 1);
  assert.equal(report.items.length, 1);
  assert.equal(report.sources[0].status, 'partial');
  assert.match(report.sources[0].message, /snapshot taken 2026-12-23/);
});

test('ad details keep safe destination links, audience and demographic shares', () => {
  const meta = parseDetail('meta', {
    text: 'Age\n18-65+ years old\nGender\nAll\nFrance\tCountry\tIncluded\nFrance\n25-34\nMale\n3,000\nGermany\n35-44\nFemale\n1,000',
    links: [{ control: '', lines: ['EXAMPLE.COM', 'State of AI', 'Learn More'],
      href: 'https://l.facebook.com/l.php?u=https%3A%2F%2Fexample.com%2Freport%3Futm_source%3Dx%26id%3D1&h=abc' }],
  });
  assert.deepEqual(meta.link, { url: 'https://example.com/report?id=1', title: 'State of AI' });
  assert.equal(meta.cta, 'Learn More');
  assert.deepEqual(meta.audience, ['Targeted: age 18-65+ · all genders · France', 'Top countries: France 75%, Germany 25%',
    'Top ages: 25-34 75%, 35-44 25%', 'Gender: Male 75%, Female 25%']);
  const linkedin = parseDetail('linkedin', {
    text: 'About the ad\n\nLinkedIn Article Ad\n\nPaid for by Acme GmbH\n\nRan from Dec 21, 2026 to Dec 23, 2026\nLocation\n\nTargeting includes France\nTargeting excludes India\n',
    links: [{ control: 'ad_library_ad_preview_article_content', href: 'https://www.linkedin.com/pulse/post?trk=x', lines: ['News', 'Rogue agents', 'A portfolio manager…'] },
      { control: 'ad_library_ad_preview_content_image', href: 'javascript:alert(1)', lines: [] }],
  });
  assert.deepEqual(linkedin.link, { url: 'https://www.linkedin.com/pulse/post', title: 'Rogue agents', description: 'A portfolio manager…' });
  assert.deepEqual([linkedin.format, linkedin.paidBy, linkedin.startedLabel], ['LinkedIn Article Ad', 'Acme GmbH', 'Dec 21, 2026']);
  assert.deepEqual(linkedin.audience, ['Location: France; excludes India']);
});

test('outliers compare against the channel median and velocity reads abbreviated ages', () => {
  assert.equal(medianRecentViews([1, 2, 3, 4].map(() => ({ viewsLabel: '2,000 views' }))), undefined);
  assert.equal(medianRecentViews(['100', '200', '300', '400', '9,000'].map((n) => ({ viewsLabel: `${n} views` }))), 300);
  const creator = { id: channelId, medianViews: 1000, subscribersLowerBound: 5000, sourceVideoIds: [] };
  const item = (id, views, publishedLabel) => ({
    id, source: 'youtube', creatorId: channelId, title: 'Why pods die', url: 'https://example.com', author: 'a',
    topics: ['kubernetes'], publishedAt: null, publishedLabel, collectedAt: '2026-12-23T00:00:00.000Z', metrics: { views },
  });
  assert.equal(viewsPerDay(item('a', 4000, '2w ago')), 286);
  assert.equal(viewsPerDay(item('a', 4000, 'Streamed 5h ago')), 4000);
  assert.equal(viewsPerDay(item('a', 6000, '2mo ago')), 100);
  assert.equal(viewsPerDay(item('a', 6000, null)), null);
  assert.equal(itemSignals(item('a', 3000, '1d ago'), [creator]).hiddenGem, true);
  assert.equal(itemSignals({ ...item('a', 3000, '1d ago'), source: 'tiktok' }, [creator]).outlier, null);
  const top = topOutliers({ items: [item('a', 1500, '1d ago'), item('b', 2500, '1d ago'), item('c', 9000, '1d ago')], creators: [creator] }, { topic: 'Kubernetes' });
  assert.deepEqual(top.map((entry) => entry.outlier), [9, 2.5]);
});

test('off-topic hashtag clips are dropped and hashtags are removed from titles', () => {
  const tiktok = (title) => isRelevant({ source: 'tiktok', title });
  assert.equal(tiktok('Meilleur Commande minecraft pour terraformer #terraform #devops'), false);
  assert.equal(tiktok('Mars terraform #terraform #educational'), false);
  assert.equal(tiktok('Línea 4 #cncf #alstom'), false);
  assert.equal(tiktok('Crossplane vs Terraform #devops'), true);
  assert.equal(cleanTitle('AWS Skill Builder is great! #AWS #cloud'), 'AWS Skill Builder is great!');
  assert.equal(cleanTitle('My #Cursor setup for C# | #dev'), 'My Cursor setup for C#');
  assert.equal(cleanTitle('#devops #kubernetes'), 'devops · kubernetes');
});

test('posts are scored within their platform and small or unmeasured groups are left out', () => {
  const post = (source, id, metrics, title = 'Why pods die') => ({
    id: `${source}${id}`, source, title, url: 'https://example.com', topics: ['kubernetes'], publishedLabel: null,
    publishedAt: '2026-12-01T00:00:00.000Z', collectedAt: '2026-12-23T00:00:00.000Z',
    metrics: { views: null, points: null, likes: null, comments: null, ...metrics },
  });
  const items = [
    ...[100, 100, 100, 100, 500].map((views, index) => post('youtube', index, { views })),
    ...[1, 2, 3].map((likes) => post('x', likes, { likes })),
    post('medium', 1, {}),
  ];
  const scores = relativeScores(items);
  assert.equal(scores.get('youtube4'), 5);
  assert.equal(scores.size, 5);
  assert.equal(workingPatterns(items).topics[0].count, 5);
  assert.equal(workingPatterns(items).topics[0].examples[0].id, 'youtube4');
  assert.equal(matchesSignal(items[4], 'viral', undefined, 5), false);
  assert.equal(matchesSignal({ ...items[4], publishedAt: '2026-12-20T00:00:00.000Z' }, 'viral', undefined, 5), true);
  assert.equal(matchesSignal({ ...items[4], publishedAt: '2026-01-01T00:00:00.000Z' }, 'classic', undefined, 5), true);
  assert.equal(matchesCreatorSize('small', undefined), false);
  assert.equal(matchesCreatorSize('mid', { subscribersLowerBound: 10_000 }), true);
});

test('titles are classified and periods exclude undated posts', () => {
  assert.equal(hookType('I cut our AWS bill by 40%'), 'Specific result');
  assert.equal(hookType('The truth about on-call'), 'Curiosity gap');
  assert.equal(structureType('Kubernetes vs Nomad'), 'Comparison');
  const dated = { collectedAt: '2026-12-23T00:00:00.000Z', publishedAt: '2026-12-10T00:00:00.000Z' };
  assert.equal(withinPeriod(dated, '7'), false);
  assert.equal(withinPeriod(dated, '30'), true);
  assert.equal(withinPeriod({ publishedLabel: null }, '30'), false);
  assert.equal(withinPeriod({ publishedLabel: null }, 'all'), true);
});

test('the Reddit index fallback keeps dated posts and never invents votes', () => {
  const posts = parseRedditIndex(feed(
    ['How do you run on-call? - Reddit', 'https://news.google.com/rss/articles/AAA?oc=5', 'Mon, 21 Dec 2026 10:00:00 GMT'],
    ['sre - Reddit', 'https://news.google.com/rss/articles/BBB', 'Mon, 21 Dec 2026 10:00:00 GMT'],
  ), 'sre');
  assert.equal(posts.length, 1);
  assert.equal(posts[0].title, 'How do you run on-call?');
  assert.equal(posts[0].author, 'r/sre');
  assert.equal(posts[0].metrics.points, null);
  assert.equal(manualItemSchema.safeParse(posts[0]).success, true);
});

test('dev.to articles keep public reactions and rank by engagement', () => {
  const entry = (id, reactions, url = `https://dev.to/a/${id}`) => ({
    id, title: `Post ${id}`, url, public_reactions_count: reactions, comments_count: 1,
    published_at: '2026-12-20T00:00:00Z', user: { name: 'Ana' },
  });
  const posts = parseDevto(JSON.stringify([entry(1, 5), entry(2, 90), entry(3, 500, 'https://evil.example/x')]));
  assert.deepEqual(rankManualItems(posts, 5).map((post) => post.id), ['devto:2', 'devto:1']);
  assert.equal(manualItemSchema.safeParse(posts[0]).success, true);
  const collected = mergeCollectedItems(null, {
    query: 'devops', generatedAt: '2026-12-22T00:00:00.000Z', items: posts,
    sources: [{ id: 'devto', method: 'api', status: 'ok', message: '', count: 2 }],
  });
  assert.equal(collected.length, 2);
});

test('GitHub Trending keeps only infrastructure repositories and ranks by new stars', () => {
  const row = (repo, description, stars) => `<article class="Box-row">
    <h2 class="h3"><a href="/login?return_to=%2F${repo}">Star</a><a href="/${repo}">${repo}</a></h2>
    <p class="col-9 color-fg-muted my-1">${description}</p>
    <span>${stars} stars this week</span></article>`;
  const repos = parseGithubTrending([
    row('acme/operator', 'A Kubernetes operator &amp; CLI', '42'),
    row('acme/scanner', 'Find vulnerabilities in containers', '1,204'),
    row('acme/game', 'A Minecraft launcher', '9,000'),
    row('acme/tiny', 'Terraform module', '2'),
  ].join(''));
  assert.deepEqual(rankManualItems(repos, 5).map((repo) => [repo.id, repo.metrics.points, repo.topics[0]]), [
    ['github:acme/scanner', 1204, 'cybersecurity'],
    ['github:acme/operator', 42, 'kubernetes'],
  ]);
  assert.equal(repos[0].title, 'acme/operator: A Kubernetes operator & CLI');
  assert.equal(manualItemSchema.safeParse(repos[0]).success, true);
  assert.throws(() => parseGithubTrending('<html></html>'), /markup/);
});

test('YouTube parses inert embedded JSON, deduplicates and preserves unavailable values', () => {
  const items = parseYouTubeHtml(html({ contents: [video(), video(), video('lmnopqrstuv', '1.2M views')] }));
  assert.equal(items.length, 2);
  const exact = items.find((item) => item.id === 'youtube:abcdefghijk');
  assert.equal(exact.title, 'SRE { demo } "quoted"');
  assert.equal(exact.metrics.views, 1234);
  assert.equal(exact.creatorId, channelId);
  assert.equal(exact.publishedAt, null);
  assert.equal(exact.publishedLabel, '2 days ago');
  assert.equal(items.find((item) => item.id === 'youtube:lmnopqrstuv').metrics.views, null);
  assert.throws(() => assignedJson('var ytInitialData = {"broken":', 'var ytInitialData ='), /incomplete/);
  assert.throws(() => parseYouTubeHtml('<html>Log in</html>'), /expected embedded data/);
  assert.throws(() => parseYouTubeHtml(html({ contents: [] })), /no video results/);
});

test('public rounded counts establish conservative thresholds without inventing exact counts', () => {
  assert.equal(publicCountLowerBound('2.67K subscribers'), 2665);
  assert.equal(publicCountLowerBound('2.67 thousand subscribers, 21 videos'), 2665);
  assert.equal(publicCountLowerBound('1,000 subscribers'), 1000);
  assert.equal(publicCountLowerBound('1K subscribers'), 500);
  assert.equal(publicCountLowerBound('1.001K views'), 1001);
  assert.equal(publicCountLowerBound('1.2M views'), 1150000);
  assert.equal(publicCountLowerBound('Subscribers hidden'), null);
});

test('creator collection preserves Popular order, excludes ambiguous counts and exposes partial failures', async () => {
  const ids = ['a', 'b', 'c'].map((letter) => `UC${letter.repeat(22)}`);
  const items = ids.map((creatorId, index) => ({
    id: `youtube:${String(index).padStart(11, '0')}`, creatorId, topics: ['software engineer career'],
  }));
  const videos = Array.from({ length: 7 }, (_, index) => ({
    title: `Fixture video ${index}`, url: `https://www.youtube.com/watch?v=${String(index).padStart(11, '0')}`,
    viewsLabel: index === 1 ? '1K views' : '12,345 views', publishedLabel: '2 years ago',
  }));
  const result = await collectYouTubeCreators(items, {
    limit: 3,
    render: async (url) => {
      if (url.includes(ids[2])) throw new Error('Public page returned HTTP 403.');
      return {
        id: url.includes(ids[0]) ? ids[0] : ids[1], name: 'Fixture creator', popular: true,
        subscriberLabel: url.includes(ids[0]) ? '2.67K subscribers' : '1K subscribers',
        avatarUrl: 'https://yt3.googleusercontent.com/fixture=s900',
        videos: [
          { ...videos[0], title: 'Credential-bearing URL', url: 'https://user:password@www.youtube.com/watch?v=abcdefghijk' },
          videos[0], ...videos, { ...videos[0], url: 'https://evil.example/watch?v=abcdefghijk' },
        ],
      };
    },
  });
  assert.equal(result.creatorCollection.status, 'partial');
  assert.equal(result.creatorCollection.skipped.length, 1);
  assert.match(result.creatorCollection.errors[0].message, /403/);
  assert.equal(result.creators.length, 1);
  assert.equal(result.creators[0].topVideos.length, 5);
  assert.deepEqual(result.creators[0].topVideos.map((item) => item.title),
    ['Fixture video 0', 'Fixture video 2', 'Fixture video 3', 'Fixture video 4', 'Fixture video 5']);
  assert.deepEqual(result.creators[0].sourceVideoIds, [items[0].id]);
  assert.equal(result.creators[0].subscriberLabel, '2.67K subscribers');
  assert.equal(result.creators[0].avatarUrl, 'https://yt3.googleusercontent.com/fixture=s900');
  assert.ok(result.creators[0].topVideos.every((item) => item.viewsLowerBound > 1000));
});

test('the creator limit is shared across topics, most-viewed channels first', async () => {
  const ids = ['a', 'b', 'c'].map((letter) => `UC${letter.repeat(22)}`);
  const item = (creatorId, topic, views) => ({ creatorId, topics: [topic], metrics: { views } });
  const requested = [];
  await collectYouTubeCreators([
    item(ids[0], 'sre', 5000), item(ids[1], 'sre', 9000), item(ids[2], 'cncf', 2000),
  ], { limit: 2, render: async (url) => { requested.push(url.split('/')[4]); return {}; } });
  assert.deepEqual(requested, [ids[1], ids[2]]);
});

test('creator collection rejects unverified Popular tabs and mismatched channel identities', async () => {
  for (const raw of [{ id: channelId, popular: false }, { id: `UC${'b'.repeat(22)}`, popular: true }]) {
    const result = await collectYouTubeCreators([{ id: 'youtube:abcdefghijk', creatorId: channelId }], {
      limit: 1, render: async () => ({ name: 'Unverified creator', ...raw }),
    });
    assert.equal(result.creators.length, 0);
    assert.equal(result.creatorCollection.status, 'error');
    assert.equal(result.creatorCollection.errors.length, 1);
    assert.match(result.creatorCollection.errors[0].message, /identity|Popular/);
  }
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

const embed = (tag, videoList) => `<script id="__FRONTITY_CONNECT_STATE__" type="application/json">${
  JSON.stringify({ source: { data: { [`/embed/tag/${tag}`]: { videoList } } } })}</script>`;
const clip = (id, desc, playCount = 5000) => ({ id, desc, playCount, authorUniqueId: 'sre.engineer' });

test('TikTok hashtag embeds keep views, date from the video ID and drop unrelated #sre clips', () => {
  const items = parseTikTokEmbed(embed('sre', [clip('1', '#sre #kubernetes tips'), clip('2', '#sre sunset')]), 'sre');
  assert.deepEqual(items.map((item) => item.url), ['https://www.tiktok.com/@sre.engineer/video/1']);
  assert.equal(items[0].metrics.views, 5000);
  assert.equal(items[0].publishedAt, null);
  const id = String(BigInt(Date.parse('2024-05-01T12:00:00Z') / 1000) << 32n);
  assert.equal(parseTikTokEmbed(embed('sre', [clip(id, '#sre #devops')]), 'sre')[0].publishedAt, '2024-05-01T12:00:00.000Z');
  assert.throws(() => parseTikTokEmbed('<html>Log in</html>', 'sre'), /embedded data/);
});

const feed = (...entries) => `<?xml version="1.0"?><rss><channel>${entries.map(([title, link, date]) =>
  `<item><title><![CDATA[${title}]]></title><link>${link}</link><pubDate>${date}</pubDate></item>`).join('')}</channel></rss>`;

test('RSS articles are windowed, unscored by engagement, ordered by date and reach the feed', async () => {
  const report = await browserDiscover({
    query: 'kubernetes', sources: ['medium'], communities: ['sre'], days: 7, limit: 10,
  }, {
    now: new Date('2026-12-22T12:00:00Z'),
    fetchImpl: async () => new Response(feed(
      ['Older & useful', 'https://blog.example/older?source=rss', 'Fri, 18 Dec 2026 10:00:00 GMT'],
      ['Newest', 'https://medium.com/p/newest', 'Mon, 21 Dec 2026 10:00:00 GMT'],
      ['Stale', 'https://medium.com/p/stale', 'Tue, 01 Dec 2026 10:00:00 GMT'],
      ['Unsafe', 'javascript:alert(1)', 'Mon, 21 Dec 2026 10:00:00 GMT'],
    ), { headers: { 'Content-Type': 'text/xml' } }),
  });
  assert.equal(report.sources[0].status, 'ok');
  const collected = mergeCollectedItems(null, report);
  assert.deepEqual(collected.map((item) => item.title), ['Newest', 'Older & useful']);
  assert.equal(collected[1].url, 'https://blog.example/older');
  assert.match(collected[0].evidence, /publish date only/);
  assert.equal(collected[0].metrics.views, null);
});

test('a failed feed is visible without discarding the others', async () => {
  const report = await browserDiscover({
    query: 'kubernetes', sources: ['substack'], communities: ['sre'], days: 7, limit: 10,
  }, {
    now: new Date('2026-12-22T12:00:00Z'),
    fetchImpl: async (url) => url.includes('latent') ? new Response('', { status: 403 })
      : new Response(feed(['Post', 'https://blog.example/post', 'Mon, 21 Dec 2026 10:00:00 GMT']),
        { headers: { 'Content-Type': 'application/xml' } }),
  });
  assert.equal(report.sources[0].status, 'partial');
  assert.match(report.sources[0].message, /latent.*403/);
  assert.equal(report.items.length, 1);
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
      if (String(url).startsWith('https://news.google.com/')) return new Response('', { status: 403 });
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
  assert.match(report.sources[1].message, /Google News index returned no posts/);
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

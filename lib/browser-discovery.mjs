import { chromium } from 'playwright';
import { manualReportSchema } from './manual-schema.mjs';
import { parseYouTubeHtml, redditPostFromAttributes, rankManualItems } from './public-html.mjs';
import { SUBSTACK_FEEDS, topicTags, parseFeed, parseTikTokEmbed } from './feeds.mjs';
import { MIN_VIDEO_VIEWS } from './ranking.mjs';
import { collectYouTubeCreators } from './youtube-creators.mjs';
import { collectAds } from './ad-libraries.mjs';
import { SOCIAL_TAG_LIMIT, collectInstagram, collectThreads } from './social.mjs';

const MAX_HTML = 5 * 1024 * 1024;
const MESSAGE = 'Bounded public-page sample, not a platform-wide viral ranking. Missing metrics stay unavailable; relative or missing dates do not prove freshness.';

export async function fetchPublicHtml(url, fetchImpl = fetch, type = 'html') {
  let response;
  try {
    response = await fetchImpl(url, {
      signal: AbortSignal.timeout(20_000), redirect: 'error',
      headers: { Accept: type === 'xml' ? 'application/rss+xml, application/xml' : 'text/html' },
    });
  } catch {
    throw new Error('Public HTML request failed or timed out.');
  }
  if (!response.ok) throw new Error(`Public HTML returned HTTP ${response.status}.`);
  const contentType = response.headers.get('content-type') || '';
  if (type === 'xml' ? !/xml/.test(contentType) : !contentType.includes('text/html')) {
    throw new Error(`Expected an ${type === 'xml' ? 'RSS' : 'HTML'} response.`);
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Public HTML response had no body.');
  const chunks = [];
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_HTML) throw new Error('Public HTML exceeded the 5 MiB limit.');
      chunks.push(value);
    }
  } finally { await reader.cancel(); }
  return Buffer.concat(chunks).toString('utf8');
}

export function redditAttributesFromPage() {
  return [...document.querySelectorAll('shreddit-post')].map((post) =>
    Object.fromEntries(['post-title', 'permalink', 'author', 'score', 'comment-count',
      'created-timestamp', 'is-promoted'].map((name) => [name, post.getAttribute(name)])));
}

export async function browserDiscover({ query, sources, communities, days, limit, perTopic = 20, minViews = MIN_VIDEO_VIEWS, creatorLimit = 0, creatorSeeds = [], adQueries = [] }, {
  now = new Date(), fetchImpl = fetch, launch = () => chromium.launch({ headless: true }),
} = {}) {
  const results = [];
  const statuses = [];
  const topics = query.split(',').map((topic) => topic.trim()).filter(Boolean);
  let browser;
  let creatorResult = {};
  let adResult = {};
  async function contentPage(url, ready, extract) {
    browser ||= await launch();
    const page = await browser.newPage({ locale: 'en-US' });
    try {
      // Meta answers 403 first and then renders the public results, so wait for content, not status.
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 });
      await ready(page).waitFor({ state: 'attached', timeout: 25_000 });
      await page.waitForTimeout(2000);
      return await extract(page);
    } finally { await page.close(); }
  }
  async function renderedPage(url, selector, extract) {
    browser ||= await launch();
    const page = await browser.newPage({ locale: 'en-US' });
    try {
      const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 });
      if (response && !response.ok()) throw new Error(`Public page returned HTTP ${response.status()}.`);
      try {
        await page.waitForSelector(selector, { timeout: 20_000, state: 'attached' });
      } catch {
        if (/log in|login|sign in/i.test(await page.title())) {
          throw new Error('This public search requires login. No account session or login bypass was used.');
        }
        throw new Error('The rendered page exposed no accessible results within 20 seconds. It may be blocked or its markup may have changed.');
      }
      return await extract(page);
    } finally { await page.close(); }
  }
  try {
    for (const id of sources) {
      const method = { youtube: 'html', reddit: 'chromium', tiktok: 'embed', substack: 'rss', medium: 'rss', instagram: 'chromium', threads: 'chromium' }[id];
      const status = { id, method, status: 'ok', message: MESSAGE, count: 0 };
      statuses.push(status);
      try {
        let items;
        if (id === 'youtube') {
          items = [];
          const errors = [];
          const since = new Date(now.getTime() - days * 86_400_000).toISOString().slice(0, 10);
          for (const topic of topics) {
            try {
              const url = new URL('https://www.youtube.com/results');
              url.search = new URLSearchParams({ search_query: `${topic} after:${since}`, hl: 'en' }).toString();
              let matches;
              let htmlError;
              try { matches = parseYouTubeHtml(await fetchPublicHtml(url, fetchImpl)); }
              catch (error) { htmlError = error instanceof Error ? error.message : 'HTML extraction failed.'; }
              if (!matches) {
                status.method = 'chromium';
                try {
                  matches = await renderedPage(url.href, 'ytd-video-renderer',
                    async (page) => parseYouTubeHtml(await page.content()));
                } catch {
                  throw new Error(`${htmlError} Chromium also exposed no accessible video results.`);
                }
              }
              items.push(...matches.slice(0, perTopic).map((item) => ({ ...item, topics: [topic] })));
            } catch (error) {
              errors.push(`${topic}: ${error instanceof Error ? error.message : 'Extraction failed.'}`);
            }
          }
          if (errors.length && !items.length) throw new Error(errors.join(' ').slice(0, 2000));
          if (errors.length) {
            status.status = 'partial';
            status.message = `${MESSAGE} Failed topics: ${errors.join(' ')}`.slice(0, 2000);
          }
          status.message += ` ${topics.length} topic searches; up to ${perTopic} results sampled per topic.`;
        } else if (id === 'reddit') {
          items = [];
          for (const community of communities) {
            const url = new URL(`https://www.reddit.com/r/${community}/top/`);
            url.searchParams.set('t', days <= 7 ? 'week' : 'month');
            const posts = await renderedPage(url.href, 'shreddit-post',
              async (page) => page.evaluate(redditAttributesFromPage));
            items.push(...posts.map(redditPostFromAttributes).filter(Boolean));
          }
          if (!items.length) throw new Error('No Reddit posts could be extracted from the rendered pages.');
          status.message = `Top posts from r/${communities.join(', r/')} (${days <= 7 ? 'week' : 'month'}); not keyword-filtered. ${MESSAGE}`;
        } else if (id === 'instagram' || id === 'threads') {
          const targets = topicTags(topics, 'tiktok').slice(0, SOCIAL_TAG_LIMIT);
          const found = await (id === 'instagram' ? collectInstagram : collectThreads)(targets, {
            render: contentPage, perTag: Math.min(perTopic, 10), since: now.getTime() - days * 86_400_000,
          });
          items = found.items;
          if (found.errors.length && !items.length) throw new Error(found.errors.join(' ').slice(0, 2000));
          status.message = id === 'instagram'
            ? `Experimental: public Instagram popular pages (${targets.length} tags), ranked by likes and comments. Popular reels are not necessarily recent.`
            : `Experimental: public Threads search (${targets.length} tags), last ${days} days, ranked by likes, replies and reposts.`;
          if (found.errors.length) {
            status.status = 'partial';
            status.message = `${status.message} Failed: ${found.errors.join(' ')}`.slice(0, 2000);
          }
        } else {
          items = [];
          const errors = [];
          const targets = id === 'substack' ? SUBSTACK_FEEDS : topicTags(topics, id);
          const since = now.getTime() - days * 86_400_000;
          for (const [target, topic] of targets) {
            const url = id === 'substack' ? target : id === 'medium'
              ? `https://medium.com/feed/tag/${target}` : `https://www.tiktok.com/embed/tag/${target}`;
            try {
              const body = await fetchPublicHtml(url, fetchImpl, id === 'tiktok' ? 'html' : 'xml');
              const matches = id === 'tiktok' ? parseTikTokEmbed(body, target)
                : parseFeed(body, id).filter((item) => item.publishedAt && Date.parse(item.publishedAt) >= since);
              items.push(...matches.slice(0, perTopic).map((item) => ({ ...item, topics: [topic] })));
            } catch (error) {
              errors.push(`${target}: ${error instanceof Error ? error.message : 'Extraction failed.'}`);
            }
          }
          if (errors.length && !items.length) throw new Error(errors.join(' ').slice(0, 2000));
          status.message = id === 'substack'
            ? `RSS from ${targets.length} selected publications, last ${days} days, newest first. Topics reflect each publication's focus. RSS has no engagement metrics.`
            : id === 'medium' ? `RSS from ${targets.length} topic tags (about ten latest per tag), last ${days} days, newest first. RSS has no engagement metrics.`
              : `Experimental: public TikTok hashtag embeds (${targets.length} tags). Samples are not necessarily recent and have no publish date.`;
          if (errors.length) {
            status.status = 'partial';
            status.message = `${status.message} Failed: ${errors.join(' ')}`.slice(0, 2000);
          }
        }
        const video = id === 'youtube' || id === 'tiktok';
        const eligible = video ? items.filter((item) =>
          item.metrics.views !== null && item.metrics.views >= minViews) : items;
        const ranked = rankManualItems(eligible, limit);
        results.push(...ranked);
        status.count = ranked.length;
        if (video) status.message = `${status.message} Only videos with at least ${minViews.toLocaleString('en')} known views are retained.`.slice(0, 2000);
      } catch (error) {
        status.status = 'error';
        status.message = error instanceof Error && !/Timeout|page\.|browserType|Executable/.test(error.message)
          ? error.message : 'Browser could not load public results. Blocking, login, missing Chromium or markup changes may prevent extraction. No access checks were bypassed.';
      }
    }
    if (creatorLimit > 0 && sources.includes('youtube')) {
      creatorResult = await collectYouTubeCreators(results.filter((item) => item.source === 'youtube'), {
        limit: creatorLimit, seedUrls: creatorSeeds, now,
        render: (url, extract) => renderedPage(url,
          'yt-lockup-view-model, ytd-rich-grid-media, ytd-grid-video-renderer', extract),
      });
    }
    if (adQueries.length) adResult = await collectAds(adQueries, { render: contentPage, now });
  } finally { if (browser) await browser.close(); }
  return manualReportSchema.parse({
    version: 1, mode: 'manual-discovery', generatedAt: now.toISOString(),
    query, windowDays: days, minVideoViews: minViews, sources: statuses, items: results, ...creatorResult, ...adResult,
  });
}

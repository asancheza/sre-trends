import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { manualReportSchema } from './manual-schema.mjs';
import { collectHooks } from './hooks.mjs';
import { parseYouTubeHtml, redditPostFromAttributes, rankManualItems } from './public-html.mjs';
import { SUBSTACK_FEEDS, TECHCRUNCH_FEEDS, DEVTO_TAGS, devtoUrl, parseDevto, GITHUB_TRENDING_URLS, parseGithubTrending, X_PROFILES, xProfileUrl, parseXTimeline, topicTags, parseFeed, parseTikTokEmbed, redditIndexUrl, parseRedditIndex } from './feeds.mjs';
import { MIN_VIDEO_VIEWS } from './ranking.mjs';
import { collectYouTubeCreators } from './youtube-creators.mjs';
import { collectAds } from './ad-libraries.mjs';
import { SOCIAL_TAG_LIMIT, collectInstagram, collectThreads } from './social.mjs';

const MAX_HTML = 5 * 1024 * 1024;
const MESSAGE = 'Bounded public-page sample, not a platform-wide viral ranking. Missing metrics stay unavailable; relative or missing dates do not prove freshness.';

async function readXSnapshot() {
  try { return JSON.parse(await readFile(new URL('../data/x-snapshot.json', import.meta.url), 'utf8')); }
  catch { return {}; }
}

export async function fetchPublicHtml(url, fetchImpl = fetch, type = 'html') {
  const kind = { html: 'HTML', xml: 'RSS', json: 'JSON' }[type];
  const accept = { html: 'text/html', xml: 'application/rss+xml, application/xml', json: 'application/json' }[type];
  let response;
  try {
    response = await fetchImpl(url, {
      signal: AbortSignal.timeout(20_000), redirect: 'error',
      // TechCrunch rejects Node's default agent, so feeds are requested under the project's own name.
      headers: type === 'html' ? { Accept: accept }
        : { Accept: accept, 'User-Agent': 'sre-trends/1.0 (+https://github.com/asancheza/sre-trends)' },
    });
  } catch {
    throw new Error('Public HTML request failed or timed out.');
  }
  if (!response.ok) throw new Error(`Public HTML returned HTTP ${response.status}.`);
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes(type === 'html' ? 'text/html' : type)) {
    throw new Error(`Expected an ${kind} response.`);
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

export async function browserDiscover({ query, sources, communities, days, limit, perTopic = 20, minViews = MIN_VIDEO_VIEWS, creatorLimit = 0, creatorSeeds = [], adQueries = [], hookLimit = 0 }, {
  now = new Date(), fetchImpl = fetch, launch = () => chromium.launch({ headless: true }), xSnapshot,
} = {}) {
  const results = [];
  const statuses = [];
  const topics = query.split(',').map((topic) => topic.trim()).filter(Boolean);
  let browser;
  let creatorResult = {};
  let adResult = {};
  let hookCollection;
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
      const method = { x: 'embed', youtube: 'html', reddit: 'chromium', tiktok: 'embed', substack: 'rss', medium: 'rss', techcrunch: 'rss', devto: 'api', github: 'html', instagram: 'chromium', threads: 'chromium' }[id];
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
            try {
              const posts = await renderedPage(url.href, 'shreddit-post',
                async (page) => page.evaluate(redditAttributesFromPage));
              items.push(...posts.map(redditPostFromAttributes).filter(Boolean));
            } catch { /* Blocked pages fall back to the search index below. */ }
          }
          if (items.length) {
            status.message = `Top posts from r/${communities.join(', r/')} (${days <= 7 ? 'week' : 'month'}); not keyword-filtered. ${MESSAGE}`;
          } else {
            for (const community of communities) {
              try {
                const xml = await fetchPublicHtml(redditIndexUrl(community, days), fetchImpl, 'xml');
                items.push(...parseRedditIndex(xml, community)
                  .toSorted((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)).slice(0, perTopic));
              } catch { /* Reported below when no community yields posts. */ }
            }
            if (!items.length) throw new Error('Reddit blocked the page and the Google News index returned no posts.');
            items.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
            status.method = 'rss';
            status.status = 'partial';
            status.message = `Provisional: Reddit blocked collection, so titles from r/${communities.join(', r/')} come from the Google News index (last ${days} days, newest first). No votes or comments; links open through Google News.`;
          }
        } else if (id === 'devto') {
          items = [];
          const errors = [];
          for (const [tag, topic] of DEVTO_TAGS) {
            // dev.to answers 429 to back-to-back requests.
            await new Promise((resolve) => setTimeout(resolve, 1500));
            try {
              const body = await fetchPublicHtml(devtoUrl(tag, days, perTopic), fetchImpl, 'json');
              items.push(...parseDevto(body).map((item) => ({ ...item, topics: [topic] })));
            } catch (error) {
              errors.push(`${tag}: ${error instanceof Error ? error.message : 'Extraction failed.'}`);
            }
          }
          if (errors.length && !items.length) throw new Error(errors.join(' ').slice(0, 2000));
          status.message = `Most-reacted dev.to articles of the last ${days} days across ${DEVTO_TAGS.length} tags, ranked by reactions and comments.`;
          if (errors.length) {
            status.status = 'partial';
            status.message = `${status.message} Failed: ${errors.join(' ')}`.slice(0, 2000);
          }
        } else if (id === 'x') {
          items = [];
          const errors = [];
          const snapshot = xSnapshot ?? await readXSnapshot();
          let limited = false;
          let reused = 0;
          for (const [name, topic] of X_PROFILES) {
            let posts;
            // The widget is rate limited per address; more requests only extend the wait.
            if (!limited) {
              try {
                posts = parseXTimeline(await fetchPublicHtml(xProfileUrl(name), fetchImpl));
              } catch (error) {
                const message = error instanceof Error ? error.message : 'Extraction failed.';
                errors.push(`@${name}: ${message}`);
                limited = message.includes('429');
              }
            }
            if (!posts && snapshot.accounts?.[name]) { posts = snapshot.accounts[name]; reused += 1; }
            if (posts) items.push(...rankManualItems(posts.map((item) => ({ ...item, topics: [topic] })), perTopic));
          }
          if (errors.length && !items.length) throw new Error(errors.join(' ').slice(0, 2000));
          status.message = `Popular posts of selected accounts from the public profile widget, ranked by likes, replies and reposts. Not a search: many posts are months or years old.`;
          if (reused) status.message += ` ${reused} accounts come from a snapshot taken ${snapshot.capturedAt?.slice(0, 10)}.`;
          if (errors.length) {
            status.status = 'partial';
            status.message = `${status.message} Failed: ${errors.join(' ')}`.slice(0, 2000);
          }
        } else if (id === 'github') {
          items = [];
          const errors = [];
          for (const url of GITHUB_TRENDING_URLS) {
            try { items.push(...parseGithubTrending(await fetchPublicHtml(url, fetchImpl))); }
            catch (error) { errors.push(`${url}: ${error instanceof Error ? error.message : 'Extraction failed.'}`); }
          }
          if (errors.length && !items.length) throw new Error(errors.join(' ').slice(0, 2000));
          status.message = 'GitHub Trending repositories of the past week, ranked by new stars. Only names and descriptions matching infrastructure, cloud, SRE or LLM terms are kept.';
          if (errors.length) {
            status.status = 'partial';
            status.message = `${status.message} Failed: ${errors.join(' ')}`.slice(0, 2000);
          }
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
          const targets = id === 'substack' ? SUBSTACK_FEEDS : id === 'techcrunch' ? TECHCRUNCH_FEEDS : topicTags(topics, id);
          const since = now.getTime() - days * 86_400_000;
          for (const [target, topic] of targets) {
            const url = id === 'substack' || id === 'techcrunch' ? target : id === 'medium'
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
            : id === 'techcrunch' ? `RSS from ${targets.length} TechCrunch tags, last ${days} days, newest first. Some tags publish rarely. RSS has no engagement metrics.`
            : id === 'medium' ? `RSS from ${targets.length} topic tags (about ten latest per tag), last ${days} days, newest first. RSS has no engagement metrics.`
              : `Experimental: public TikTok hashtag embeds (${targets.length} tags). Samples are not necessarily recent; publish dates are derived from video IDs.`;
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
    if (hookLimit > 0 && results.some((item) => item.source === 'youtube')) {
      const hooked = await collectHooks(results, launch, { limit: hookLimit });
      results.splice(0, results.length, ...hooked.items);
      hookCollection = hooked.hookCollection;
    }
  } finally { if (browser) await browser.close(); }
  return manualReportSchema.parse({
    version: 1, mode: 'manual-discovery', generatedAt: now.toISOString(),
    query, windowDays: days, minVideoViews: minViews, sources: statuses, items: results, ...creatorResult, ...adResult, ...(hookCollection && { hookCollection }),
  });
}

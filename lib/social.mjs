import { allowedImageUrl } from './image-url.mjs';
import { TECHNICAL } from './feeds.mjs';

export const SOCIAL_TAG_LIMIT = 5;

const SCALE = { K: 1e3, M: 1e6, B: 1e9 };

export function parseCount(value) {
  const match = String(value ?? '').match(/(\d[\d,]*(?:\.\d+)?)\s*([KMB])?/i);
  return match ? Math.round(Number(match[1].replace(/,/g, '')) * (SCALE[match[2]?.toUpperCase()] || 1)) : null;
}

const item = (source, code, { title, author, url, publishedAt, image, likes, comments, shares = null }) => ({
  id: `${source}:${code}`, source, title: title.replace(/\s+/g, ' ').trim().slice(0, 300), author, url, publishedAt,
  publishedLabel: null, metrics: { views: null, likes, comments, shares, points: null },
  ...(allowedImageUrl(image) ? { imageUrl: image } : {}),
});

export function instagramPostFromMeta({ url, description, image }) {
  const code = url.match(/\/(?:reel|p)\/([\w-]+)/)?.[1];
  const match = String(description || '').match(
    /^([\d.,]+[KMB]?) likes?, ([\d.,]+[KMB]?) comments? - ([\w.]+) on (\w+ \d{1,2}, \d{4}): "([\s\S]*?)"?\.?\s*$/i);
  if (!code || !match) return null;
  const [, likes, comments, author, date, caption] = match;
  const published = new Date(`${date} 00:00:00 UTC`);
  return item('instagram', code, {
    title: caption.trim() || 'Untitled Instagram reel', author,
    url: `https://www.instagram.com/reel/${code}/`,
    publishedAt: Number.isFinite(published.getTime()) ? published.toISOString() : null,
    image, likes: parseCount(likes), comments: parseCount(comments),
  });
}

export function threadsPostsFromDom() {
  return [...document.querySelectorAll('div[data-pressable-container]')].slice(0, 40).map((card) => {
    // Reply chains nest cards, so keep only what belongs to this one.
    const own = (selector) => [...card.querySelectorAll(selector)]
      .filter((element) => element.closest('div[data-pressable-container]') === card);
    const time = own('a[href*="/post/"] time')[0];
    const count = (label) => own('svg')
      .find((svg) => (svg.getAttribute('aria-label') || svg.querySelector('title')?.textContent) === label)
      ?.closest('[role="button"]')?.textContent.replace(label, '') || '';
    const text = own('span[dir="auto"]')
      .filter((span) => !span.closest('a,[role="button"],[translate="no"]') && !span.parentElement.closest('span[dir="auto"]')
        && !span.querySelector('time,svg'))
      .map((span) => {
        const copy = span.cloneNode(true);
        copy.querySelectorAll('[role="button"]').forEach((button) => button.remove());
        return copy.textContent.trim();
      }).filter(Boolean).join(' ');
    return {
      path: time?.closest('a')?.getAttribute('href') || '', publishedAt: time?.getAttribute('datetime') || null, text,
      image: own('picture img')[0]?.src || null,
      likes: count('Like'), comments: count('Comment'), shares: count('Repost'),
    };
  });
}

export function threadsPost(record) {
  const match = record.path.match(/^\/@([\w.]+)\/post\/([\w-]+)/);
  const published = new Date(record.publishedAt || '');
  if (!match || !record.text || !Number.isFinite(published.getTime())) return null;
  return item('threads', match[2], {
    title: record.text, author: match[1], url: `https://www.threads.com/@${match[1]}/post/${match[2]}`,
    publishedAt: published.toISOString(), image: record.image,
    // Threads hides zero counters.
    likes: parseCount(record.likes) ?? 0, comments: parseCount(record.comments) ?? 0,
    shares: parseCount(record.shares) ?? 0,
  });
}

const message = (error) => error instanceof Error && !/Timeout|page\.|locator\./.test(error.message)
  ? error.message : 'No accessible public results (blocked, login wall or changed markup).';

const relevant = (post, tag) => post && (tag !== 'sre' || TECHNICAL.test(post.title));

export async function collectInstagram(targets, { render, perTag }) {
  const items = [];
  const errors = [];
  const seen = new Set();
  for (const [tag, topic] of targets) {
    try {
      const links = await render(`https://www.instagram.com/popular/${tag}/`,
        (page) => page.locator('a[href*="/reel/"]').first(),
        (page) => page.$$eval('a[href*="/reel/"],a[href*="/p/"]', (anchors) => anchors.map((a) => a.href.split('?')[0])));
      for (const url of [...new Set(links)].slice(0, perTag)) {
        if (seen.has(url)) continue;
        seen.add(url);
        try {
          const meta = await render(url, (page) => page.locator('meta[property="og:description"]'),
            (page) => page.evaluate(() => ({
              description: document.querySelector('meta[property="og:description"]')?.content,
              image: document.querySelector('meta[property="og:image"]')?.content,
            })));
          const post = instagramPostFromMeta({ url, ...meta });
          if (relevant(post, tag)) items.push({ ...post, topics: [topic] });
        } catch { /* a single unavailable reel is not a source failure */ }
      }
    } catch (error) {
      errors.push(`${tag}: ${message(error)}`);
    }
  }
  return { items, errors };
}

export async function collectThreads(targets, { render, perTag, since }) {
  const items = [];
  const errors = [];
  for (const [tag, topic] of targets) {
    const found = new Map();
    let failure;
    for (const filter of ['', '&filter=recent']) {
      try {
        const records = await render(`https://www.threads.com/search?q=${encodeURIComponent(tag)}${filter}`,
          (page) => page.locator('div[data-pressable-container]').first(),
          (page) => page.evaluate(threadsPostsFromDom));
        for (const post of records.map(threadsPost)) {
          // Threads search matches loosely ("observant" for observability).
          if (post && (TECHNICAL.test(post.title) || new RegExp(`\\b${tag}\\b`, 'i').test(post.title))
            && Date.parse(post.publishedAt) >= since) found.set(post.id, { ...post, topics: [topic] });
        }
      } catch (error) {
        failure = message(error);
      }
    }
    if (failure && !found.size) errors.push(`${tag}: ${failure}`);
    items.push(...[...found.values()].slice(0, perTag));
  }
  return { items, errors };
}

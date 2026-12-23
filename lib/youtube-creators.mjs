import { avatarUrlSchema, creatorSchema, creatorIdSchema, youtubeChannelUrlSchema } from './creator-schema.mjs';

export function publicCountLowerBound(label) {
  if (typeof label !== 'string') return null;
  const match = label.trim().match(/^((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s*(k|m|b|thousand|million|billion)?\s+(?:subscribers?|views?)(?:,.*)?$/i);
  if (!match) return null;
  const value = Number(match[1].replaceAll(',', ''));
  const scale = { k: 1000, thousand: 1000, m: 1e6, million: 1e6, b: 1e9, billion: 1e9 }[match[2]?.toLowerCase()];
  if (!scale) return Number.isSafeInteger(value) ? value : null;
  const precision = match[1].split('.')[1]?.length || 0;
  const bound = Math.max(0, Math.ceil(value * scale - scale / (10 ** precision) / 2));
  return Number.isSafeInteger(bound) ? bound : null;
}

export function youtubeCreatorPageFromDom() {
  const metadata = document.querySelector('ytd-browse')?.data?.metadata?.channelMetadataRenderer;
  const header = document.querySelector('yt-page-header-renderer, yt-page-header-view-model, ytd-c4-tabbed-header-renderer');
  const subscriberNode = [...header?.querySelectorAll('[aria-label]') || []]
    .find((element) => /subscribers?/i.test(element.getAttribute('aria-label') || ''));
  const subscriberLabel = subscriberNode?.getAttribute('aria-label') ||
    header?.querySelector('#subscriber-count')?.textContent?.trim() || null;
  const popular = [...document.querySelectorAll('[role="tab"]')]
    .find((element) => element.getAttribute('aria-label') === 'Popular' || element.textContent.trim() === 'Popular');
  const videos = [...document.querySelectorAll('yt-lockup-view-model, ytd-rich-grid-media, ytd-grid-video-renderer')].map((card) => {
    const title = card.querySelector('a.ytLockupMetadataViewModelTitle, a#video-title, a#video-title-link');
    const labels = [...card.querySelectorAll('[aria-label]')];
    const views = labels.find((element) => /\bviews?$/i.test(element.getAttribute('aria-label') || ''));
    const date = labels.find((element) => /\bago$/i.test(element.getAttribute('aria-label') || ''));
    return {
      title: title?.textContent?.trim() || '',
      url: title?.href || '',
      viewsLabel: views?.getAttribute('aria-label') || card.querySelector('#metadata-line span')?.textContent?.trim() || null,
      publishedLabel: date?.getAttribute('aria-label') || card.querySelectorAll('#metadata-line span')[1]?.textContent?.trim() || null,
    };
  });
  return {
    id: metadata?.externalId, name: metadata?.title, subscriberLabel, videos,
    avatarUrl: metadata?.avatar?.thumbnails?.at(-1)?.url,
    popular: popular?.getAttribute('aria-selected') === 'true',
  };
}

export function medianRecentViews(videos = []) {
  const counts = videos.map((video) => publicCountLowerBound(video.viewsLabel))
    .filter((count) => count !== null).sort((a, b) => a - b);
  if (counts.length < 5) return undefined;
  const middle = counts.length >> 1;
  const median = Math.round(counts.length % 2 ? counts[middle] : (counts[middle - 1] + counts[middle]) / 2);
  return median > 0 ? median : undefined;
}

// Take each topic's most-viewed channels in turn so the first topics don't use up the limit.
function channelIdsAcrossTopics(items) {
  const byTopic = new Map();
  const valid = items.filter((item) => creatorIdSchema.safeParse(item.creatorId).success)
    .sort((a, b) => (b.metrics?.views || 0) - (a.metrics?.views || 0));
  for (const item of valid) {
    for (const topic of item.topics?.length ? item.topics : ['']) {
      if (!byTopic.has(topic)) byTopic.set(topic, new Set());
      byTopic.get(topic).add(item.creatorId);
    }
  }
  const queues = [...byTopic.values()].map((ids) => [...ids]);
  const picked = new Set();
  while (queues.some((queue) => queue.length)) {
    for (const queue of queues) {
      while (queue.length && picked.has(queue[0])) queue.shift();
      if (queue.length) picked.add(queue.shift());
    }
  }
  return [...picked];
}

export async function collectYouTubeCreators(items, { limit, seedUrls = [], render, now = new Date() }) {
  const candidates = [...new Set([
    ...seedUrls.map((url) => youtubeChannelUrlSchema.parse(url).replace(/\/videos\/?$/, '').replace(/\/$/, '')),
    ...channelIdsAcrossTopics(items).map((id) => `https://www.youtube.com/channel/${id}`),
  ])];
  const creators = [];
  const errors = [];
  const skipped = [];
  const seen = new Set();
  let checked = 0;
  for (const url of candidates) {
    if (checked >= limit) break;
    if (seen.has(url.split('/').at(-1))) continue;
    checked += 1;
    try {
      const load = () => render(`${url}/videos?hl=en`, async (page) => {
        const popular = page.getByRole('tab', { name: 'Popular', exact: true });
        await popular.waitFor({ state: 'visible', timeout: 15_000 });
        let recent;
        if (await popular.getAttribute('aria-selected') !== 'true') {
          // The default tab lists the latest uploads: the channel's baseline for outlier scores.
          recent = (await page.evaluate(youtubeCreatorPageFromDom)).videos;
          const selector = 'yt-lockup-view-model a.ytLockupMetadataViewModelTitle, ytd-rich-grid-media a#video-title, ytd-rich-grid-media a#video-title-link, ytd-grid-video-renderer a#video-title';
          const before = await page.locator(selector).evaluateAll((links) => JSON.stringify(links.map((link) => link.href)));
          await popular.click();
          await page.waitForFunction(({ selector, before }) => {
            const links = [...document.querySelectorAll(selector)];
            return links.length > 0 && JSON.stringify(links.map((link) => link.href)) !== before;
          }, { selector, before }, { timeout: 15_000 });
        }
        return { ...await page.evaluate(youtubeCreatorPageFromDom), recent };
      });
      const raw = await load().catch(load);
      if (!creatorIdSchema.safeParse(raw.id).success || !raw.name || !raw.popular) {
        throw new Error('Public channel identity or the selected Popular tab could not be verified.');
      }
      if (url.includes('/channel/') && !url.endsWith(`/${raw.id}`)) throw new Error('Public channel identity did not match the requested channel.');
      if (seen.has(raw.id)) continue;
      seen.add(raw.id);
      const subscribersLowerBound = publicCountLowerBound(raw.subscriberLabel);
      if (subscribersLowerBound === null || subscribersLowerBound <= 1000) {
        skipped.push({ url, message: 'Public subscriber count does not establish more than 1,000 subscribers.' });
        continue;
      }
      const unique = new Map();
      for (const video of raw.videos) {
        if (!URL.canParse(video.url, 'https://www.youtube.com')) continue;
        const link = new URL(video.url, 'https://www.youtube.com');
        const id = link.searchParams.get('v');
        const viewsLowerBound = publicCountLowerBound(video.viewsLabel);
        if (link.origin !== 'https://www.youtube.com' || link.username || link.password || link.pathname !== '/watch' ||
            !/^[\w-]{11}$/.test(id || '') || !video.title || viewsLowerBound === null || viewsLowerBound <= 1000) continue;
        if (!unique.has(id)) unique.set(id, {
          id: `youtube:${id}`, title: video.title, url: `https://www.youtube.com/watch?v=${id}`,
          viewsLabel: video.viewsLabel, viewsLowerBound, publishedLabel: video.publishedLabel,
        });
      }
      if (!unique.size) {
        skipped.push({ url, message: 'The public Popular page exposed no videos with a verified lower bound above 1,000 views.' });
        continue;
      }
      const seeds = items.filter((item) => item.creatorId === raw.id);
      const avatar = avatarUrlSchema.safeParse(raw.avatarUrl);
      creators.push(creatorSchema.parse({
        id: raw.id, name: raw.name, url: `https://www.youtube.com/channel/${raw.id}`,
        avatarUrl: avatar.success ? avatar.data : undefined,
        subscriberLabel: raw.subscriberLabel, subscribersLowerBound,
        medianViews: medianRecentViews(raw.recent),
        topVideos: [...unique.values()].slice(0, 5),
        sourceVideoIds: seeds.map((item) => item.id),
        topics: [...new Set(seeds.flatMap((item) => item.topics || []))],
        collectedAt: now.toISOString(), method: 'chromium', basis: 'youtube-popular',
      }));
    } catch (error) {
      errors.push({ url, message: error instanceof Error && !/Timeout|page\.|locator\./.test(error.message)
        ? error.message.slice(0, 1000) : 'The public channel Popular page could not be verified within the browser timeout.' });
    }
  }
  const missingIds = !candidates.length && items.length > 0;
  return {
    creators,
    creatorCollection: {
      status: missingIds ? 'error' : errors.length ? creators.length ? 'partial' : 'error' : 'ok',
      checked, limit, errors, skipped,
      message: `${missingIds ? 'Collected videos exposed no usable channel IDs. ' : ''}Checked ${checked} of ${candidates.length} candidate channel URLs, retaining ${creators.length} channels. Top five qualifying videos from each public Popular tab, across its full history. Display counts may be rounded; conservative lower bounds qualify channels and videos, not exact counts or guaranteed virality.`,
    },
  };
}

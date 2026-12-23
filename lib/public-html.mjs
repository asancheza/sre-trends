const emptyMetrics = () => ({ views: null, likes: null, comments: null, shares: null, points: null });
const text = (value) => value?.simpleText || value?.runs?.map((run) => run.text || '').join('') || '';
const integer = (value, signed = false) => {
  if (typeof value !== 'string' || !(signed ? /^-?\d+$/ : /^\d+$/).test(value)) return null;
  const result = Number(value);
  return Number.isSafeInteger(result) ? result : null;
};
const timestamp = (value) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
};

export function assignedJson(html, marker) {
  const assignment = html.indexOf(marker);
  if (assignment < 0) throw new Error('Public HTML did not contain the expected embedded data.');
  const start = html.indexOf('{', assignment + marker.length);
  if (start < 0) throw new Error('Embedded data is missing its JSON object.');
  let depth = 0;
  let quoted = false;
  let escaped = false;
  for (let end = start; end < html.length; end += 1) {
    const char = html[end];
    if (quoted) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === '{') depth += 1;
    else if (char === '}' && --depth === 0) return JSON.parse(html.slice(start, end + 1));
  }
  throw new Error('Embedded JSON is incomplete.');
}

function visitObjects(root, callback) {
  const pending = [root];
  while (pending.length) {
    const value = pending.pop();
    if (!value || typeof value !== 'object') continue;
    callback(value);
    pending.push(...Object.values(value).filter((child) => child && typeof child === 'object'));
  }
}

export function parseYouTubeHtml(html) {
  const data = assignedJson(html, 'var ytInitialData =');
  const items = new Map();
  visitObjects(data, (value) => {
    const video = value.videoRenderer;
    if (!video || !/^[a-zA-Z0-9_-]{11}$/.test(video.videoId) || !text(video.title)) return;
    const views = text(video.viewCountText).match(/^([\d,]+) views?$/);
    const channelId = [...(video.ownerText?.runs || []), ...(video.longBylineText?.runs || [])]
      .map((run) => run.navigationEndpoint?.browseEndpoint?.browseId)
      .find((id) => /^UC[\w-]{22}$/.test(id || ''));
    const item = {
      id: `youtube:${video.videoId}`, source: 'youtube', title: text(video.title),
      author: text(video.ownerText) || text(video.longBylineText) || null,
      ...(channelId ? { creatorId: channelId } : {}),
      url: `https://www.youtube.com/watch?v=${video.videoId}`,
      publishedAt: null, publishedLabel: text(video.publishedTimeText) || null,
      metrics: { ...emptyMetrics(), views: views ? integer(views[1].replaceAll(',', '')) : null },
    };
    items.set(item.id, item);
  });
  if (!items.size) throw new Error('YouTube HTML exposed no video results. Consent, login, blocking or markup changes may prevent extraction.');
  return [...items.values()];
}

/** @param {Record<string, string | null>} attributes */
export function redditPostFromAttributes(attributes) {
  if (attributes['is-promoted'] !== null && attributes['is-promoted'] !== undefined &&
      attributes['is-promoted'] !== 'false') return null;
  const title = attributes['post-title']?.trim();
  let link;
  try { link = new URL(attributes.permalink || '', 'https://www.reddit.com'); } catch { return null; }
  const match = link.pathname.match(/^\/r\/([a-z0-9_]+)\/comments\/([a-z0-9]+)(?:\/|$)/i);
  if (!title || !match || link.protocol !== 'https:' || link.username || link.password ||
      link.port || !['reddit.com', 'www.reddit.com'].includes(link.hostname)) return null;
  return {
    id: `reddit:${match[2]}`, source: 'reddit', title,
    author: attributes.author || null,
    url: `https://www.reddit.com/r/${match[1]}/comments/${match[2]}/`,
    publishedAt: timestamp(attributes['created-timestamp']), publishedLabel: null,
    metrics: {
      ...emptyMetrics(), points: integer(attributes.score, true),
      comments: integer(attributes['comment-count']),
    },
  };
}

export function parseTikTokHtml(html) {
  const items = new Map();
  const scripts = html.matchAll(/<script\b[^>]*\bid=["'](?:__UNIVERSAL_DATA_FOR_REHYDRATION__|SIGI_STATE)["'][^>]*>([\s\S]*?)<\/script>/gi);
  for (const script of scripts) {
    const data = JSON.parse(script[1]);
    visitObjects(data, (value) => {
      if (!/^\d+$/.test(value.id) || typeof value.desc !== 'string' || !value.video || !value.stats) return;
      const author = typeof value.author === 'string' ? value.author : value.author?.uniqueId;
      if (!author || !/^[\w.]+$/.test(author)) return;
      items.set(value.id, {
        id: `tiktok:${value.id}`, source: 'tiktok', title: value.desc || 'Untitled TikTok video',
        author, url: `https://www.tiktok.com/@${author}/video/${value.id}`,
        publishedAt: Number.isFinite(Number(value.createTime)) && Number(value.createTime) > 0
          ? timestamp(Number(value.createTime) * 1000) : null,
        publishedLabel: null,
        metrics: {
          ...emptyMetrics(), views: integer(String(value.stats.playCount ?? '')),
          likes: integer(String(value.stats.diggCount ?? '')),
          comments: integer(String(value.stats.commentCount ?? '')),
          shares: integer(String(value.stats.shareCount ?? '')),
        },
      });
    });
  }
  if (!items.size) throw new Error('TikTok exposed no structured public video results. Login, blocking or markup changes may prevent extraction.');
  return [...items.values()];
}

export function rankManualItems(items, limit) {
  const unique = new Map();
  for (const item of items) {
    const previous = unique.get(item.id);
    unique.set(item.id, {
      ...item, topics: [...new Set([...(previous?.topics || []), ...(item.topics || [])])],
    });
  }
  return [...unique.values()]
    .sort((a, b) => {
      const metric = (item) => item.source === 'reddit' ? item.metrics.points : item.metrics.views;
      return (metric(b) ?? -Infinity) - (metric(a) ?? -Infinity);
    }).slice(0, limit);
}

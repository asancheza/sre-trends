import { createHash } from 'node:crypto';
import { XMLParser } from 'fast-xml-parser';
import { assignedJson } from './public-html.mjs';
import { allowedImageUrl } from './image-url.mjs';

export const SUBSTACK_FEEDS = [
  ['https://newsletter.pragmaticengineer.com/feed', 'software engineer career'],
  ['https://latent.space/feed', 'ai engineering'],
  ['https://blog.bytebytego.com/feed', 'system design interview'],
  ['https://www.devopsbulletin.com/feed', 'devops'],
  ['https://refactoring.fm/feed', 'software engineer career'],
  ['https://read.srepath.com/feed', 'site reliability engineering'],
];

export const TECHCRUNCH_FEEDS = [
  ['cloud-computing', 'cloud engineering'],
  ['infrastructure', 'cloud engineering'],
  ['aws', 'cloud engineering'],
  ['devops', 'devops'],
  ['kubernetes', 'kubernetes'],
  ['developers', 'software engineer career'],
  ['cybersecurity', 'cybersecurity'],
].map(([tag, topic]) => [`https://techcrunch.com/tag/${tag}/feed/`, topic]);

// Each entry is [tag, topic label]; topics missing here use a tag derived from their name.
const TAGS = {
  'site reliability engineering': { medium: ['sre', 'site-reliability-engineer'], tiktok: ['sre'] },
  'cloud engineering': { medium: ['cloud-computing'], tiktok: ['cloudcomputing'] },
  'llm engineering': { medium: ['llm'], tiktok: ['llmengineering'] },
  'cloud costs': { medium: ['finops'], tiktok: ['finops'] },
  'software engineer career': { medium: ['developer-careers'], tiktok: ['techcareers'] },
  'staff engineer career': { medium: ['staff-engineer'], tiktok: [] },
  'system design interview': { medium: ['system-design-interview'], tiktok: ['systemdesign'] },
  'sre tools': { medium: [], tiktok: [] },
  'devops tools': { medium: [['devops', 'devops']], tiktok: [['devops', 'devops']] },
  'kubernetes troubleshooting': { medium: [], tiktok: [] },
  'terraform tutorial': { medium: ['terraform'], tiktok: ['terraform'] },
  'opentelemetry tutorial': { medium: ['opentelemetry'], tiktok: ['opentelemetry'] },
};

export function topicTags(topics, platform) {
  const targets = new Map();
  for (const topic of topics) {
    const slug = topic.toLowerCase().replace(/[^a-z0-9]+/g, platform === 'medium' ? '-' : '').replace(/^-|-$/g, '');
    for (const entry of TAGS[topic]?.[platform] ?? [slug]) {
      const [tag, label] = Array.isArray(entry) ? entry : [entry, topic];
      if (tag) targets.set(tag, label);
    }
  }
  return [...targets];
}

const parser = new XMLParser({
  parseTagValue: false, htmlEntities: true, ignoreAttributes: false, isArray: (name) => name === 'item',
});
const emptyMetrics = () => ({ views: null, likes: null, comments: null, shares: null, points: null });
const imageFields = (value) => allowedImageUrl(value) ? { imageUrl: value } : {};

// Substack uses an image enclosure; Medium only embeds images in the article HTML.
function feedImage(entry) {
  const enclosure = entry.enclosure;
  if (enclosure?.['@_type']?.startsWith('image/')) {
    return String(enclosure['@_url']).replace(/\/image\/fetch\/(?!https?)[^/]+\//, '/image/fetch/w_320,c_limit,f_auto,q_auto:good/');
  }
  const html = String(entry['content:encoded'] || entry.description || '');
  return html.match(/<img[^>]+src="(https:\/\/(?:cdn-images-1|miro)\.medium\.com\/[^"]+)"/)?.[1]
    ?.replace(/\/max\/\d+\//, '/max/320/');
}

export function parseFeed(xml, source) {
  const entries = parser.parse(xml)?.rss?.channel;
  if (entries === undefined) throw new Error('The response was not an RSS feed.');
  return (entries.item || []).flatMap((entry) => {
    let url;
    try { url = new URL(String(entry.link)); } catch { return []; }
    const title = String(entry.title || '').trim();
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !title) return [];
    url.search = '';
    url.hash = '';
    const date = new Date(entry.pubDate || '');
    return [{
      id: `${source}:${url.hostname}${url.pathname}`.slice(0, 200), source, title: title.slice(0, 2000),
      author: String(entry['dc:creator'] || '').slice(0, 200) || null, url: url.href,
      publishedAt: Number.isFinite(date.getTime()) ? date.toISOString() : null,
      publishedLabel: null, metrics: emptyMetrics(), ...imageFields(feedImage(entry)),
    }];
  });
}

const COMMUNITY_TOPICS = { sre: 'site reliability engineering', devops: 'devops', kubernetes: 'kubernetes' };

export const DEVTO_TAGS = [
  ['devops', 'devops'], ['kubernetes', 'kubernetes'], ['sre', 'site reliability engineering'],
  ['cloud', 'cloud engineering'], ['aws', 'cloud engineering'], ['terraform', 'terraform tutorial'],
  ['observability', 'observability'], ['platformengineering', 'platform engineering'],
];

// `top` is the window in days; dev.to orders these by reactions, so this is a popularity list.
export const devtoUrl = (tag, days, perPage) =>
  `https://dev.to/api/articles?${new URLSearchParams({ tag, top: String(days), per_page: String(perPage) })}`;

export function parseDevto(json) {
  const entries = JSON.parse(json);
  if (!Array.isArray(entries)) throw new Error('The response was not a dev.to article list.');
  return entries.flatMap((entry) => {
    const url = URL.canParse(entry?.url) ? new URL(entry.url) : null;
    const title = String(entry?.title || '').trim();
    if (url?.protocol !== 'https:' || url.hostname !== 'dev.to' || !title) return [];
    const date = new Date(entry.published_at || '');
    return [{
      id: `devto:${entry.id}`, source: 'devto', title: title.slice(0, 2000),
      author: String(entry.user?.name || '').slice(0, 200) || null, url: url.href,
      publishedAt: Number.isFinite(date.getTime()) ? date.toISOString() : null, publishedLabel: null,
      metrics: { ...emptyMetrics(), likes: entry.public_reactions_count ?? null, comments: entry.comments_count ?? null },
      ...imageFields(entry.cover_image),
    }];
  });
}

// Trending is mostly unrelated software; the language pages surface more infrastructure repositories.
export const GITHUB_TRENDING_URLS = ['', '/go', '/hcl', '/shell', '/python', '/rust', '/c%2B%2B', '/dockerfile']
  .map((language) => `https://github.com/trending${language}?since=weekly`);
const MIN_WEEKLY_STARS = 10;

// First match wins and a repository matching none is left out.
const GITHUB_TOPICS = [
  ['kubernetes', /kubernetes|k8s|\bhelm\b|gitops/i],
  ['observability', /observab|prometheus|grafana|opentelemetry|monitoring|\btracing\b/i],
  ['cybersecurity', /devsecops|vulnerabilit|\bsecrets?\b|cyber.?sec/i],
  ['site reliability engineering', /\bsre\b|site.?reliab|reliability|incident|on-?call|chaos engineering/i],
  ['devops tools', /devops|terraform|docker|container|ci\/cd|infrastructure|proxmox|orchestrat|(reverse|application) proxy|load.?balanc|platform engineering/i],
  ['cloud engineering', /cloud.?(native|platform|infra|comput)|\baws\b|azure|\bgcp\b|distributed|database/i],
  ['llm engineering', /\bllms?\b|inference/i],
];

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" };
const decode = (html) => html.replace(/<[^>]+>/g, '')
  .replace(/&(amp|lt|gt|quot|#39);/g, (_, name) => ENTITIES[name]).replace(/\s+/g, ' ').trim();

export function parseGithubTrending(html) {
  const rows = html.split('<article class="Box-row">').slice(1);
  if (!rows.length) throw new Error('GitHub Trending exposed no repository list; its markup may have changed.');
  return rows.flatMap((row) => {
    const repo = row.match(/<h2[\s\S]*?href="\/([\w.-]+\/[\w.-]+)"/)?.[1];
    const stars = Number(row.match(/([\d,]+) stars this week/)?.[1].replaceAll(',', ''));
    if (!repo || !(stars >= MIN_WEEKLY_STARS)) return [];
    const description = decode(row.match(/<p class="col-9[^"]*">([\s\S]*?)<\/p>/)?.[1] || '');
    const topic = GITHUB_TOPICS.find(([, expression]) => /** @type {RegExp} */ (expression).test(`${repo} ${description}`))?.[0];
    if (!topic) return [];
    return [{
      id: `github:${repo.toLowerCase()}`, source: 'github', title: (description ? `${repo}: ${description}` : repo).slice(0, 300),
      author: repo.split('/')[0], url: `https://github.com/${repo}`,
      publishedAt: null, publishedLabel: 'Trending this week', topics: [String(topic)],
      metrics: { ...emptyMetrics(), points: stars },
      ...imageFields(`https://opengraph.githubassets.com/1/${repo}`),
    }];
  });
}

// X search needs a login; the public profile widget returns a popular selection of one account's posts.
export const X_PROFILES = [
  ['kubernetesio', 'kubernetes'],
  ['CloudNativeFdn', 'cncf'],
  ['GergelyOrosz', 'software engineer career'],
  ['b0rk', 'devops tools'],
  ['mipsytipsy', 'observability'],
  ['QuinnyPig', 'cloud costs'],
  ['alexxubyte', 'system design interview'],
  ['iximiuz', 'devops'],
];

export const xProfileUrl = (name) => `https://syndication.twitter.com/srv/timeline-profile/screen-name/${name}`;

export function parseXTimeline(html) {
  const data = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/)?.[1];
  let entries;
  try { entries = JSON.parse(data || '').props.pageProps.timeline.entries; } catch { /* Reported below. */ }
  if (!Array.isArray(entries)) throw new Error('X profile widget exposed no timeline.');
  const count = (value) => Number.isSafeInteger(value) && value >= 0 ? value : null;
  return entries.flatMap((entry) => {
    const post = entry.content?.tweet;
    const author = post?.user?.screen_name;
    if (!post || !/^\d+$/.test(post.id_str) || !/^\w{1,20}$/.test(author || '')) return [];
    const text = String(post.full_text || '');
    if (post.in_reply_to_screen_name || text.startsWith('RT @')) return [];
    const title = decode(text.replace(/https:\/\/t\.co\/\w+/g, ''));
    const date = new Date(post.created_at);
    if (title.length < 20 || Number.isNaN(date.getTime())) return [];
    return [{
      id: `x:${post.id_str}`, source: 'x', title: title.slice(0, 2000), author: `@${author}`,
      url: `https://x.com/${author}/status/${post.id_str}`,
      publishedAt: date.toISOString(), publishedLabel: null,
      metrics: {
        ...emptyMetrics(), likes: count(post.favorite_count), comments: count(post.reply_count),
        shares: count(post.retweet_count),
      },
      ...imageFields(post.entities?.media?.[0]?.media_url_https),
    }];
  });
}

export const redditIndexUrl = (community, days) => `https://news.google.com/rss/search?${new URLSearchParams({
  q: `site:reddit.com/r/${community} when:${days}d`, hl: 'en-US', gl: 'US', ceid: 'US:en',
})}`;

// Fallback when Reddit blocks the page: Google's index gives title, date and a redirect link, never votes.
export function parseRedditIndex(xml, community) {
  return parseFeed(xml, 'reddit').flatMap((item) => {
    const title = item.title.replace(/\s+-\s+Reddit$/i, '').trim();
    if (!item.publishedAt || title.split(/\s+/).length < 3) return [];
    const { imageUrl: _, ...rest } = item;
    return [{
      ...rest, title, author: `r/${community}`, topics: [COMMUNITY_TOPICS[community.toLowerCase()] || community.toLowerCase()],
      id: `reddit:index:${createHash('sha256').update(item.url).digest('hex').slice(0, 16)}`,
    }];
  });
}

// The "sre" hashtag is mostly unrelated content, so it needs a second technical signal.
export const TECHNICAL = /devops|site\s?reliab|kubernetes|k8s|cloud|incident|on-?call|observab|linux|server|engineer|program|developer|\baws\b/i;

// The upper 32 bits of a TikTok video ID are its creation time in seconds. Undocumented, so implausible values are dropped.
function tiktokDate(id) {
  const time = Number(BigInt(id) >> 32n) * 1000;
  return time >= Date.UTC(2016, 0) && time <= Date.now() + 86_400_000 ? new Date(time).toISOString() : null;
}

export function parseTikTokEmbed(html, tag) {
  const marker = 'id="__FRONTITY_CONNECT_STATE__"';
  const data = assignedJson(html, marker)?.source?.data?.[`/embed/tag/${tag}`];
  if (!Array.isArray(data?.videoList)) throw new Error('TikTok embed exposed no video list.');
  return data.videoList.flatMap((video) => {
    const author = video.authorUniqueId;
    const title = String(video.desc || '');
    if (!/^\d+$/.test(video.id) || !/^[\w.]+$/.test(author || '') || video.privateItem) return [];
    if (tag === 'sre' && !TECHNICAL.test(title)) return [];
    return [{
      id: `tiktok:${video.id}`, source: 'tiktok', title: title.slice(0, 2000) || 'Untitled TikTok video',
      author, url: `https://www.tiktok.com/@${author}/video/${video.id}`,
      publishedAt: tiktokDate(video.id), publishedLabel: null,
      metrics: { ...emptyMetrics(), views: Number.isSafeInteger(video.playCount) ? video.playCount : null },
      ...imageFields(video.coverUrl),
    }];
  });
}

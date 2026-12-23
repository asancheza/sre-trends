import { adSchema, adUrl } from './ad-schema.mjs';
import { allowedImageUrl } from './image-url.mjs';

export function metaAdsFromDom() {
  const ids = [...document.querySelectorAll('span')].filter((span) => /^Library ID: \d+$/.test(span.textContent.trim()));
  return ids.slice(0, 60).map((span) => {
    let card = span;
    while (card.parentElement && (card.parentElement.innerText.match(/Library ID:/g) || []).length === 1) card = card.parentElement;
    const lines = card.innerText.split('\n').map((line) => line.replace(/\u200b/g, '').trim()).filter(Boolean);
    const sponsored = lines.indexOf('Sponsored');
    const media = [...card.querySelectorAll('video[poster], img')]
      .find((element) => element.tagName === 'VIDEO' || element.naturalWidth > 100);
    return {
      id: span.textContent.match(/\d+/)[0],
      advertiser: sponsored > 0 ? lines[sponsored - 1] : '',
      text: sponsored > 0 ? lines[sponsored + 1] || '' : '',
      startedLabel: lines.find((line) => line.startsWith('Started running on'))?.replace('Started running on ', '') || null,
      imageUrl: media?.poster || media?.src || null,
    };
  });
}

export function linkedInAdsFromDom() {
  return [...document.querySelectorAll('.base-ad-preview-card')].slice(0, 60).map((card) => {
    // Cards below the fold keep the creative in data-delayed-url until scrolled into view.
    const image = card.querySelector('img.ad-preview__dynamic-dimensions-image');
    return {
      id: card.querySelector('a[href*="/ad-library/detail/"]')?.href.match(/\/detail\/(\d+)/)?.[1] || '',
      advertiser: card.getAttribute('aria-label')?.match(/^(.*), [^,]+, View details$/)?.[1] || '',
      text: card.querySelector('.commentary__content')?.innerText.trim() || '',
      startedLabel: null,
      imageUrl: image?.getAttribute('data-delayed-url') || image?.src || card.querySelector('video[poster]')?.poster || null,
    };
  });
}

// Meta publishes estimated EU reach and LinkedIn an impression range, both only for ads shown in the EU.
export function parseReach(library, text) {
  const value = String(text || '').replace(/\u200b/g, '');
  if (library === 'meta') {
    const label = value.match(/EU ad delivery\s+Reach\s+([\d,]+)/)?.[1];
    return label ? { metric: 'reach', label, min: Number(label.replaceAll(',', '')) } : undefined;
  }
  const label = value.match(/Total Impressions\s+((?:[<>]\s*)?[\d.]+[kM]?(?:\s*-\s*[\d.]+[kM]?|\+)?)/)?.[1];
  if (!label) return undefined;
  const [, number, unit] = label.match(/([\d.]+)([kM]?)/);
  const min = label.startsWith('<') ? 0 : Math.round(Number(number) * ({ k: 1e3, M: 1e6 }[unit] || 1));
  return { metric: 'impressions', label, min };
}

export function adLinksFromDom(root) {
  const selector = 'a[href^="https://l.facebook.com/l.php"], a[data-tracking-control-name="ad_library_ad_preview_headline_content"], ' +
    'a[data-tracking-control-name="ad_library_ad_preview_article_content"], a[data-tracking-control-name="ad_library_ad_preview_content_image"]';
  return [...(root || document).querySelectorAll(selector)].map((anchor) => ({
    href: anchor.href,
    control: anchor.getAttribute('data-tracking-control-name') || '',
    lines: anchor.innerText.split('\n').map((line) => line.replace(/\u200b/g, '').trim()).filter(Boolean),
  }));
}

function destinationUrl(href) {
  try {
    let url = new URL(href);
    if (url.hostname === 'l.facebook.com') url = new URL(url.searchParams.get('u'));
    else if (/^https?:\/\//.test(url.searchParams.get('redirect') || '')) url = new URL(url.searchParams.get('redirect'));
    if (!/^https?:$/.test(url.protocol) || url.username) return null;
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_|hsa_)|^(trk|fbclid)$/i.test(key)) url.searchParams.delete(key);
    }
    return url.href.length <= 1000 ? url.href : null;
  } catch { return null; }
}

function parseLink(library, links = []) {
  const best = links.filter((link) => destinationUrl(link.href))
    .sort((a, b) => b.lines.length - a.lines.length)[0];
  if (!best) return {};
  const { lines } = best;
  let title;
  let description;
  let cta;
  if (library === 'meta') {
    // Domain, headline, optional description and button label.
    if (lines.length === 1) cta = lines[0];
    else [, title] = lines;
    if (lines.length > 2) cta = lines.at(-1);
    if (lines.length > 3) description = lines[2];
  } else if (best.control.endsWith('article_content')) {
    [, title, description] = lines;
  } else {
    title = lines[0];
    if (lines.length > 1) cta = lines.at(-1);
  }
  const url = destinationUrl(best.href);
  return {
    link: {
      url, title: (title || new URL(url).hostname).slice(0, 200),
      ...(description ? { description: description.slice(0, 300) } : {}),
    },
    ...(cta ? { cta: cta.slice(0, 30) } : {}),
  };
}

const share = (rows, key) => {
  const totals = new Map();
  let sum = 0;
  for (const row of rows) {
    totals.set(row[key], (totals.get(row[key]) || 0) + row.reach);
    sum += row.reach;
  }
  return [...totals].filter(([name]) => name !== 'Unknown').sort((a, b) => b[1] - a[1])
    .slice(0, 3).map(([name, reach]) => `${name} ${Math.round((reach / sum) * 100)}%`).join(', ');
};

function metaAudience(text) {
  const age = text.match(/^Age\s*\n\s*([^\n]*years old)/m)?.[1];
  const gender = text.match(/^Gender\s*\n\s*(All|Men|Women|Male|Female)\s*$/m)?.[1];
  const countries = [...text.matchAll(/^([^\n\t]+)[\n\t]+Country[\n\t]+Included/gm)].map((match) => match[1].trim());
  const rows = [...text.matchAll(/^([^\n\t]+)[\n\t]+(Unknown|65\+|\d\d-\d\d)[\n\t]+(Unknown|Male|Female)[\n\t]+([\d,]+)/gm)]
    .map(([, country, ages, sex, reach]) => ({ country, ages, sex, reach: Number(reach.replaceAll(',', '')) }));
  const targeting = [
    age && `age ${age.replace(' years old', '')}`,
    gender && (gender === 'All' ? 'all genders' : gender),
    countries.length && `${countries.slice(0, 5).join(', ')}${countries.length > 5 ? ` +${countries.length - 5}` : ''}`,
  ].filter(Boolean).join(' · ');
  return [
    targeting && `Targeted: ${targeting}`,
    rows.length && `Top countries: ${share(rows, 'country')}`,
    rows.length && `Top ages: ${share(rows, 'ages')}`,
    rows.length && `Gender: ${share(rows, 'sex')}`,
  ].filter(Boolean);
}

export function parseDetail(library, { text, links } = {}) {
  const value = String(text || '').replace(/\u200b/g, '');
  const reach = parseReach(library, value);
  const detail = { ...(reach ? { reach } : {}), ...parseLink(library, links) };
  let audience;
  if (library === 'meta') {
    audience = metaAudience(value);
  } else {
    const format = value.match(/About the ad\s+([^\n]+ Ad)\s*\n/)?.[1];
    const paidBy = value.match(/^Paid for by ([^\n]+)/m)?.[1];
    const started = value.match(/^Ran from (.+?) to /m)?.[1];
    if (format) detail.format = format.slice(0, 40);
    if (paidBy) detail.paidBy = paidBy.trim().slice(0, 200);
    if (started) detail.startedLabel = started.slice(0, 60);
    audience = [...value.matchAll(/^(Language|Location)\s+((?:Targeting (?:in|ex)cludes [^\n]+\s*)+)/gm)]
      .map(([, name, lines]) => `${name}: ${lines.trim().split(/\s*\n\s*/)
        .map((line) => line.replace('Targeting includes ', '').replace('Targeting excludes ', 'excludes ')).join('; ')}`);
  }
  if (audience.length) detail.audience = audience.slice(0, 6).map((line) => line.slice(0, 200));
  return detail;
}

async function metaDetailFromPage(page) {
  const links = await page.getByRole('dialog').first().evaluate(adLinksFromDom);
  try {
    await page.getByRole('dialog').first().getByText(/^See (ad|summary) details$/).first().click({ timeout: 15_000 });
    const details = page.getByRole('dialog').last();
    await details.getByText('Transparency by location', { exact: true }).click({ timeout: 15_000 });
    await page.waitForTimeout(1500);
    return { links, text: await details.innerText() };
  } catch { return { links, text: '' }; }
}

const LIBRARIES = {
  meta: {
    label: 'Meta Ad Library', extract: metaAdsFromDom, ready: (page) => page.getByText(/^Library ID: \d+$/).first(),
    url: (query) => `https://www.facebook.com/ads/library/?${new URLSearchParams({
      active_status: 'active', ad_type: 'all', country: 'DE', q: query, search_type: 'keyword_unordered',
    })}`,
    detail: { ready: (page) => page.getByRole('dialog').first(), extract: metaDetailFromPage },
  },
  linkedin: {
    label: 'LinkedIn Ad Library', extract: linkedInAdsFromDom, ready: (page) => page.locator('.base-ad-preview-card').first(),
    url: (query) => `https://www.linkedin.com/ad-library/search?${new URLSearchParams({ keyword: query, countries: 'DE,FR,ES,NL,IE' })}`,
    detail: {
      ready: (page) => page.getByText('Total Impressions').first(),
      extract: async (page) => ({
        text: await page.evaluate(() => document.body.innerText),
        links: await page.evaluate(adLinksFromDom),
      }),
    },
  },
};

const DETAIL_CONCURRENCY = 4;

async function addDetails(ads, library, detail, render) {
  const results = [];
  for (let start = 0; start < ads.length; start += DETAIL_CONCURRENCY) {
    results.push(...await Promise.all(ads.slice(start, start + DETAIL_CONCURRENCY).map(async (ad) => {
      try {
        const enriched = adSchema.safeParse({ ...ad, ...parseDetail(library, await render(ad.url, detail.ready, detail.extract)) });
        return enriched.success ? enriched.data : ad;
      } catch { return ad; }
    })));
  }
  return results;
}

const excerpt = (text) => text.length > 2000 ? `${text.slice(0, 1999).trimEnd()}…` : text;

export function normalizeAds(records, library, query, collectedAt) {
  return records.flatMap((record) => {
    const parsed = adSchema.safeParse({
      id: `${library}:${record.id}`, library,
      advertiser: String(record.advertiser || '').slice(0, 200),
      text: excerpt(String(record.text || '').replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim()),
      startedLabel: record.startedLabel?.slice(0, 60) || null,
      url: /^\d+$/.test(record.id) ? adUrl(library, record.id) : '',
      imageUrl: allowedImageUrl(record.imageUrl) ? record.imageUrl : undefined,
      topics: [query], collectedAt,
    });
    return parsed.success ? [parsed.data] : [];
  });
}

export async function collectAds(queries, { render, perQuery = 8, now = new Date() }) {
  const ads = [];
  const summaries = [];
  let failures = 0;
  let attempts = 0;
  for (const [library, { label, url, ready, extract, detail }] of Object.entries(LIBRARIES)) {
    const seen = new Set();
    const failed = [];
    for (const query of queries) {
      attempts += 1;
      try {
        const records = await render(url(query), ready, (page) => page.evaluate(extract));
        const fresh = normalizeAds(records, library, query, now.toISOString()).filter((ad) => {
          // Advertisers run many variants of one creative.
          const key = `${ad.advertiser}|${ad.text}`.toLowerCase();
          if (seen.has(ad.id) || seen.has(key)) return false;
          seen.add(ad.id).add(key);
          return true;
        }).slice(0, perQuery * 2);
        // Keep the widest reaching half of the candidates.
        const ranked = (await addDetails(fresh, library, detail, render))
          .sort((a, b) => (b.reach?.min ?? -1) - (a.reach?.min ?? -1));
        ads.push(...ranked.slice(0, perQuery));
        if (!records.length) throw new Error('No ads exposed.');
      } catch {
        failures += 1;
        failed.push(query);
      }
    }
    summaries.push(`${label}: ${ads.filter((ad) => ad.library === library).length} ads${failed.length ? ` (no accessible results for ${failed.join(', ')})` : ''}.`);
  }
  return {
    ads: ads.slice(0, 200),
    adCollection: {
      status: !failures ? 'ok' : failures < attempts ? 'partial' : 'error',
      message: `${summaries.join(' ')} Keyword sample of ads shown in the EU, from anonymous public pages. Meta shows estimated EU reach (people), LinkedIn an impression range; no library publishes clicks or conversions.`.slice(0, 2000),
    },
  };
}

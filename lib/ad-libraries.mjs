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

async function metaReachFromPage(page) {
  await page.getByRole('dialog').first().getByText(/^See (ad|summary) details$/).first().click({ timeout: 15_000 });
  const details = page.getByRole('dialog').last();
  await details.getByText('Transparency by location', { exact: true }).click({ timeout: 15_000 });
  await page.waitForTimeout(1500);
  return details.innerText();
}

const LIBRARIES = {
  meta: {
    label: 'Meta Ad Library', extract: metaAdsFromDom, ready: (page) => page.getByText(/^Library ID: \d+$/).first(),
    url: (query) => `https://www.facebook.com/ads/library/?${new URLSearchParams({
      active_status: 'active', ad_type: 'all', country: 'DE', q: query, search_type: 'keyword_unordered',
    })}`,
    detail: { ready: (page) => page.getByRole('dialog').first(), extract: metaReachFromPage },
  },
  linkedin: {
    label: 'LinkedIn Ad Library', extract: linkedInAdsFromDom, ready: (page) => page.locator('.base-ad-preview-card').first(),
    url: (query) => `https://www.linkedin.com/ad-library/search?${new URLSearchParams({ keyword: query, countries: 'DE,FR,ES,NL,IE' })}`,
    detail: {
      ready: (page) => page.getByText('Total Impressions').first(),
      extract: (page) => page.evaluate(() => document.body.innerText),
    },
  },
};

const DETAIL_CONCURRENCY = 4;

async function addReach(ads, library, detail, render) {
  const results = [];
  for (let start = 0; start < ads.length; start += DETAIL_CONCURRENCY) {
    results.push(...await Promise.all(ads.slice(start, start + DETAIL_CONCURRENCY).map(async (ad) => {
      try {
        const reach = parseReach(library, await render(ad.url, detail.ready, detail.extract));
        return reach ? { ...ad, reach } : ad;
      } catch { return ad; }
    })));
  }
  return results;
}

const excerpt = (text) => text.length > 280 ? `${text.slice(0, 279).trimEnd()}…` : text;

export function normalizeAds(records, library, query, collectedAt) {
  return records.flatMap((record) => {
    const parsed = adSchema.safeParse({
      id: `${library}:${record.id}`, library,
      advertiser: String(record.advertiser || '').slice(0, 200),
      text: excerpt(String(record.text || '').replace(/\s+/g, ' ').trim()),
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
        const ranked = (await addReach(fresh, library, detail, render))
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

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { redditAttributesFromPage } from '../../lib/browser-discovery.mjs';
import { redditPostFromAttributes } from '../../lib/public-html.mjs';
import { youtubeCreatorPageFromDom } from '../../lib/youtube-creators.mjs';
import { linkedInAdsFromDom } from '../../lib/ad-libraries.mjs';

const creatorId = `UC${'f'.repeat(22)}`;

test('creator DOM extraction preserves public labels, channel identity and the selected Popular tab', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(`<ytd-browse><yt-page-header-renderer><span aria-label="2.67 thousand subscribers, 21 videos">2.67K</span><p>Channel biography is not collected.</p></yt-page-header-renderer><button role="tab" aria-label="Popular" aria-selected="true">Popular</button><yt-lockup-view-model><a class="ytLockupMetadataViewModelTitle" href="https://www.youtube.com/watch?v=abcdefghijk">Fixture creator video</a><span aria-label="362 thousand views">362K</span><span aria-label="3 weeks ago">3w ago</span></yt-lockup-view-model></ytd-browse>`);
    await page.evaluate((id) => {
      document.querySelector('ytd-browse').data = { metadata: { channelMetadataRenderer: { externalId: id, title: 'Fixture creator' } } };
    }, creatorId);
    const result = await page.evaluate(youtubeCreatorPageFromDom);
    assert.equal(result.id, creatorId);
    assert.equal(result.popular, true);
    assert.equal(result.subscriberLabel, '2.67 thousand subscribers, 21 videos');
    assert.equal(result.videos[0].viewsLabel, '362 thousand views');
    assert.equal(JSON.stringify(result).includes('biography'), false);
  } finally { await browser.close(); }
});

test('Chromium extracts Reddit post metadata from rendered DOM without collecting body text or ads', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(`<shreddit-post post-title="Fixture title &amp; example" permalink="/r/sre/comments/abc123/example/" author="fixture" score="12" comment-count="3" created-timestamp="2026-12-20T12:00:00Z"><p>Body must not be collected.</p></shreddit-post><shreddit-post is-promoted post-title="Ad" permalink="/r/sre/comments/def456/ad/"></shreddit-post>`);
    const attributes = await page.evaluate(redditAttributesFromPage);
    const items = attributes.map(redditPostFromAttributes).filter(Boolean);
    assert.equal(items.length, 1);
    assert.equal(items[0].title, 'Fixture title & example');
    assert.equal(items[0].metrics.points, 12);
    assert.equal(JSON.stringify(items).includes('Body must not'), false);
  } finally { await browser.close(); }
});

test('LinkedIn ad extraction reads lazy-loaded creatives below the fold', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(`<div class="base-ad-preview-card" aria-label="Fixture, Single Image Ad, View details">
      <img class="ad-preview__dynamic-dimensions-image" data-delayed-url="https://media.licdn.com/lazy.jpg"></div>`);
    const [ad] = await page.evaluate(linkedInAdsFromDom);
    assert.equal(ad.imageUrl, 'https://media.licdn.com/lazy.jpg');
  } finally { await browser.close(); }
});

test('transcript starts the private workflow and shows the saved text', {
  skip: !process.env.UI_BASE_URL,
}, async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const calls = [];
    let started = false;
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    await page.route('**/data/manual-latest.json', (route) => route.fulfill({ json: {
      version: 1, mode: 'manual-discovery', generatedAt: new Date().toISOString(), query: 'Fixture query', windowDays: 7,
      sources: [{ id: 'youtube', method: 'html', status: 'ok', message: 'Fixture data.', count: 1 }],
      items: [{
        id: 'youtube:abcdefghijk', source: 'youtube', title: 'Fixture transcript video', author: 'Fixture channel',
        url: 'https://www.youtube.com/watch?v=abcdefghijk', publishedAt: null, publishedLabel: '2 days ago', topics: ['sre tools'],
        metrics: { views: 12345, likes: null, comments: null, shares: null, points: null },
      }],
    } }));
    await page.route('https://api.github.com/**', async (route) => {
      const request = route.request();
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      calls.push({ method: request.method(), auth: request.headers().authorization, body: request.postData() });
      if (request.method() === 'POST') { started = true; return route.fulfill({ status: 204, headers }); }
      return started
        ? route.fulfill({ headers, json: { fetchedAt: '2026-01-01T00:00:00Z', segments: [{ time: '0:01', text: 'Fixture line <img src=x>' }] } })
        : route.fulfill({ status: 404, headers });
    });
    await page.goto(`${process.env.UI_BASE_URL}/#/app`);
    await page.locator('.feed-tabs button').filter({ hasText: 'YouTube' }).click();
    await page.getByRole('button', { name: /Fixture transcript video/ }).first().click();
    await page.getByLabel('GitHub token').fill('fixture-token');
    await page.getByRole('button', { name: 'View transcript' }).click();
    await page.getByText('Fixture line <img src=x>').waitFor({ timeout: 30_000 });
    const sent = calls.find((call) => call.method === 'POST');
    assert.equal(sent.auth, 'Bearer fixture-token');
    assert.match(sent.body, /"video_id":"[\w-]{11}"/);
    assert.equal(await page.locator('.transcript-output img').count(), 0);
  } finally { await browser.close(); }
});

test('script writer sends the key only to the chosen provider and shows the reply as text', {
  skip: !process.env.UI_BASE_URL,
}, async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const calls = [];
    await page.route('**/data/manual-latest.json', (route) => route.fulfill({ status: 404 }));
    await page.route('https://api.anthropic.com/**', async (route) => {
      const request = route.request();
      calls.push({ url: request.url(), key: request.headers()['x-api-key'], body: request.postData() });
      await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: request.url().endsWith('/models')
        ? { data: [{ id: 'fixture-model' }] }
        : { content: [{ type: 'text', text: 'Fixture script <img src=x>' }] } });
    });
    await page.goto(`${process.env.UI_BASE_URL}/#/app`);
    await page.locator('.signal-title').first().click();
    await page.getByLabel('API key').fill('fixture-key');
    await page.getByRole('button', { name: 'Connect', exact: true }).click();
    await page.getByRole('button', { name: 'Write script' }).click();
    await page.getByText('Fixture script <img src=x>').waitFor();
    const players = await page.locator('.detail-player').count();
    await page.getByRole('button', { name: 'Copy AI prompt' }).click();
    await page.locator('.detail-disclaimer').waitFor();
    assert.equal(await page.locator('.detail-player').count(), players, 'redrawing the panel must not duplicate the player');
    const sent = calls.filter((call) => call.body);
    assert.equal(sent[0].key, 'fixture-key');
    assert.match(sent[0].body, /fixture-model[\s\S]*Reference title/);
    assert.equal(await page.evaluate(() => JSON.stringify(localStorage).includes('fixture-key')), false);
    assert.equal(await page.locator('.script-output img').count(), 0);
  } finally { await browser.close(); }
});

test('compact Discover, Overview and Weekly preserve shared results and safe imports', {
  skip: !process.env.UI_BASE_URL,
}, async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.route('**/data/latest.json', async (route) => {
      const response = await route.fetch();
      const report = await response.json();
      await route.fulfill({ json: { ...report, topics: [...report.topics, 'Empty fixture topic'] } });
    });
    await page.route('**/data/manual-latest.json', async (route) => route.fulfill({ json: {
      version: 1, mode: 'manual-discovery', generatedAt: new Date().toISOString(),
      query: 'Fixture query', windowDays: 7,
      sources: [{ id: 'youtube', method: 'html', status: 'ok', message: 'Fixture data.', count: 1 }],
      items: [{
        id: 'youtube:abcdefghijk', source: 'youtube', title: 'Fixture published video',
        author: 'Fixture channel', url: 'https://www.youtube.com/watch?v=abcdefghijk',
        creatorId,
        publishedAt: null, publishedLabel: '2 days ago',
        topics: ['site reliability engineering', 'devops tools', 'cncf', 'kubecon', 'devsecops'],
        metrics: { views: 12345, likes: null, comments: null, shares: null, points: null },
      }],
      creators: [{
        id: creatorId, name: 'Fixture creator', url: `https://www.youtube.com/channel/${creatorId}`,
        subscriberLabel: '2.67K subscribers', subscribersLowerBound: 2665,
        sourceVideoIds: ['youtube:abcdefghijk'], topics: ['site reliability engineering'],
        collectedAt: new Date().toISOString(), method: 'chromium', basis: 'youtube-popular',
        topVideos: Array.from({ length: 5 }, (_, index) => {
          const id = index === 0 ? 'abcdefghijk' : String(index).padStart(11, '0');
          return {
            id: `youtube:${id}`, title: `Creator popular video ${index}`,
            url: `https://www.youtube.com/watch?v=${id}`,
            viewsLabel: '2.5K views', viewsLowerBound: 2450, publishedLabel: '2 years ago',
          };
        }),
      }],
      creatorCollection: { status: 'ok', checked: 1, limit: 10, errors: [], skipped: [], message: 'Fixture public Popular collection.' },
    } }));
    let importedImageRequests = 0;
    await page.route('**/should-not-load-imported-image', async (route) => {
      importedImageRequests += 1;
      await route.abort();
    });
    await page.goto(`${process.env.UI_BASE_URL}/#/app`);
    await page.getByText('Fixture published video', { exact: true }).waitFor();
    assert.equal(await page.locator('.topbar, .breadcrumbs, .page-heading, .overview, .insights-column, .manual-discovery').count(), 0);
    assert.ok((await page.getByRole('group', { name: 'Filter by platform' }).boundingBox()).y < 80);
    assert.equal(await page.getByRole('button', { name: 'Reload collected report' }).isVisible(), true);
    assert.equal(await page.getByRole('button', { name: 'Export report', exact: true }).isVisible(), true);
    const exportReady = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export report', exact: true }).click();
    const exported = JSON.parse(await readFile(await (await exportReady).path(), 'utf8'));
    assert.equal(exported.browserCollection.creators[0].id, creatorId);
    assert.equal(await page.getByRole('button', { name: 'Empty fixture topic', exact: true }).count(), 0);
    await page.locator('.feed-tabs button').filter({ hasText: 'YouTube' }).click();
    assert.equal(await page.locator('.topic-filters button').count(), 6);
    await page.getByRole('button', { name: 'Site Reliability Engineering', exact: true }).click();
    assert.equal(await page.locator('.signal-row').count(), 1);
    assert.equal(await page.getByRole('button', { name: 'DevOps tools', exact: true }).count(), 1);
    await page.getByRole('button', { name: 'CNCF', exact: true }).click();
    assert.equal(await page.locator('.signal-row').count(), 1);
    assert.equal(await page.getByRole('button', { name: 'KubeCon', exact: true }).count(), 1);
    assert.equal(await page.getByRole('button', { name: 'DevSecOps', exact: true }).count(), 1);
    await page.locator('.feed-tabs button').filter({ hasText: 'Hacker News' }).click();
    assert.equal(await page.locator('.topic-filters .selected').innerText(), 'All topics');
    assert.equal(await page.getByRole('button', { name: 'CNCF', exact: true }).count(), 0);
    assert.ok(await page.locator('.signal-row').count() > 0);
    await page.getByRole('button', { name: /^Creators \d/ }).click();
    assert.equal(await page.locator('.creator-card').count(), 1);
    assert.equal(await page.locator('.creator-card .creator-videos>a').count(), 3);
    await page.getByRole('button', { name: 'Show 2 more' }).click();
    assert.equal(await page.locator('.creator-card .creator-videos>a').count(), 5);
    await page.getByLabel('Search creators').fill('Missing creator');
    assert.equal(await page.locator('.creator-card').count(), 0);
    await page.getByRole('button', { name: /^Discover \d/ }).click();
    await page.locator('.signal-title').filter({ hasText: 'Fixture published video' }).click();
    assert.equal(await page.getByRole('region', { name: 'More from this creator' }).isVisible(), true);
    assert.equal(await page.locator('.related-creator .creator-videos>a').count(), 4);
    await page.getByRole('button', { name: 'Explore Creators', exact: true }).click();
    assert.equal(await page.getByRole('dialog').count(), 0);
    assert.equal(await page.locator('.creator-card').count(), 1);
    await page.getByRole('button', { name: 'Overview', exact: true }).click();
    assert.equal(await page.locator('.overview .stat').count(), 4);
    assert.equal(await page.getByRole('region', { name: 'Snapshot metadata' }).isVisible(), true);
    assert.equal(await page.getByRole('heading', { name: 'Collection status' }).isVisible(), true);
    await page.getByRole('button', { name: /^Discover \d/ }).click();
    await page.getByRole('button', { name: /^Weekly digest/ }).click();
    assert.equal(await page.locator('.digest-document .digest-item').filter({ hasText: 'Fixture published video' }).count(), 1);
    await page.getByLabel('Import discovery results').setInputFiles({
      name: 'reddit-fixture.html', mimeType: 'text/html',
      buffer: Buffer.from(`<script>window.__importScriptRan=true</script><img src="/should-not-load-imported-image"><shreddit-post post-title="Fixture imported post" permalink="/r/sre/comments/abc123/example/" score="4" comment-count="2"></shreddit-post>`),
    });
    await page.getByText('Fixture imported post', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => window.__importScriptRan), undefined);
    assert.equal(importedImageRequests, 0);
    await page.getByRole('button', { name: /^Discover \d/ }).click();
    assert.equal(await page.getByText('Fixture imported post', { exact: true }).count(), 1);
    await page.getByRole('button', { name: 'Overview', exact: true }).click();
    await page.getByLabel('Import discovery results').setInputFiles({
      name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{"mode":"invalid"}'),
    });
    await page.getByRole('alert').waitFor();
    await page.getByRole('button', { name: /^Discover \d/ }).click();
    assert.equal(await page.getByText('Fixture imported post', { exact: true }).count(), 1);
    await page.getByRole('button', { name: 'Overview', exact: true }).click();
    await page.getByRole('button', { name: 'Clear import' }).click();
    await page.getByRole('button', { name: /^Discover \d/ }).click();
    await page.getByText('Fixture published video', { exact: true }).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.ok((await page.locator('.topic-filters').boundingBox()).height < 60);
    assert.ok((await page.getByRole('group', { name: 'Filter by platform' }).boundingBox()).y < 80);
    await page.getByRole('button', { name: 'Open navigation' }).click();
    await page.getByRole('button', { name: 'Overview', exact: true }).click();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.getByRole('button', { name: 'Try demo' }).click();
    assert.equal(await page.locator('.manual-discovery').count(), 0);
    const demoExportReady = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export report', exact: true }).click();
    const demoExport = JSON.parse(await readFile(await (await demoExportReady).path(), 'utf8'));
    assert.equal(demoExport.browserCollection, null);
  } finally { await browser.close(); }
});

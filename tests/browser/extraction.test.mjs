import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { redditAttributesFromPage } from '../../lib/browser-discovery.mjs';
import { redditPostFromAttributes } from '../../lib/public-html.mjs';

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
        publishedAt: null, publishedLabel: '2 days ago',
        topics: ['site reliability engineering', 'devops tools', 'cncf', 'kubecon', 'devsecops'],
        metrics: { views: 12345, likes: null, comments: null, shares: null, points: null },
      }],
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
  } finally { await browser.close(); }
});

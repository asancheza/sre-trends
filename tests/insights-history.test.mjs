import test from 'node:test';
import assert from 'node:assert/strict';
import { addGrowth } from '../lib/history.mjs';
import { collectHooks, openingHook } from '../lib/hooks.mjs';
import { digest } from '../lib/digest.mjs';

const item = (id, views, extra = {}) => ({
  id, source: 'youtube', title: id, url: `https://www.youtube.com/watch?v=${id}`, publishedAt: '2026-12-20T00:00:00.000Z',
  metrics: { views, likes: null, comments: null, shares: null, points: null }, ...extra,
});
const report = (day, items) => ({ generatedAt: `2026-12-${day}T10:00:00.000Z`, items });

test('growth compares with the oldest run of the past week and never invents it', () => {
  const first = addGrowth(report('10', [item('a', 10)]));
  const second = addGrowth(report('20', [item('a', 100), item('gone', 5)]), first.history);
  assert.equal(second.report.items[0].growth, undefined);
  const third = addGrowth(report('22', [item('a', 300), item('gone', 4), item('new', 9),
    item('repo', 50, { source: 'github' })]), second.history);
  assert.deepEqual(third.report.items[0].growth, { perDay: 100, days: 2, percent: 200 });
  assert.deepEqual(third.report.items.slice(1).map((entry) => entry.growth), [undefined, undefined, undefined]);
  assert.equal(third.history.snapshots.length, 2);
  assert.equal(third.history.snapshots[1].values.repo, undefined);
  const soon = addGrowth({ generatedAt: '2026-12-22T11:00:00.000Z', items: [item('new', 900)] }, third.history);
  assert.equal(soon.report.items[0].growth, undefined);
});

test('spoken hooks keep only the first 30 seconds and tolerate videos without transcripts', async () => {
  const segments = [{ time: '0:00', text: '>> Your cluster is\nlying to you.' }, { time: '0:12', text: '[Music] Here is why it matters' },
    { time: '0:31', text: 'This must not be copied' }];
  assert.equal(openingHook(segments), 'Your cluster is lying to you. Here is why it matters');
  assert.equal(openingHook([{ time: '1:00', text: 'late words only, long enough' }]), null);
  assert.ok(openingHook([{ time: '0:00', text: 'word '.repeat(200) }]).length <= 280);
  const launch = async () => ({ newPage: async () => ({ close: async () => {} }), close: async () => {} });
  const result = await collectHooks([item('a', 10), item('b', 20)], launch, {
    read: async (page, url) => { if (url.endsWith('=a')) throw new Error('No transcript'); return segments; },
  });
  assert.equal(result.items[0].hook, undefined);
  assert.match(result.items[1].hook, /^Your cluster/);
  assert.equal(result.hookCollection.status, 'partial');
});

test('digest ranks measured growth, falls back to views and neutralizes untrusted titles', () => {
  const hostile = item('a', 10, { title: '@everyone `fix` #1 <!channel> | now', growth: { perDay: 50, days: 2, percent: 10 } });
  const result = digest(report('22', [item('b', 999), hostile]));
  assert.equal(result.count, 1);
  assert.match(result.markdown, /\[`@everyone  ?fix  ?#1 <!channel> \| now`\]/);
  assert.doesNotMatch(result.slack, /<!channel>/);
  const fallback = digest(report('22', [item('low', 5), item('high', 999)]));
  assert.match(fallback.markdown, /no growth history yet[\s\S]*1\. \[`high`\]/);
});

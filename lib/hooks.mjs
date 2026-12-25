export const HOOK_SECONDS = 30;
const SEGMENT = 'ytd-transcript-segment-renderer, transcript-segment-view-model';
// Consecutive misses that suggest the runner is blocked, not that videos lack transcripts.
const GIVE_UP_AFTER = 8;

/** Keeps only the sentences spoken in the opening seconds, never the whole transcript. */
export function openingHook(segments) {
  const words = [];
  for (const { time, text } of segments) {
    const seconds = String(time).trim().split(':').reduce((total, part) => total * 60 + Number(part), 0);
    if (!(seconds < HOOK_SECONDS)) break;
    words.push(String(text).replace(/\[[^\]]*\]|>>|♪/g, ' '));
  }
  const spoken = words.join(' ').replace(/\s+/g, ' ').replace(/^[-–\s]+/, '').trim();
  if (spoken.length < 20) return null;
  return spoken.length > 280 ? `${spoken.slice(0, 279).replace(/\s+\S*$/, '')}…` : spoken;
}

export async function readSegments(page, url, patience = 1) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 });
  await page.locator('ytd-watch-metadata #expand').first().click({ timeout: 10_000 * patience });
  await page.locator('ytd-video-description-transcript-section-renderer button').first().click({ timeout: 5_000 * patience });
  await page.locator(SEGMENT).first().waitFor({ timeout: 10_000 * patience });
  return page.locator(SEGMENT).evaluateAll((nodes) => nodes.map((node) => ({
    time: node.querySelector('.segment-timestamp, .ytwTranscriptSegmentViewModelTimestamp')?.textContent || '',
    text: node.querySelector('.segment-text, span[role="text"]')?.textContent || '',
  })));
}

export async function collectHooks(items, launch, { limit = 25, read = readSegments } = {}) {
  const targets = items.filter((item) => item.source === 'youtube')
    .toSorted((a, b) => (b.metrics.views || 0) - (a.metrics.views || 0))
    .slice(0, limit);
  const hooks = new Map();
  let browser;
  let misses = 0;
  let tried = 0;
  try {
    browser = targets.length ? await launch() : null;
    for (const item of targets) {
      if (misses >= GIVE_UP_AFTER && !hooks.size) break;
      tried += 1;
      const page = await browser.newPage({ locale: 'en-US' });
      try {
        const hook = openingHook(await read(page, item.url));
        if (hook) hooks.set(item.id, hook);
        misses += hook ? 0 : 1;
      } catch {
        misses += 1;
      } finally { await page.close(); }
    }
  } catch {
    // Reported below through the status; hooks are optional.
  } finally { await browser?.close(); }
  const status = !hooks.size ? 'error' : hooks.size < targets.length ? 'partial' : 'ok';
  return {
    items: items.map((item) => hooks.has(item.id) ? { ...item, hook: hooks.get(item.id) } : item),
    hookCollection: { status, message: `Opening ${HOOK_SECONDS} seconds read from the public transcript panel of ${hooks.size} of ${tried} top YouTube videos.${hooks.size ? '' : ' YouTube may have blocked the panel or the videos have no transcript.'}` },
  };
}

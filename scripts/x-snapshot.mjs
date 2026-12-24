import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fetchPublicHtml } from '../lib/browser-discovery.mjs';
import { X_PROFILES, xProfileUrl, parseXTimeline } from '../lib/feeds.mjs';
import { rankManualItems } from '../lib/public-html.mjs';

// Shared CI runners often find the widget rate limit already used up, so this copy is taken locally.
const file = new URL('../data/x-snapshot.json', import.meta.url);
const previous = await readFile(file, 'utf8').then(JSON.parse).catch(() => ({ accounts: {} }));
const accounts = { ...previous.accounts };
let updated = 0;
for (const [name] of X_PROFILES) {
  try {
    const posts = parseXTimeline(await fetchPublicHtml(xProfileUrl(name)));
    if (!posts.length) continue;
    accounts[name] = rankManualItems(posts, 25);
    updated += 1;
  } catch (error) {
    console.error(`@${name}: ${error.message}`);
    if (error.message.includes('429')) break;
  }
}
if (updated) {
  await mkdir(new URL('.', file), { recursive: true });
  await writeFile(file, `${JSON.stringify({ capturedAt: new Date().toISOString(), accounts }, null, 1)}\n`);
}
console.log(`Updated ${updated} of ${X_PROFILES.length} accounts.`);
if (!updated) process.exitCode = 1;

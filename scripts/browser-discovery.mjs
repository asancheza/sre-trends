import { parseArgs } from 'node:util';
import { mkdir, writeFile } from 'node:fs/promises';
import { browserDiscover } from '../lib/browser-discovery.mjs';
import { z } from 'zod';
import { manualSourceSchema } from '../lib/manual-schema.mjs';
import { youtubeChannelUrlSchema } from '../lib/creator-schema.mjs';

try {
  const { values } = parseArgs({ options: {
    query: { type: 'string', default: 'site reliability engineering,kubernetes,observability,platform engineering,cloud engineering,ai engineering,llm engineering,cloud costs,software engineer career,staff engineer career,system design interview,sre tools,devops tools,kubernetes troubleshooting,terraform tutorial,opentelemetry tutorial,cncf,kubecon,devsecops' },
    sources: { type: 'string', default: 'youtube,x,reddit,tiktok,substack,medium,instagram,threads,techcrunch,devto,github' },
    communities: { type: 'string', default: 'sre,devops,kubernetes' },
    days: { type: 'string', default: '7' },
    limit: { type: 'string', default: '200' },
    'per-topic': { type: 'string', default: '20' },
    'min-views': { type: 'string', default: '1001' },
    'creator-limit': { type: 'string', default: '100' },
    'creator-seeds': { type: 'string', default: 'https://www.youtube.com/@st.moreau/videos' },
    'ad-queries': { type: 'string', default: 'observability,kubernetes,devops,platform engineering' },
    'hook-limit': { type: 'string', default: '25' },
  } });
  const options = z.object({
    query: z.string().trim().min(2).max(600).refine((value) => {
      const topics = value.split(',').map((topic) => topic.trim());
      return topics.length <= 24 && topics.every((topic) => topic.length >= 2 && topic.length <= 64);
    }, 'Use one to twenty-four comma-separated topics, each 2–64 characters'),
    sources: z.array(manualSourceSchema).min(1).max(manualSourceSchema.options.length)
      .refine((sources) => new Set(sources).size === sources.length, 'Sources must be unique'),
    communities: z.array(z.string().regex(/^[a-zA-Z0-9_]{2,30}$/)).min(1).max(3),
    days: z.coerce.number().int().min(1).max(30),
    limit: z.coerce.number().int().min(1).max(200),
    perTopic: z.coerce.number().int().min(1).max(25),
    minViews: z.coerce.number().int().min(1001),
    creatorLimit: z.coerce.number().int().min(0).max(100),
    creatorSeeds: z.array(youtubeChannelUrlSchema).max(3),
    adQueries: z.array(z.string().min(2).max(64)).max(6),
    hookLimit: z.coerce.number().int().min(0).max(50),
  }).parse({
    ...values, sources: values.sources.split(',').map((value) => value.trim()),
    communities: values.communities.split(',').map((value) => value.trim()),
    perTopic: values['per-topic'], minViews: values['min-views'],
    creatorLimit: values['creator-limit'],
    hookLimit: values['hook-limit'],
    creatorSeeds: values['creator-seeds'].split(',').map((value) => value.trim()).filter(Boolean),
    adQueries: values['ad-queries'].split(',').map((value) => value.trim()).filter(Boolean),
  });
  const report = await browserDiscover(options);
  await mkdir(new URL('../reports/manual/', import.meta.url), { recursive: true });
  await writeFile(new URL('../reports/manual/latest.json', import.meta.url), `${JSON.stringify(report, null, 2)}\n`);
  for (const source of report.sources) console.log(`${source.id}: ${source.status} (${source.count}) — ${source.message}`);
  if (report.creatorCollection) console.log(`creators: ${report.creatorCollection.status} (${report.creators.length}) — ${report.creatorCollection.message}`);
  if (report.adCollection) console.log(`ads: ${report.adCollection.status} (${report.ads.length}) — ${report.adCollection.message}`);
  if (report.hookCollection) console.log(`hooks: ${report.hookCollection.status} — ${report.hookCollection.message}`);
  console.log('Saved reports/manual/latest.json. The Actions workflow publishes it to Discover and Weekly without committing scraped data to Git. Local files can also be imported.');
  // A single blocked platform is a warning; only an empty collection fails the run.
  const problems = [...report.sources, { id: 'creators', ...report.creatorCollection }, { id: 'ads', ...report.adCollection }, { id: 'hooks', ...report.hookCollection }]
    .filter((entry) => entry.status && entry.status !== 'ok');
  for (const entry of problems) console.log(`::warning title=${entry.id} ${entry.status}::${entry.message.replace(/\s+/g, ' ')}`);
  if (!report.items.length) process.exitCode = 1;
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Manual browser discovery failed.');
  process.exitCode = 1;
}

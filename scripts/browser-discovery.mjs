import { parseArgs } from 'node:util';
import { mkdir, writeFile } from 'node:fs/promises';
import { browserDiscover } from '../lib/browser-discovery.mjs';
import { z } from 'zod';
import { manualSourceSchema } from '../lib/manual-schema.mjs';

try {
  const { values } = parseArgs({ options: {
    query: { type: 'string', default: 'site reliability engineering' },
    sources: { type: 'string', default: 'youtube,reddit,tiktok' },
    communities: { type: 'string', default: 'sre,devops,kubernetes' },
    days: { type: 'string', default: '7' },
    limit: { type: 'string', default: '20' },
  } });
  const options = z.object({
    query: z.string().trim().min(2).max(200),
    sources: z.array(manualSourceSchema).min(1).max(3)
      .refine((sources) => new Set(sources).size === sources.length, 'Sources must be unique'),
    communities: z.array(z.string().regex(/^[a-zA-Z0-9_]{2,30}$/)).min(1).max(3),
    days: z.coerce.number().int().min(1).max(30),
    limit: z.coerce.number().int().min(1).max(30),
  }).parse({
    ...values, sources: values.sources.split(',').map((value) => value.trim()),
    communities: values.communities.split(',').map((value) => value.trim()),
  });
  const report = await browserDiscover(options);
  await mkdir(new URL('../reports/manual/', import.meta.url), { recursive: true });
  await writeFile(new URL('../reports/manual/latest.json', import.meta.url), `${JSON.stringify(report, null, 2)}\n`);
  for (const source of report.sources) console.log(`${source.id}: ${source.status} (${source.count}) — ${source.message}`);
  console.log('Saved reports/manual/latest.json. Import it in Discover or Weekly digest. This file is not committed or published.');
  if (report.sources.some((source) => source.status === 'error')) process.exitCode = 1;
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Manual browser discovery failed.');
  process.exitCode = 1;
}

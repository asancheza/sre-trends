import { readFile, mkdir, writeFile, rm } from 'node:fs/promises';
import { manualReportSchema } from '../lib/manual-schema.mjs';

const report = manualReportSchema.parse(JSON.parse(
  await readFile(new URL('../reports/manual/latest.json', import.meta.url), 'utf8'),
));
const age = Date.now() - Date.parse(report.generatedAt);
if (age < -300_000) throw new Error('Manual snapshot timestamp is in the future.');
if (age >= 86_400_000) {
  await rm(new URL('../public/data/manual-latest.json', import.meta.url), { force: true });
  console.log('The browser snapshot is older than 24 hours and will not be published.');
} else {
  await mkdir(new URL('../public/data/', import.meta.url), { recursive: true });
  await writeFile(new URL('../public/data/manual-latest.json', import.meta.url), `${JSON.stringify(report)}\n`);
  console.log(`Publishing ${report.items.length} browser-collected items without committing them to Git.`);
}

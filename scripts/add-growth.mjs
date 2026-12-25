import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { addGrowth } from '../lib/history.mjs';
import { manualReportSchema } from '../lib/manual-schema.mjs';

const reportFile = new URL('../reports/manual/latest.json', import.meta.url);
const historyDir = new URL('../reports/history/', import.meta.url);
const historyFile = new URL('history.json', historyDir);
const seedDir = new URL('seed/', historyDir);
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));

let history = await readJson(historyFile).catch(() => null);
if (!history) {
  // First run: rebuild what we can from earlier reports that are still downloadable.
  history = { version: 1, snapshots: [] };
  const names = await readdir(seedDir).catch(() => []);
  const seeds = await Promise.all(names.map((name) => readJson(new URL(name, seedDir)).catch(() => null)));
  for (const seed of seeds.filter(Boolean).toSorted((a, b) => a.generatedAt.localeCompare(b.generatedAt))) {
    history = addGrowth(manualReportSchema.parse(seed), history).history;
  }
}
const result = addGrowth(manualReportSchema.parse(await readJson(reportFile)), history);
await mkdir(historyDir, { recursive: true });
await writeFile(historyFile, `${JSON.stringify(result.history)}\n`);
await writeFile(reportFile, `${JSON.stringify(manualReportSchema.parse(result.report), null, 2)}\n`);
console.log(`History holds ${result.history.snapshots.length} runs; ${result.report.items.filter((item) => item.growth).length} items are growing.`);

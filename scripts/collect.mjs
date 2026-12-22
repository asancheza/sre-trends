import { readFile, mkdir, writeFile, rename, appendFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { discover, renderMarkdown } from '../lib/discovery.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));

try {
  const config = JSON.parse(await readFile(resolve(root, 'config.json'), 'utf8'));
  const report = await discover(config);
  const json = `${JSON.stringify(report, null, 2)}\n`;
  const markdown = renderMarkdown(report);
  const date = report.generatedAt.slice(0, 10);
  const outputs = [
    ['public/data/latest.json', json],
    [`reports/${date}.json`, json],
    [`reports/${date}.md`, markdown],
    ['reports/latest.md', markdown],
  ];
  for (const [path, content] of outputs) {
    const target = resolve(root, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(`${target}.tmp`, content);
    await rename(`${target}.tmp`, target);
  }
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, markdown);
  for (const source of report.sources) {
    console.error(`[${source.id}] ${source.status}: ${source.message}`);
  }
  console.log(`Saved ${report.items.length} items; report status: ${report.status}`);
  if (report.sources.some((source) => source.status === 'error') || report.status === 'failed') process.exitCode = 1;
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Collection failed');
  process.exitCode = 1;
}

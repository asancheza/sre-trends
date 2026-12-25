import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { digest } from '../lib/digest.mjs';
import { manualReportSchema } from '../lib/manual-schema.mjs';

const report = manualReportSchema.parse(JSON.parse(
  await readFile(new URL('../reports/manual/latest.json', import.meta.url), 'utf8'),
));
const result = digest(report);
if (!result.count) throw new Error('The latest collection has nothing to summarize.');
await writeFile(new URL('../reports/manual/digest.md', import.meta.url), `${result.markdown}\n`);
if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `title=${result.title}\n`);

if (process.env.SLACK_WEBHOOK_URL) {
  const response = await fetch(process.env.SLACK_WEBHOOK_URL, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text: result.slack }), signal: AbortSignal.timeout(15_000),
  });
  // The webhook URL is a secret, so only the status is reported.
  if (!response.ok) console.log(`::warning::Slack returned HTTP ${response.status}.`);
}
console.log(result.markdown);

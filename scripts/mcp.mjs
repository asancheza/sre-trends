import { readFile } from 'node:fs/promises';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { configSchema } from '../lib/schema.mjs';
import { discover } from '../lib/discovery.mjs';
import { manualReportSchema } from '../lib/manual-schema.mjs';
import { topOutliers } from '../lib/insights.mjs';

const SNAPSHOT_URL = 'https://alejandrosanchezacosta.com/sre-trends/data/manual-latest.json';

const defaults = configSchema.parse(JSON.parse(await readFile(new URL('../config.json', import.meta.url), 'utf8')));
const server = new McpServer({ name: 'sre-trends', version: '0.1.0' });

server.registerTool('discover_sre_content', {
  description: 'Find recent SRE content from YouTube, X and Hacker News, plus manual Reddit weekly-top research links. Reddit posts and metrics are not collected. Returns actual metrics, source failures and within-source rankings, not verified virality. Bounded external API reads; X may incur charges.',
  inputSchema: {
    topics: configSchema.shape.topics.optional(),
    days: configSchema.shape.days.optional(),
    limitPerSource: configSchema.shape.limitPerSource.optional(),
    sources: configSchema.shape.sources.optional(),
  },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: true },
}, async (input) => {
  const report = await discover({ ...defaults, ...input });
  return {
    content: [{ type: 'text', text: JSON.stringify(report) }],
    isError: report.status === 'failed' || report.sources.some((source) => source.status === 'error'),
  };
});

server.registerTool('find_outliers', {
  description: 'Read the published weekly browser snapshot and return videos that beat their channel\'s median recent video, highest first, with an original-content prompt. Public-page sample; high ratios can reflect paid promotion.',
  inputSchema: { topic: z.string().max(64).optional(), limit: z.number().int().min(1).max(25).default(10) },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
}, async ({ topic, limit }) => {
  try {
    const response = await fetch(SNAPSHOT_URL, { signal: AbortSignal.timeout(15_000) });
    if (!response.ok) throw new Error(`Snapshot request returned HTTP ${response.status}.`);
    const report = manualReportSchema.parse(await response.json());
    return { content: [{ type: 'text', text: JSON.stringify({ generatedAt: report.generatedAt, items: topOutliers(report, { topic, limit }) }) }] };
  } catch (error) {
    return { content: [{ type: 'text', text: error instanceof Error ? error.message : 'Snapshot unavailable.' }], isError: true };
  }
});

await server.connect(new StdioServerTransport());

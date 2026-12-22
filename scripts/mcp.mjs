import { readFile } from 'node:fs/promises';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { configSchema } from '../lib/schema.mjs';
import { discover } from '../lib/discovery.mjs';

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

await server.connect(new StdioServerTransport());

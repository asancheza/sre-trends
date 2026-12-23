import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { fileURLToPath } from 'node:url';

test('the stdio MCP server exposes the discovery tool and bounded input schema', async () => {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('../scripts/mcp.mjs', import.meta.url))],
  });
  const client = new Client({ name: 'sre-trends-test', version: '1.0.0' });
  try {
    await client.connect(transport);
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((tool) => tool.name), ['discover_sre_content', 'find_outliers', 'weekly_strategy']);
    assert.equal(tools[0].inputSchema.properties.days.maximum, 30);
    assert.equal(tools[0].annotations.readOnlyHint, true);
    const result = await client.callTool({
      name: 'discover_sre_content',
      arguments: { topics: ['kubernetes'], days: 999 },
    });
    assert.equal(result.isError, true);
  } finally {
    await client.close();
  }
});

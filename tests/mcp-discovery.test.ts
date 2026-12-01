import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { fileURLToPath } from 'node:url';

const expected = [
  'get_server_info', 'list_databases', 'inspect_schema', 'get_database_health', 'get_database_size',
  'get_top_queries', 'get_query_statistics', 'get_execution_plan',
  'get_query_history', 'compare_query_performance', 'detect_query_regressions',
  'get_missing_indexes', 'get_unused_indexes', 'get_duplicate_indexes', 'get_index_fragmentation',
  'get_active_sessions', 'get_blocking_sessions', 'get_deadlocks', 'get_wait_statistics', 'get_resource_usage',
];

describe('MCP stdio discovery', () => {
  const client = new Client({ name: 'mcp-sqlserver-smoke', version: '0.1.0' });
  let transport: StdioClientTransport;

  beforeAll(async () => {
    transport = new StdioClientTransport({
      command: process.execPath,
      args: [fileURLToPath(new URL('../dist/src/index.js', import.meta.url))],
      cwd: process.cwd(),
      env: {
        ...process.env as Record<string, string>,
        SQL_DATABASE_ALLOWLIST: 'PortfolioDemo',
        SQL_HOST: '127.0.0.1',
        SQL_USER: 'mcp_diagnostics',
        SQL_PASSWORD: 'smoke-test-only',
      },
    });
    await client.connect(transport);
  }, 15_000);

  afterAll(async () => {
    await client.close();
  });

  it('lists the exact 20 approved tools with JSON input schemas', async () => {
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([...expected].sort());
    expect(tools.every((tool) => tool.inputSchema && typeof tool.description === 'string')).toBe(true);
  }, 10_000);
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { fileURLToPath } from 'node:url';

const expectedTools = [
  'get_server_info', 'list_databases', 'inspect_schema', 'get_database_health', 'get_database_size',
  'get_top_queries', 'get_query_statistics', 'get_execution_plan',
  'get_query_history', 'compare_query_performance', 'detect_query_regressions',
  'get_missing_indexes', 'get_unused_indexes', 'get_duplicate_indexes', 'get_index_fragmentation',
  'get_active_sessions', 'get_blocking_sessions', 'get_deadlocks', 'get_wait_statistics', 'get_resource_usage',
];

type ToolEnvelope = { ok: boolean; data?: Record<string, unknown> | unknown[]; error?: { message: string } };

describe('SQL Server 2022 MCP integration smoke test', () => {
  const client = new Client({ name: 'mcp-sqlserver-sql-smoke', version: '0.1.0' });
  let transport: StdioClientTransport;

  beforeAll(async () => {
    const mcpEnvironment = Object.fromEntries(
      Object.entries(process.env).filter(([name]) => name !== 'SQL_SA_PASSWORD'),
    ) as Record<string, string>;
    transport = new StdioClientTransport({
      command: process.execPath,
      args: [fileURLToPath(new URL('../dist/src/index.js', import.meta.url))],
      cwd: process.cwd(),
      env: mcpEnvironment,
    });
    await client.connect(transport);
  }, 15_000);

  afterAll(async () => {
    await client.close();
  });

  it('discovers all 20 tools and executes SQL-backed checks with the diagnostic principal', async () => {
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([...expectedTools].sort());

    const serverInfo = await client.callTool({ name: 'get_server_info', arguments: {} });
    const serverEnvelope = serverInfo.structuredContent as unknown as ToolEnvelope;
    expect(serverEnvelope.ok, JSON.stringify(serverEnvelope.error)).toBe(true);
    const serverData = serverEnvelope.data as Record<string, unknown>;
    expect(Number(serverData.product_major_version)).toBe(16);
    expect(String(serverData.edition)).toContain('Developer');

    const schema = await client.callTool({ name: 'inspect_schema', arguments: { databaseName: 'PortfolioDemo', limit: 20 } });
    const schemaEnvelope = schema.structuredContent as unknown as ToolEnvelope;
    expect(schemaEnvelope.ok, JSON.stringify(schemaEnvelope.error)).toBe(true);
    expect(schemaEnvelope.data).toBeInstanceOf(Array);

    const history = await client.callTool({ name: 'get_query_history', arguments: { databaseName: 'PortfolioDemo', queryId: 1, windowHours: 24, limit: 5 } });
    const historyEnvelope = history.structuredContent as unknown as ToolEnvelope;
    expect(historyEnvelope.ok, JSON.stringify(historyEnvelope.error)).toBe(true);

    const waits = await client.callTool({ name: 'get_wait_statistics', arguments: { limit: 5 } });
    const waitsEnvelope = waits.structuredContent as unknown as ToolEnvelope;
    expect(waitsEnvelope.ok, JSON.stringify(waitsEnvelope.error)).toBe(true);
  }, 60_000);
});

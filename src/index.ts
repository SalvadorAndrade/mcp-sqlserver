import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { readConfig } from './config.js';
import { closePool } from './db.js';
import { registerTools } from './tools.js';

try {
  const config = readConfig();
  const handle = serveStdio(() => {
    const server = new McpServer({ name: 'mcp-sqlserver', version: '0.1.0' });
    registerTools(server, config);
    server.server.onclose = () => {
      void closePool().catch(() => console.error('SQL pool shutdown failed.'));
    };
    return server;
  });
  process.on('SIGINT', () => { void handle.close(); });
  process.on('SIGTERM', () => { void handle.close(); });
  console.error('mcp-sqlserver 0.1.0 is ready on stdio.');
} catch (error) {
  const message = error instanceof Error ? error.message : 'Configuration error.';
  console.error(`mcp-sqlserver startup failed: ${message}`);
  process.exitCode = 1;
}

<p align="center"><img src="docs/brand-banner.svg" alt="MCP SQL Server — Lightweight MVP" width="100%"></p>

<p align="center">
  <a href="https://nodejs.org/"><img alt="Node.js 24" src="https://img.shields.io/badge/Node.js-24-339933?logo=nodedotjs&logoColor=white"></a>
  <a href="https://www.typescriptlang.org/"><img alt="TypeScript strict" src="https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white"></a>
  <a href="https://github.com/modelcontextprotocol/typescript-sdk"><img alt="MCP SDK v2" src="https://img.shields.io/badge/MCP-SDK%20v2-6E56CF"></a>
  <img alt="Read-only" src="https://img.shields.io/badge/access-read--only-168B77">
  <img alt="SQL validation pending" src="https://img.shields.io/badge/SQL%20validation-pending-D58B21">
</p>

# MCP SQL Server — Lightweight MVP

A read-only MCP server for Microsoft SQL Server observability, diagnostics, and performance analysis. It uses fixed T-SQL queries, validated parameters, a per-process database allowlist, and stdio transport.

> Status: Sprint 001 implementation. TypeScript compilation and MCP protocol checks run on macOS ARM64; a real SQL Server connection and permission checks remain pending on a compatible SQL Server 2022 test instance.

## What it does

- Exposes SQL Server metadata, health, storage, sessions, blocking, waits, and resource data to MCP clients.
- Separates volatile plan-cache/DMV counters from historical intervals persisted by Query Store.
- Reports index and regression signals as candidates for human review.
- Keeps SQL text and execution plans disabled unless explicitly enabled.

It does not run arbitrary SQL, DDL, or DML. It does not build a custom history store or modify the engine.

## Architecture

```mermaid
flowchart LR
  A[Agent or MCP client] <-->|stdio| B[MCP SQL Server\nNode.js 24 · TypeScript]
  B -->|fixed parameterized queries| C[(SQL Server 2022)]
  B --> D[Per-process allowlist]
  C --> E[DMVs and catalogs]
  C --> F[Query Store, when available]
```

One SQL Server instance per MCP process. The server keeps a pool capped at five connections, with a 10-second connection timeout and a 30-second query timeout. The allowlist filters MCP operations; **it is not an SQL engine security boundary**.

## Tools

| Area | Tools | Data / scope |
|---|---|---|
| Discovery | `get_server_info`, `list_databases`, `inspect_schema`, `get_database_health`, `get_database_size` | `SERVERPROPERTY`, catalogs, and files in an allowlisted database. Health returns state metadata; it does not run CHECKDB. |
| Performance | `get_top_queries`, `get_query_statistics`, `get_execution_plan` | Query Store or plan cache selected explicitly. Ranking and detail are separate tools. Plans require explicit opt-in. |
| History | `get_query_history`, `compare_query_performance`, `detect_query_regressions` | Query Store intervals; 24-hour default window and 30-day maximum. Execution-weighted averages; regression results are candidates. |
| Indexes | `get_missing_indexes`, `get_unused_indexes`, `get_duplicate_indexes`, `get_index_fragmentation` | DMVs and catalogs; volatile statistics and candidates for review. Fragmentation uses a `LIMITED` scan and a 1,000-page minimum. |
| Diagnostics | `get_active_sessions`, `get_blocking_sessions`, `get_deadlocks`, `get_wait_statistics`, `get_resource_usage` | Snapshots and engine counters; `system_health` retention is finite. Server performance permissions can expose data across databases. |

Responses include `ok`, `data`, `metadata`, `limitations`, and, when applicable, an `error` with a code and required permission. The default result limit is 20 and the hard maximum is 100.

## Use cases and prompts

- “Summarize the health of `PortfolioDemo` and separate observed facts from possible causes.”
- “Compare recent Query Store metrics for query 12 with the previous period. Say whether there is enough data.”
- “Review missing-index candidates and explain what evidence is needed before suggesting changes.”
- “Which sessions are blocked now in the allowed databases? Mention that this is a point-in-time snapshot.”
- “Show accumulated waits and explain their possible accumulation period.”

## Requirements

- Node.js 24 for local use.
- SQL Server to execute tools. Microsoft's Linux SQL Server container requires x86-64; development on macOS ARM64 is supported, but this project does not force emulation. Perform SQL validation later against a compatible test instance, local or remote.
- Docker Compose is optional for the demo.

## Local installation

```bash
cp .env.example .env
# Edit .env for a test instance and your own credentials.
fnm use 24 # or install Node.js 24 another way
npm ci
npm run build
npm start
```

The MCP process reads environment variables and keeps stdio transport data on stdout. Operational logs go to stderr. To check the handshake and tool list without requiring SQL:

```bash
npm run smoke:mcp
```

## Docker Compose demo

The example uses SQL Server 2022 Developer, the `PortfolioDemo` database, Query Store, small tables, and a dedicated diagnostic user. The initializer uses `sa` only during bootstrap; the MCP process receives only the dedicated account.

```bash
cp .env.example .env
# Replace both fictitious passwords with strong local values.
docker compose build
docker compose up
```

On macOS ARM64, the SQL service may fail because Microsoft publishes this Linux image for x86-64. Do not install emulation for this MVP. A real connection, `get_server_info`, and write-denial check will be completed later on a compatible instance. `docker compose down -v` removes the demo volume and its data.

## Configuration

| Variable | Default / rule |
|---|---|
| `SQL_HOST`, `SQL_PORT` | `127.0.0.1`, `1433` |
| `SQL_USER`, `SQL_PASSWORD` | Dedicated login; no real secrets in `.env.example`. |
| `SQL_DATABASE_ALLOWLIST` | Comma-separated list; rejects `master`, `model`, `msdb`, and `tempdb`. |
| `SQL_ENCRYPT`, `SQL_TRUST_SERVER_CERTIFICATE` | TLS enabled by default; certificate trust disabled by default. |
| `SQL_CONNECTION_TIMEOUT_MS`, `SQL_QUERY_TIMEOUT_MS`, `SQL_POOL_MAX` | Maximum 10,000 ms, 30,000 ms, and 5 connections. |
| `DEFAULT_RESULT_LIMIT`, `MAX_RESULT_LIMIT` | Default 20; maximum 100. |
| `DEFAULT_HISTORY_HOURS`, `MAX_HISTORY_DAYS` | Default 24 hours; maximum 30 days. |
| `ALLOW_SQL_TEXT`, `ALLOW_EXECUTION_PLANS` | Disabled. Plans require both values to be `true`. |

Do not commit `.env`. The `.gitignore` excludes real environment files.

`.env.example` trusts a self-signed certificate for the local demo only. For a server with a valid certificate, set `SQL_TRUST_SERVER_CERTIFICATE=false`.

## MCP clients

Configure the absolute local project path as a command for a client supporting MCP stdio, using the same environment variables. For example, a JSON-based client can start `node` with `dist/src/index.js` after `npm run build`. In Docker, the `mcp` service waits for successful database initialization.

```json
{
  "mcpServers": {
    "mcp-sqlserver": {
      "command": "node",
      "args": ["--env-file=/absolute/path/mcp-sqlserver/.env", "/absolute/path/mcp-sqlserver/dist/src/index.js"]
    }
  }
}
```

## SQL Server 2022 permissions

The least-privilege model is documented in [`docs/architecture/permissions.md`](docs/architecture/permissions.md):

- `CONNECT SQL` on the server and `CONNECT` only in allowlisted databases.
- `VIEW DEFINITION` only in each database where schema inspection and complete index metadata are needed.
- `VIEW DATABASE PERFORMANCE STATE` in selected databases for Query Store and database-scoped index statistics.
- `VIEW SERVER PERFORMANCE STATE` only when server DMVs, plan cache, sessions, waits, resources, deadlocks, or index usage are needed. It may expose metadata across multiple databases.

Do not use `sysadmin`, `sa`, `db_owner`, `db_datareader`, or `db_datawriter` as the MCP identity. Review effective grants on the target instance; this matrix is not proof of permissions. Permission denials are returned as structured errors. The application allowlist does not constrain SQL queries a login can run outside the MCP.

## Security and limits

- There is no arbitrary SQL input or write tool.
- Values are parameterized; database identifiers are checked against the allowlist before interpolation.
- SQL text and plans can contain literals or sensitive information, so they are hidden by default.
- Query Store may be disabled, empty, or have different retention; tools report availability/limitations and do not invent history.
- Plan-cache and DMV values are cumulative/volatile since restart or reset; they are not equivalent to persisted history.
- Deadlocks come from the `system_health` ring buffer, which has finite retention.
- Fragmentation and index analysis provide partial evidence and do not execute recommendations.
- Server performance permissions broaden visibility beyond the MCP allowlist.

## Validation status

| Validation | Status |
|---|---|
| Reproducible dependency install and lockfile | `npm ci` passed locally and on the Ubuntu 24.04.5 x86-64 runner with Node.js 24. |
| Strict TypeScript compilation | Passed locally and in the manual workflow. |
| stdio startup and discovery of all 20 tools | Passed with the official MCP client; all 20 appeared in `tools/list`. |
| SQL Server 2022 Developer and real connection | Passed in GitHub Actions; `get_server_info` confirmed major version 16 and Developer edition. |
| MCP reads executed against SQL | `get_server_info`, `inspect_schema`, `get_query_history` (Query Store), and `get_wait_statistics` passed. |
| Effective permissions and basic write denial | Passed: the dedicated user connected and read; SQL Server denied the check `INSERT`. |
| Docker Compose and resource cleanup | Startup and initialization passed; the workflow removed the container, volume, and network. |
| SQL Server Docker on this Mac ARM64 | Not validated; the real test ran on an x86-64 runner. |
| Manual SQL integration workflow | Passed on Ubuntu 24.04.5 x86-64; [run 47143539497](https://github.com/SalvadorAndrade/mcp-sqlserver/actions/runs/47143539497). |

The run exercised SQL for four representative tools. The other 16 tools were confirmed registered, but individual execution against SQL remains unverified. No benchmarks are published.

The check ran through `workflow_dispatch` on a standard free GitHub Actions runner. It generated per-run demo credentials, masked them in logs, and cleaned up temporary resources. Validation does not cover Docker on macOS ARM64 or constitute a per-tool test suite.

## Development

```bash
npm ci
npm run build
npm run smoke:mcp
```

Validation is intentionally small; it does not include per-tool test suites, stress tests, or benchmarks.

## Author

**Salvador Martínez Andrade** · An independent reference project for future database MCP servers.

## Short roadmap

1. Run connection, basic read, and write-denial checks on compatible SQL Server 2022.
2. Review real results/permissions and close Sprint 001.
3. Prepare `v0.1.0` only after mandatory gates are validated.

Declared package version: `0.1.0` (local preparation; not a published release).

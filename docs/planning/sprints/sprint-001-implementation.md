# Sprint 001 — Implementation & Release preparation

**Authorization:** explicit Product Owner approval recorded at `docs/approvals/sprint-001-authorization.md`.

**Branch:** `codex/sprint-001-mcp-implementation`.

**Limit:** owner-authorized sanitized branch push and standard free GitHub Actions SQL validation completed. No merge to `main`, tag, or release without separate authorization.
**Budget:** USD 0.

## Decisions recorded

- One SQL Server instance per process, configurable allowlist, fixed T-SQL only, stdio, pool max 5.
- SQL text and execution-plan payloads are disabled unless `ALLOW_SQL_TEXT=true` / `ALLOW_EXECUTION_PLANS=true`.
- Query history defaults to 24 hours and maxes at 30 days. Result count defaults to 20 and maxes at 100.
- Connection timeout is 10 seconds; statement timeout 30 seconds.
- `get_top_queries` remains ranking; `get_query_statistics` remains focused detail.
- Query Store is queried only when present/enabled/accessible. Missing/denied source produces a structured limitation, never a silent cache fallback.
- macOS ARM64 implementation is allowed. Real SQL validation is a final dependency using a compatible test-only local or remote instance. Do not buy a VM, install emulation, or modify the OS.
- The allowlist restricts this application's tool output only. It is not an SQL engine security boundary, especially when `VIEW SERVER PERFORMANCE STATE` is granted.

## Work breakdown

1. Confirm current npm package versions and compatibility; pin dependencies and commit lockfile.
2. Implement env validation, logging, bounded connection pool, MCP stdio lifecycle and structured tool errors.
3. Implement the approved 20 SQL-backed tools, with explicit permission/feature/data-source limitations.
4. Add minimal Docker Compose SQL Server 2022 demo, synthetic DB initializer and isolated diagnostic user.
5. Run only local build/server/tool-registration checks and actual SQL checks only if an appropriate test instance is available.
6. Complete Spanish/English portfolio documentation and visual identity without fabricated metrics or results.
7. Generate SpecForge checkpoint/handoff and report incomplete gates accurately; stop for review before merge or publication.

## Validation result and limits

GitHub Actions run [47143539497](https://github.com/SalvadorAndrade/mcp-sqlserver/actions/runs/47143539497) passed on Ubuntu 24.04.5 x86-64. It installed Node.js 24 dependencies, compiled TypeScript, initialized SQL Server 2022 Developer and the synthetic database, discovered all 20 MCP tools, executed `get_server_info`, `inspect_schema`, `get_query_history`, and `get_wait_statistics`, confirmed the dedicated principal's read access and denied `INSERT`, then removed the container, volume, and network. Docker on the developer's macOS ARM64 host remains unverified; 16 tools were registered but not individually exercised against SQL. The sprint is ready for independent review; merge, tag, and release remain unauthorized.

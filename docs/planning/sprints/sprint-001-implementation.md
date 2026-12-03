# Sprint 001 — Implementation & Release preparation

**Authorization:** explicit Product Owner approval recorded at `docs/approvals/sprint-001-authorization.md`.

**Branch:** `codex/sprint-001-mcp-implementation`.

**Limit:** owner-authorized push of the sanitized branch is permitted to run final SQL validation. No merge to `main`, tag, or final release while mandatory validation/review remains pending.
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

## Remaining validation dependency

SQL Server container support is x86-64-only in Microsoft's Linux image. The current host is macOS ARM64 with Docker engine `aarch64`. Compose syntax and MCP protocol checks have been performed locally; no claim of a real SQL connection, `get_server_info`, or denied-write validation will be made without a compatible SQL Server 2022 test instance.

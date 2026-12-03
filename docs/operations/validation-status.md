# Operational and validation status

As of 2026-12-03, Sprint 001 is published on `codex/sprint-001-mcp-implementation`. The repository owner authorized keeping it public, sanitizing/re-writing local history, pushing this branch, setting it as default if needed, and running the standard free GitHub Actions workflow. The push succeeded and GitHub selected this branch as default.

The connected GitHub account is SalvadorAndrade (personal account ID `6248842`), and GitHub confirms `SalvadorAndrade/mcp-sqlserver` is **public**. Local `origin` points to that repository. The sanitized branch was pushed as a new ref with no force; GitHub reports the same head commit as local and this branch is now the default. The remote had no refs before publication, so no pull was run. No merge, tag, or release is authorized.

## Environment and dependencies

- Node.js 24.22.3 was used for local application checks.
- Runtime packages are pinned in `package.json` and the npm lockfile: MCP server SDK 2.4.0, Zod 4.6.7, and `mssql` 12.8.3 (Tedious driver).
- Reproducible `npm ci --no-audit --no-fund` and strict TypeScript build passed in the prior local validation.
- Docker Compose configuration passed syntax validation with fictional `.env.example` values. No SQL Server image or container was started locally.
- The local host and Docker engine are macOS ARM64 / `aarch64`. The official SQL Server Linux container is an x86-64 validation target; no emulation was attempted.

## Validation ledger

| Check | State | Evidence / limit |
|---|---|---|
| SpecForge Core | Read-only use | Core v0.1.0 remains unmodified. Current context restore and context audit pass. |
| SpecForge G0 | `READY` | No authorization grant is implied. |
| SpecForge G1 | `NEEDS_REVIEW` | Approval declarations are syntactically valid; actor authenticity is unverified. |
| SpecForge G2 | `NEEDS_REVIEW` | Acceptance/evidence checks pass; G1 and scope authorization require review. No readiness grant is asserted. |
| Strict TypeScript build | Passed | `npm ci` and `npm run build` passed on Ubuntu 24.04.5 x86-64 under Node.js 24 in run [47143539497](https://github.com/SalvadorAndrade/mcp-sqlserver/actions/runs/47143539497). |
| MCP stdio discovery | Passed | Official MCP client discovered exactly 20 registered tools in the same integration run. |
| SQL integration workflow | Passed | Manual workflow run completed successfully in 49 seconds, with 15-minute maximum timeout and unconditional cleanup. |
| Real SQL Server connection | Passed | SQL Server 2022 Developer started in Compose; MCP `get_server_info` asserted major version 16 and Developer edition. |
| Representative MCP SQL execution | Passed | `get_server_info`, `inspect_schema`, `get_query_history` (Query Store), and `get_wait_statistics` returned successful structured results. The remaining 16 tools were not individually executed. |
| Dedicated principal / read permissions | Passed | Demo initializer connected and performed the SQL-backed read-only test. The write attempt was denied (SQL error 229 or 262 accepted by the smoke script). |
| Workflow YAML syntax | Parsed locally and accepted by GitHub | Ruby YAML parser accepted the renamed `.yaml` workflow; GitHub indexed it as active. `actionlint` is not installed, so no action-specific linter result is claimed. |
| Docker Compose and cleanup | Passed in workflow | SQL Server container initialized; cleanup step removed container, volume, and network. |
| Docker SQL Server on macOS ARM64 | Pending | Real engine validation used the standard x86-64 GitHub-hosted runner; no local ARM64 container or emulation was tested. |
| Individual tool SQL execution | Partial only | Four representative tools passed; registration of the other 16 does not constitute individual SQL verification. |

## Billing and execution decision

The repository remains public by owner authorization. The standard Ubuntu x86-64 workflow completed without additional spend, using per-run masked demo credentials and removing its container, volume, and network. The repository default branch is `codex/sprint-001-mcp-implementation`. The `.yml` workflow filename was not indexed by GitHub in this new repository; changing only its extension to `.yaml` made it active. No merge, tag, or release was performed.

## Static review

- Tool SQL is fixed; user values use bound SQL parameters. Database identifiers are restricted by an allowlist and a conservative identifier pattern before quoting.
- Result counts, query timeouts, connection timeouts, and pool size are bounded by validated configuration.
- SQL text and execution plans remain disabled by default. Plans and deadlock graphs require explicit opt-in; SQL text exposure is called out as sensitive.
- Plan-cache and DMV counters are described as volatile/cumulative; Query Store is the persisted historical source. Weighted averages use execution counts where runtime aggregates are combined.
- The MCP exposes no arbitrary SQL entry point and no write tool. The demo initializer's DDL/DML is limited to creating and seeding the isolated demo, then checking that the diagnostic principal's `INSERT` is denied.
- Database allowlisting filters MCP output but is not a SQL Server security boundary. `VIEW SERVER PERFORMANCE STATE` has instance-wide performance visibility and may expose metadata from multiple databases.
- Git-tracked `.env.example` contains clearly fictitious demo credentials; `.gitignore` excludes actual `.env` files. The history was rewritten to remove legacy project names and organizational commit identity; commit authors use the personal GitHub noreply identity. The latest reachable-history scan found no target organizational identity strings, private-key blocks, GitHub token patterns, or AWS access-key patterns. Runtime workflow credentials were generated per run and masked in Actions logs.

## Next activity

Sprint 001's SQL integration validation passed on GitHub Actions run 47143539497. The remaining unverified environment item is SQL Server Docker on macOS ARM64; individual SQL execution of 16 registered tools is also outside this smoke test. Preserve no-merge/no-tag/no-release restrictions pending independent review.

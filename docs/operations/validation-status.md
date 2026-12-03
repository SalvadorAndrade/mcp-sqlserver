# Operational and validation status

As of 2026-12-02, Sprint 001 is implemented locally on `codex/sprint-001-mcp-implementation`. The final branch HEAD and SpecForge checkpoint/handoff are recorded in the local checkpoint and handoff artifacts. Restore and context audit passed at the last clean snapshot; the handoff was valid.

The connected GitHub account is SalvadorAndrade (personal account ID `6248842`), and GitHub confirms `SalvadorAndrade/mcp-sqlserver` is currently **public** and empty (size 0, no branches). Local `origin` points to that repository. `git ls-remote --heads origin` returned no refs; no pull was run. No push, visibility change, merge, tag, release, or workflow run was performed.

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
| Strict TypeScript build | Passed | Re-run after workflow/test additions with Node.js 24.22.3. The new integration test also passed a standalone strict TypeScript type-check. |
| MCP stdio startup and discovery | Passed | Re-run after workflow/test additions; official MCP client discovered exactly 20 tools. This does not prove SQL execution. |
| SQL integration workflow | Prepared locally; not pushed or run | Manual `workflow_dispatch`, standard `ubuntu-24.04` x86-64 runner, 15-minute timeout, temporary masked credentials, Compose SQL Server 2022 Developer, and unconditional container/volume cleanup. |
| Workflow YAML syntax | Parsed locally | Ruby YAML parser accepted the file; `actionlint` is not installed, so no action-specific linter result is claimed. |
| Docker Compose syntax | Passed | `docker compose --env-file .env.example config --quiet`; no image build or SQL engine execution. |
| SQL bootstrap and write denial | Pending | The workflow runs the existing initializer, which creates the small demo and exits unsuccessfully if the dedicated login can write. It has not run against SQL Server. |
| `get_server_info` over MCP | Pending | A new single integration smoke test exercises the real SQL engine and checks major version 16 / Developer edition. |
| Effective database/server read permissions | Pending | The integration check exercises `VIEW DEFINITION`, `VIEW DATABASE PERFORMANCE STATE`, and `VIEW SERVER PERFORMANCE STATE` paths. No effective grants have yet been verified on an engine. |
| Individual tool SQL execution | Not run | The integration check is deliberately limited to a few representative tools; registration is not per-tool verification. |

## Billing and execution decision

GitHub documents standard GitHub-hosted runners as free for public repositories. For private repositories, standard runner usage draws from a plan-dependent included compute allowance and can incur charges beyond it. The account plan, remaining allowance, and billing safeguards are not available to this local audit, so USD 0 cannot be guaranteed for a private run. The workflow was not dispatched. Do not push while the repository remains public; obtain authorization to make it private and confirm the Actions allowance before running it. GitHub also requires the `workflow_dispatch` file to exist on the default branch. The repository currently has no remote branches; review how the first private push will establish the default branch before expecting the Actions button to be available.

## Static review

- Tool SQL is fixed; user values use bound SQL parameters. Database identifiers are restricted by an allowlist and a conservative identifier pattern before quoting.
- Result counts, query timeouts, connection timeouts, and pool size are bounded by validated configuration.
- SQL text and execution plans remain disabled by default. Plans and deadlock graphs require explicit opt-in; SQL text exposure is called out as sensitive.
- Plan-cache and DMV counters are described as volatile/cumulative; Query Store is the persisted historical source. Weighted averages use execution counts where runtime aggregates are combined.
- The MCP exposes no arbitrary SQL entry point and no write tool. The demo initializer's DDL/DML is limited to creating and seeding the isolated demo, then checking that the diagnostic principal's `INSERT` is denied.
- Database allowlisting filters MCP output but is not a SQL Server security boundary. `VIEW SERVER PERFORMANCE STATE` has instance-wide performance visibility and may expose metadata from multiple databases.
- Git-tracked `.env.example` contains clearly fictitious demo credentials; `.gitignore` excludes actual `.env` files. A scan of all local commit snapshots found no private-key blocks, recognizable GitHub/AWS tokens, or non-demo literal credentials; it did identify the intentionally fictitious smoke-test password string. One prior Discovery exclusion sentence names unrelated business projects; this is policy text, not code, credentials, or integration material. Review that historical text before publication if all such names must be absent.

## Next activity

Local compile, protocol discovery, test type-check, workflow YAML parsing, and Compose syntax checks are complete. Stop for independent review and explicit authorization to change the repository to private and push the branch. Only after confirming zero-cost private Actions eligibility and placing the workflow on the default branch should it be dispatched. Sprint 001 remains **pending SQL validation**.

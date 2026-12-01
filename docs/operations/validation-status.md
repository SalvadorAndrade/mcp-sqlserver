# Operational and validation status

As of 2026-12-01, Sprint 001 is implemented locally on `codex/sprint-001-mcp-implementation`. The repository remains private. No push, merge, tag or release was made. The supplied GitHub URL is not configured as a local Git remote, so no pull was appropriate. No SQL Server container or remote instance was started.

## Environment and dependencies

- Node.js 24.22.3 was selected through `fnm` for application commands.
- Runtime packages are pinned in `package.json` and the npm lockfile: MCP server SDK 2.4.0, Zod 4.6.7, and `mssql` 12.8.3 (Tedious driver). Dev packages and Node types are pinned too.
- `npm ci --no-audit --no-fund` completed successfully. npm emitted an optional `fsevents` install-scripts notice; install exited successfully.
- Docker Compose file validation passed using fictional values from `.env.example`; no image was pulled or container started.
- Host and Docker engine architecture are macOS ARM64 / `aarch64`. The official SQL Server Linux container is an x86-64 validation target; no emulation was attempted.

## Validation ledger

| Check | State | Evidence / limit |
|---|---|---|
| SpecForge Core CLI | Executed | Core v0.1.0 installed into `/tmp/specforge-core-venv` following its private source install instructions. Core checkout is read-only and outside this repo. |
| Discovery and Manifest | Passed | `specforge discover` returned `COMPLETE` with no errors/contradictions; canonical Manifest validation returned `VALID`. These results do not grant authorization. |
| SpecForge G0 | `READY` | Discovery inputs and approved decisions resolve. `authorization_granted=false`; readiness is not permission. |
| SpecForge G1 | `NEEDS_REVIEW` | Manifest, stack and decision checks pass; the approval declarations' actor authenticity is unverified. |
| SpecForge G2 | `NEEDS_REVIEW` | Acceptance catalog and digest-bound evidence pass; G1 and scope authorization remain `NEEDS_REVIEW` because authenticity/effective permission are unverified. No readiness grant is asserted. |
| SpecForge context | `READY` at checkpoint `chk-43b6413d8957` | Restore and context audit pass; handoff `hof-d510da9e9ce5` is valid and grants no operations. A final checkpoint/handoff will include this gate report. |
| Strict TypeScript build | Passed | `fnm exec --using 24.22.3 npm run build`. |
| MCP stdio startup | Passed | Official MCP client completed handshake; server startup message appeared on stderr. |
| Tool registration/discovery | Passed | MCP `tools/list` returned exactly the 20 approved tools and input schemas. This does not verify their SQL statements against SQL Server. |
| Docker Compose syntax | Passed | `docker compose --env-file .env.example config --quiet`; no image build or SQL engine execution. |
| Real SQL Server connection | Pending | Requires SQL Server 2022-compatible test instance; no mock is used as connection evidence. |
| `get_server_info` against SQL | Pending | Requires a real connection. |
| Diagnostic principal permissions/write denial | Pending | Bootstrap implementation exists; it must run against a real SQL Server test database before claiming permission enforcement. |
| Per-tool SQL execution | Not run | Tool discovery is not individual execution verification. |

## Final SQL validation dependency

The owner reclassified x86-64 as a final validation dependency. Implementation and MCP protocol checks are completed locally on macOS ARM64. Connect to an exclusively test SQL Server 2022 instance, verify effective least-privilege grants, run `get_server_info`, and confirm write denial before sprint closure or final tag/release. Until then Sprint 001 is **pending SQL validation**. G1/G2 remain `NEEDS_REVIEW`; those statuses are preserved, not reclassified. No paid machine, emulation, or complex operating-system change is in scope.

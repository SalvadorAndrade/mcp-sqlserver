# Sprint 001 authorization record

**Source:** explicit Product Owner authorization in the Codex conversation on 2026-12-01. This file preserves the declared scope for SpecForge; it is not a cryptographic signature or identity proof.

Authorized work: implement GoalSpec `MCP-SQL-MVP-001` on a new local Sprint 001 branch; update Discovery/Readiness/acceptance through SpecForge; implement the approved 20 read-only MCP tools, Docker demo, basic validation possible on this host, and bilingual portfolio documentation. The user approves one SQL instance per process, configurable database allowlist, SQL text and plans disabled by default, 24-hour default / 30-day maximum history, 20 default / 100 maximum rows, 10-second connection timeout, 30-second query timeout, pool size 5, and separate query ranking/detail tools.

The x86-64 server requirement is reclassified as final SQL validation dependency. Implementation may proceed on macOS ARM64. SQL permissions are approved conceptually as dedicated and least-privilege; the implementation must document per-query grants and must not grant broad roles (`sysadmin`, `db_owner`, `db_datareader`, `db_datawriter`) to the MCP principal.

## Owner authorization update — 2026-12-02

The Product Owner explicitly authorized keeping the repository public; removing legacy project and organizational identity references from the full local history; pushing the sanitized `codex/sprint-001-mcp-implementation` branch; setting that branch as default if needed for manual Actions; and running the standard free GitHub-hosted Ubuntu SQL validation workflow. Additional budget remains USD 0. No merge to `main`, tag, or release is authorized. This text records the conversation authorization and is not a cryptographic signature.

Checkpoint in force at authorization: `chk-e7b79b381750`; handoff: `hof-e57a2a854364`. A new Sprint 001 checkpoint supersedes these after the scope revision is persisted.

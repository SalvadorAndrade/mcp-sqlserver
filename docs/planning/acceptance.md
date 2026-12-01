# Acceptance criteria — proposed Sprint 001

These criteria cover only the requested basic validation; they are not a broad compatibility or performance test program. Each status separates local execution from SQL Server validation still pending.

| ID | Criterion | Evidence required | Current status |
|---|---|---|---|
| AC-001 | TypeScript strict build succeeds using Node.js 24 | Captured version and successful build output | Passed locally after clean `npm ci`; Node.js 24.22.3 |
| AC-002 | MCP server starts over stdio without writing logs to stdout | MCP client handshake and stderr log capture | Passed through the official MCP client stdio smoke test; startup log observed on stderr |
| AC-003 | MCP process connects to a compatible SQL Server 2022 test instance | Successful database handshake via server tool | Final validation dependency; does not block implementation |
| AC-004 | Client discovers all 20 documented tools and validated input schemas | MCP list-tools response | Passed; exact catalog of 20 tools discovered |
| AC-005 | `get_server_info` returns a structured response against a real test instance | MCP invocation output with source and timestamp | Final validation dependency; no mocks count |
| AC-006 | Diagnostic principal is non-admin and cannot modify demo data | Identity/role inspection and denied INSERT check on real SQL Server | Final validation dependency |
| AC-007 | Query Store history is distinguished from volatile plan-cache/DMV statistics | Documentation and representative structured output | Source distinction and limitations implemented/documented; representative SQL output pending real instance validation |

The x86-64 SQL Server host is a final validation dependency and does not block implementation. Until AC-003, AC-005, and AC-006 run against a compatible real SQL Server test instance, Sprint 001 remains pending validation and no final release/tag is allowed. AC-007 documentation is implemented; representative SQL output remains pending. No benchmark, broad engine-version compatibility claim, or per-tool test suite is part of this acceptance set.

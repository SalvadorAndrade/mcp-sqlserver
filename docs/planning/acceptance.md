# Acceptance criteria — proposed Sprint 001

These criteria cover only the requested basic validation; they are not a broad compatibility or performance test program. Status reflects the local checks and the bounded real SQL Server run in GitHub Actions 47143539497.

| ID | Criterion | Evidence required | Current status |
|---|---|---|---|
| AC-001 | TypeScript strict build succeeds using Node.js 24 | Captured version and successful build output | Passed locally and in GitHub Actions run 47143539497 |
| AC-002 | MCP server starts over stdio without writing logs to stdout | MCP client handshake and stderr log capture | Passed with the official MCP client over stdio in the integration run |
| AC-003 | MCP process connects to a compatible SQL Server 2022 test instance | Successful database handshake via server tool | Passed against SQL Server 2022 Developer on the Ubuntu 24.04.5 x86-64 runner |
| AC-004 | Client discovers all 20 documented tools and validated input schemas | MCP list-tools response | Passed; exact catalog of 20 tools discovered in the protocol integration run |
| AC-005 | `get_server_info` returns a structured response against a real test instance | MCP invocation output with source and timestamp | Passed; major version 16 and Developer edition assertions succeeded |
| AC-006 | Diagnostic principal is non-admin and cannot modify demo data | Identity/role inspection and denied INSERT check on real SQL Server | Passed; dedicated diagnostic login connected, and SQL Server denied the test INSERT |
| AC-007 | Query Store history is distinguished from volatile plan-cache/DMV statistics | Documentation and representative structured output | Passed; `get_query_history` returned successfully with Query Store enabled, and documentation/source distinguish persisted history from volatile counters |

SQL integration acceptance criteria passed in run [47143539497](https://github.com/SalvadorAndrade/mcp-sqlserver/actions/runs/47143539497). Docker on macOS ARM64 and individual SQL execution for the other 16 registered tools remain unverified. No benchmark, broad engine-version compatibility claim, or per-tool test suite is part of this acceptance set. Independent review is still required before any merge or publication step beyond the authorized public branch.

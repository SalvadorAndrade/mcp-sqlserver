# Acceptance criteria — proposed Sprint 001

These criteria are planned, not yet executed. Acceptance is limited to the requested basic validation; it is not a broad compatibility or performance test program.

| ID | Criterion | Evidence required | Current status |
|---|---|---|---|
| A1 | TypeScript strict build succeeds using Node.js 24 | Captured version and successful build output | Not run; implementation not authorized |
| A2 | MCP server starts over stdio without writing logs to stdout | MCP client handshake and stderr log capture | Not run |
| A3 | MCP process connects to the SQL Server demo | Successful database handshake via server tool | Not run; supported x86-64 host pending |
| A4 | Client discovers all 20 documented tools and validated input schemas | MCP list-tools response | Not run |
| A5 | `get_server_info` returns a structured response against the demo | MCP invocation output with source and timestamp | Not run |
| A6 | Diagnostic principal is non-admin and cannot modify demo data | Identity/role inspection and denied INSERT/UPDATE/DELETE/create check | Not run |
| A7 | Query Store history is distinguished from volatile plan-cache/DMV statistics | Documentation and representative structured output | Not run |

No benchmark, broad engine-version compatibility claim, or per-tool test suite is part of this acceptance set.

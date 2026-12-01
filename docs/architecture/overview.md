# Architecture overview

Sprint 001 implements one Node.js 24 process exposing fixed, reviewed, parameterized read-only SQL Server diagnostics over MCP stdio. It connects to one configured SQL Server through a bounded reusable `mssql` pool and a dedicated principal. No arbitrary SQL, writes, HTTP transport, historical collector, or auxiliary database. Real SQL execution remains pending a compatible test instance.

See [Sprint 000 Discovery & Architecture](../planning/sprints/sprint-000-discovery.md) for tool sources, data semantics, security boundaries, the proposed Docker demo, and outstanding decisions.

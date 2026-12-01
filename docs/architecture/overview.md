# Architecture overview

Sprint 000 proposal only; no application source has been implemented. The proposed MVP is one Node.js 24 process exposing fixed, reviewed, parameterized read-only SQL Server diagnostics over MCP stdio. It connects to one configured SQL Server through a bounded reusable `mssql` pool and a dedicated principal. No arbitrary SQL, writes, HTTP transport, historical collector, or auxiliary database.

See [Sprint 000 Discovery & Architecture](../planning/sprints/sprint-000-discovery.md) for tool sources, data semantics, security boundaries, the proposed Docker demo, and outstanding decisions.

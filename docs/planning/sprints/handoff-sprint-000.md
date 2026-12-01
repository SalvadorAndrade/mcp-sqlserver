# Handoff — Sprint 000

**Proyecto:** MCP SQL Server — Lightweight MVP (`MCP-SQL-MVP-001`)
**Fecha:** 2026-11-30
**Estado:** Discovery completada; Sprint 001 no autorizado.

## Resultado

- Se confirma un MVP de 20 herramientas de solo lectura, con stdio, un servidor SQL configurado y consultas fijas revisadas.
- Stack propuesto: Node 24 LTS, TypeScript strict, SDK oficial MCP v2, Zod 4, `mssql` con Tedious, Vitest mínimo, Docker Compose y SQL Server 2022 Developer para demo.
- Query Store será la fuente de historia persistida. Plan cache/DMVs se identificarán como estadísticas acumuladas y volátiles.
- Docker demo será pequeño, con inicialización aislada del usuario administrativo y credencial de diagnóstico dedicada.
- Repositorio privado; no se publicó contenido. No hay código de aplicación implementado.

## Bloqueantes

1. La máquina local es Apple Silicon ARM64. SQL Server Linux en contenedor se soporta sobre x86-64; no se cuenta todavía con un host/VM de validación sin costo.
2. Falta aceptar la matriz final de permisos del usuario dedicado, incluidos los grants de rendimiento SQL Server 2022 por ámbito.

## Pendientes de decisión

Allowlist de bases; política de exposición SQL text/planes; ventanas y límites predeterminados; confirmación de separar ranking de detalle; instancia única. Recomendaciones están en `sprint-000-discovery.md`.

## Criterios de aceptación futuros

Build Node 24; arranque stdio; conexión SQL; discovery de herramientas; invocación comprobada de `get_server_info`; prueba básica de denegación de escritura. Ninguno de esos seis checks se reporta como realizado.

## Estado SpecForge / Git

La inicialización oficial Core v0.1.0 está instalada en entorno aislado y su integridad fue comprobada. El repositorio remoto vacío se clonó como privado y se trabaja en la rama local `codex/sprint-000-discovery-architecture`. No existía historial Git, por lo que el primer `restore`/`context-audit` no pudo anclar estado a un HEAD. El catálogo de perfiles se valida, pero no contiene perfil greenfield Node MCP. No se aplicó bootstrap.

El checkpoint oficial debe crearse con `specforge checkpoint create` y verificarse con `specforge restore` / `specforge context-audit` según la CLI v0.1.0. Si las restricciones de CLI requieren un commit base, pedir autorización separada antes de cualquier commit documental. No hacer push, merge, release ni empezar Sprint 001 hasta autorización explícita.

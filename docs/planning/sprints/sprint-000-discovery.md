# Sprint 000 — Discovery & Architecture

**GoalSpec:** MCP-SQL-MVP-001
**Estado:** decisiones de Discovery resueltas para Sprint 001; la dependencia x86-64 se reclasificó como validación final. El registro histórico del checkpoint inicial se conserva sin edición.
**Presupuesto adicional:** USD 0.

## Resolución del Product Owner — 2026-12-01

- Sprint 001 quedó autorizado. El desarrollo puede realizarse en macOS ARM64; una instancia SQL Server 2022 compatible, local o remota y solo de pruebas, es dependencia de validación final.
- Se aprueba conceptualmente el principal dedicado de mínimo privilegio. La matriz de permisos efectivos por consulta está en [`docs/architecture/permissions.md`](../../architecture/permissions.md); su comprobación sobre motor real sigue pendiente.
- Se aprobaron configuración, catálogo de 20 herramientas y stack pinneado. SpecForge mantiene la distinción entre resolución declarada y gates evaluados; esta nota no concede permisos de motor ni reemplaza gates.
- No contratar VM, instalar emulación, cambiar complejamente el sistema operativo, hacer push, merge, publicación, tag o release final.

## Stack propuesto

| Componente | Propuesta | Compatibilidad / observación |
|---|---|---|
| Runtime | Node.js 24 LTS | Compatible con los paquetes seleccionados. La máquina local tiene Node 25.7.0, que no es la versión objetivo; Sprint 001 deberá usar Node 24. |
| Lenguaje | TypeScript 7.0.2, strict | Compatible con Node 24. Pin y build se comprobarán en implementación. |
| MCP | `@modelcontextprotocol/server` 2.4.0 | SDK oficial TypeScript v2 estable, paquete de servidor modular; Node >=20 y Zod 4. |
| Validación | Zod 4.6.7 | Esquemas de parámetros MCP y validación de configuración. |
| SQL Server | `mssql` 12.8.3 | Driver Tedious incluido como dependencia permitida y predeterminada. No hace falta declarar `tedious` directo sin necesidad concreta. |
| Tipos de SQL | `@types/mssql` 12.3.2 | Dependencia de desarrollo para las declaraciones del driver. |
| Pruebas mínimas | Vitest 5.1.2 | Soporta Node 24; limitar a checks de aceptación, no una suite por herramienta. |
| Transporte | MCP stdio | Logs solo por stderr para preservar el canal del protocolo. |
| Demo | SQL Server 2022 Developer + Docker Compose | Developer se limita a desarrollo/demo; el contenedor SQL Server requiere host Linux x86-64 soportado. |

Las versiones del stack se verificaron en el registry npm antes de instalarse y quedaron fijadas en `package.json` y `package-lock.json`. La instalación reproducible y build se comprobaron con Node.js 24.22.3. La versión real del host por defecto no define la versión usada en estas validaciones.

## Arquitectura propuesta

```mermaid
flowchart LR
  Client[Cliente MCP] <-->|stdio| Server[Proceso Node.js 24 / MCP]
  Server -->|pool acotado, credencial dedicada| SQL[(SQL Server 2022)]
  SQL --> DMV[DMVs / DMFs / catálogo]
  SQL --> QS[Query Store]
  SQL --> XE[system_health / deadlocks]
  Compose[Docker Compose demo] -. inicia .-> Server
  Compose -. inicia .-> SQL
```

Un único proceso MCP atenderá un servidor configurado. Cada herramienta ejecutará una consulta fija, revisada y parametrizada. No existirá herramienta de SQL arbitrario. Las bases accesibles se acotarán mediante allowlist configurada; `master` quedará excluida de inspección de datos. Identificadores de base se validarán contra esa allowlist antes de usarse en SQL.

Respuestas con forma común: `data`, `metadata` (`observedAt`, `source`, servidor/base, ventana, unidades, truncation) y `limitations` (disponibilidad, permisos faltantes, Query Store deshabilitado u otras limitaciones). No se hará fallback silencioso entre Query Store y plan cache.

## Catálogo de herramientas

| Grupo | Herramientas | Fuente primaria |
|---|---|---|
| Discovery | `get_server_info`, `list_databases`, `inspect_schema`, `get_database_health`, `get_database_size` | Propiedades del servidor y vistas de catálogo; vistas de estado de BD |
| Query Performance | `get_top_queries`, `get_query_statistics`, `get_execution_plan` | Query Store o plan cache, identificado claramente; plan existente sin ejecutar consultas |
| Historical Analysis | `get_query_history`, `compare_query_performance`, `detect_query_regressions` | Query Store y sus ventanas de runtime persistidas |
| Index Optimization | `get_missing_indexes`, `get_unused_indexes`, `get_duplicate_indexes`, `get_index_fragmentation` | DMVs y catálogo; recomendaciones únicamente |
| Diagnostics | `get_active_sessions`, `get_blocking_sessions`, `get_deadlocks`, `get_wait_statistics`, `get_resource_usage` | DMVs/DMFs y sesión `system_health` |

Se conservan 20 nombres. `get_top_queries` responde ranking; `get_query_statistics` detalle acotado de una identidad de consulta. Esto evita mezclar agregación global con consulta específica. No se modifica ningún índice ni se fuerza un plan.

## Semántica y límites

- Query Store contiene historial persistido por intervalo y puede estar deshabilitado, en solo lectura, lleno o sin datos. La herramienta reportará esa limitación explícitamente.
- Plan cache y varios contadores DMV son acumulados desde el último reset, volátiles y sujetos a expulsión/reinicio; no son historial. Wait statistics también son desde reset, no series históricas.
- `system_health` mantiene eventos de deadlock con retención finita; los eventos y SQL text pueden contener datos sensibles.
- Texto SQL y planes pueden exponer literales, nombres, datos personales o secretos. Recomendación: ocultar/truncar por defecto; habilitación explícita para obtener texto/plan, con advertencia y límites de tamaño.
- `get_unused_indexes` debe incluir tiempo desde reinicio/reset para evitar afirmar “no usado” sin contexto. Fragmentación y missing-index son señales orientativas, no instrucciones automáticas.
- Parámetros de ventana, paginación y límites tendrán máximos fijos; timeouts de consulta y tamaño de respuesta acotados.

## Permisos candidatos

El login de ejecución será dedicado, no `sa`, no `sysadmin` ni `db_owner`. La resolución aprueba conceptualmente grants de mínimo privilegio por consulta: `CONNECT SQL`, `CONNECT`, `VIEW DEFINITION`, `VIEW SERVER PERFORMANCE STATE` y `VIEW DATABASE PERFORMANCE STATE`, solo según necesidad y alcance descritos en la matriz. Los grants efectivos en SQL Server 2022 siguen pendientes; no se usa ningún rol amplio.

## Docker y arquitectura

Compose incluirá SQL Server Developer, inicialización de una base sintética pequeña con Query Store configurado `READ_WRITE`, el login de diagnóstico y el MCP. El login administrativo requerido para crear la demo será usado únicamente por una inicialización one-shot; el contenedor MCP recibe solo la credencial de diagnóstico. Puerto de SQL limitado a loopback en demo. `.env.example` tendrá valores ficticios.

La estación reporta Darwin ARM64 y Docker Linux `aarch64`. La implementación y revisión de Compose no dependen de x86-64. Microsoft publica SQL Server Linux en contenedor para x86-64; por ello la ejecución SQL local no se afirmará en ARM64 y la validación real queda para una instancia compatible de pruebas. No se contratará VM ni se instalará emulación.

## Investigación puntual

- El SDK oficial TypeScript v2 está estable y sus paquetes v2 son modulares; `@modelcontextprotocol/server` 2.4.0 declara Node >=20 y Zod 4. [Repositorio y guía oficial](https://github.com/modelcontextprotocol/typescript-sdk).
- `mcp-sqlserver` de Ninh-Duong ofrece servidor .NET y lectura/consulta/esquema. `mcp-sqlserver` de gunvertugberk ofrece un servidor TypeScript de alcance más amplio, con múltiples transportes y operaciones fuera de solo lectura. Se consultan como referencias de alcance, no como dependencias ni código base. [Ninh-Duong](https://github.com/Ninh-Duong/mcp-sqlserver), [gunvertugberk](https://github.com/gunvertugberk/mcp-sqlserver).
- SQL Server 2022 Developer es gratuito para desarrollo, prueba y demostración. [Licenciamiento Microsoft](https://download.microsoft.com/download/0/f/4/0f4c1b3c-cbc4-4495-97e4-2050543f49b3/SQL_Server_2022_Licensing_Datasheet.pdf).
- Microsoft documenta limitación Linux x86-64 del contenedor. [Instalación SQL Server Linux](https://learn.microsoft.com/en-us/sql/linux/install-upgrade/setup?view=sql-server-ver16).
- Query Store conserva planes y estadísticas por intervalo, sujeto a configuración/capacidad y a vaciado asíncrono. [Query Store](https://learn.microsoft.com/en-us/sql/relational-databases/performance/monitoring-performance-by-using-the-query-store?view=sql-server-ver16).

No se realizó benchmark ni se infieren cifras de rendimiento.

## Plan máximo de dos sprints

| Sprint | Estado | Entrega prevista |
|---|---|---|
| 000 — Discovery & Architecture | Resuelto | Alcance, stack, seguridad, decisiones de configuración, reclasificación de validación y handoff. |
| 001 — Implementation & Release preparation | Autorizado | Servidor, herramientas, Docker demo, checks proporcionales, README bilingüe e identidad visual. Sin merge, publicación, tag o release final mientras falte validación SQL y autorización explícita. |

## Criterios de aceptación de Sprint 001

1. `npm run build` pasa bajo Node 24 y TypeScript strict.
2. El proceso inicia como MCP stdio sin corromper stdout.
3. La conexión al SQL Server demo funciona.
4. Un cliente MCP descubre las 20 herramientas y recibe esquemas de entrada.
5. Se invoca `get_server_info` y se comprueba respuesta estructurada contra la demo.
6. El principal diagnóstico no es `sa`, `sysadmin` ni `db_owner`; se prueba que no puede modificar datos demo.
7. Query Store vs plan cache están distinguidos, límites/permisos se reportan, y los README no afirman validaciones no ejecutadas.

Las validaciones 1–6 aún no se han ejecutado. Las pruebas no excederán estos checks básicos.

## Decisiones pendientes antes de Sprint 001

**Resuelto por el Product Owner:** host compatible pospuesto a validación final; modelo conceptual de permisos mínimos aprobado; allowlist configurada; SQL text/planes apagados por defecto; ventana 24 h con máximo 30 días; 20 resultados por defecto y máximo 100; ranking y detalle separados; una instancia por proceso. Verificación de permisos y conexión real permanecen como validación obligatoria antes del cierre.

## Gate de SpecForge y estado

El brief original pasó validación semántica inicial sin errores estructurales ni contradicciones, pero `NEEDS_INPUT` por dos preguntas que el Product Owner resolvió posteriormente. La decisión actual se incorporó al Discovery y al perfil de readiness, sin cambiar SpecForge. Los gates se vuelven a evaluar para Sprint 001 y se reportan en el checkpoint de cierre con su estado real; la autorización del Product Owner no se presenta como `readiness_granted`.

El CLI oficial v0.1.0 guardó checkpoint y handoff localmente después de crear un commit Git base de documentación. Los artefactos se conservarán en `.specforge/context/`; no se hará push. La revisión final de contexto y su estado Git forman parte del handoff.

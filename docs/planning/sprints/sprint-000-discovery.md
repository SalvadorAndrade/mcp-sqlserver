# Sprint 000 — Discovery & Architecture

**GoalSpec:** MCP-SQL-MVP-001
**Estado:** discovery documentada; checkpoint local pendiente de crear en SpecForge; no se autoriza implementación.
**Presupuesto adicional:** USD 0.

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

Las versiones anteriores son una captura de metadatos consultada el 30-11-2026, no un lockfile. Se fijarán y comprobarán con Node 24 al autorizar Sprint 001. La máquina actual usa Node 25.7.0.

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

El login de ejecución será dedicado, no `sa`, no `sysadmin` ni `db_owner`. El alcance ideal es allowlist de bases y solo permisos de lectura requeridos. Para SQL Server 2022 se propone evaluar `VIEW SERVER PERFORMANCE STATE` para DMVs de servidor y `VIEW DATABASE PERFORMANCE STATE` por cada base objetivo. Se verificarán permisos de vistas de catálogo, Query Store y Extended Events por herramienta. No se autoriza conceder permisos hasta que el usuario acepte la matriz concreta. No se usarán escrituras ni SQL arbitrario.

## Docker y arquitectura

Compose incluirá SQL Server Developer, inicialización de una base sintética pequeña con Query Store configurado `READ_WRITE`, el login de diagnóstico y el MCP. El login administrativo requerido para crear la demo será usado únicamente por una inicialización one-shot; el contenedor MCP recibe solo la credencial de diagnóstico. Puerto de SQL limitado a loopback en demo. `.env.example` tendrá valores ficticios.

La estación reporta Darwin ARM64 y Docker Linux `aarch64`. Microsoft soporta SQL Server Linux en contenedor sobre Linux x86-64 Intel/AMD, no ARM64 ni emulación; por ello no se puede afirmar que la validación SQL local sea soportada. Se requiere una VM/host x86-64 sin costo. Ejecutar emulación queda fuera de los criterios de compatibilidad.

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
| 000 — Discovery & Architecture | Autorizado, actual | Alcance, alternativas, stack, arquitectura, gates y handoff. |
| 001 — Implementation & Release | Propuesto, no autorizado | Servidor, herramientas, Docker demo, seis checks básicos, README español/inglés, identidad visual y preparación v0.1.0. No publicar ni mergear sin autorización posterior. |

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

**Bloqueantes**

1. Identificar un host/VM x86-64 con Docker y Compose sin costo, o ajustar el criterio de conexión/validación. No se recomienda marcar emulación ARM como soporte.
2. Aceptar/revisar los grants mínimos SQL Server 2022 y la matriz permisos-herramienta antes de construir el usuario demo.

**No bloqueantes para el diseño inicial; fijar en Sprint 001**

3. Confirmar allowlist por defecto (recomendación: sí, excluir `master`).
4. Confirmar texto SQL y execution plans ocultos por defecto (recomendación: sí).
5. Fijar ventana y filas por defecto (propuesta inicial: 24 horas y máximo 20 filas; límites absolutos internos).
6. Mantener separados ranking y detalle de query (`get_top_queries` / `get_query_statistics`).
7. Confirmar una sola instancia SQL configurada por entorno (recomendación: sí).

## Gate de SpecForge y estado

El brief pasó validación semántica inicial sin errores de esquema ni contradicciones; `discover` devolvió `NEEDS_INPUT` por dos preguntas bloqueantes: host x86-64 soportado y aprobación de permisos. La generación del catálogo de bootstrap está validada, pero sus tres perfiles disponibles no incluyen un starter Node MCP greenfield. Por ello no se elige ni se aplica un perfil incompatible. No se modifica SpecForge ni se crea código de aplicación en Sprint 000.

Al cierre del sprint, generar checkpoint y handoff con el CLI oficial v0.1.0. Si el CLI no puede guardar el estado por no existir aún un commit Git base, registrar el bloqueo y solicitar autorización para hacer un commit local exclusivamente documental; no hacer push.

<p align="center"><img src="docs/brand-banner.svg" alt="MCP SQL Server — Lightweight MVP" width="100%"></p>

<p align="center">
  <a href="https://nodejs.org/"><img alt="Node.js 24" src="https://img.shields.io/badge/Node.js-24-339933?logo=nodedotjs&logoColor=white"></a>
  <a href="https://www.typescriptlang.org/"><img alt="TypeScript strict" src="https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white"></a>
  <a href="https://github.com/modelcontextprotocol/typescript-sdk"><img alt="MCP SDK v2" src="https://img.shields.io/badge/MCP-SDK%20v2-6E56CF"></a>
  <img alt="Read-only" src="https://img.shields.io/badge/access-read--only-168B77">
  <img alt="SQL validation pending" src="https://img.shields.io/badge/SQL%20validation-pending-D58B21">
</p>

# MCP SQL Server — Lightweight MVP

Servidor MCP de solo lectura para observabilidad, diagnóstico y análisis de rendimiento de Microsoft SQL Server. Usa consultas T-SQL fijas, parámetros validados, una allowlist de bases por proceso y el transporte stdio.

> Estado: implementación Sprint 001. La compilación y el protocolo MCP se validan en macOS ARM64; la conexión real a SQL Server y la comprobación de permisos quedan pendientes de una instancia SQL Server 2022 de pruebas compatible.

## Qué resuelve

- Expone metadatos, estado, espacio, sesiones, bloqueos, esperas y recursos de SQL Server a clientes MCP.
- Distingue los contadores volátiles del plan cache/DMV de los intervalos históricos guardados por Query Store.
- Presenta señales de índices y regresiones como candidatos para revisión humana.
- Mantiene SQL text y execution plans desactivados salvo habilitación explícita.

No ejecuta SQL arbitrario, DDL ni DML. No crea históricos propios ni cambia el motor.

## Arquitectura

```mermaid
flowchart LR
  A[Agente o cliente MCP] <-->|stdio| B[MCP SQL Server\nNode.js 24 · TypeScript]
  B -->|consultas fijas parametrizadas| C[(SQL Server 2022)]
  B --> D[Allowlist por proceso]
  C --> E[DMVs y catálogo]
  C --> F[Query Store, si está disponible]
```

Una instancia SQL Server por proceso MCP. El servidor conserva un pool con máximo de cinco conexiones y usa timeout de conexión de 10 s y de consulta de 30 s. La allowlist filtra las operaciones del MCP; **no es una frontera de seguridad del motor**.

## Herramientas

| Área | Herramientas | Datos / alcance |
|---|---|---|
| Discovery | `get_server_info`, `list_databases`, `inspect_schema`, `get_database_health`, `get_database_size` | `SERVERPROPERTY`, catálogos y archivos de una base allowlisted. Salud devuelve estado y metadatos; no ejecuta CHECKDB. |
| Rendimiento | `get_top_queries`, `get_query_statistics`, `get_execution_plan` | Query Store o plan cache seleccionados explícitamente. Ranking y detalle son herramientas separadas. Planes requieren habilitación expresa. |
| Histórico | `get_query_history`, `compare_query_performance`, `detect_query_regressions` | Intervalos de Query Store; ventana predeterminada 24 h, máxima 30 días. Promedios ponderados por ejecuciones; regresiones son candidatas. |
| Índices | `get_missing_indexes`, `get_unused_indexes`, `get_duplicate_indexes`, `get_index_fragmentation` | DMVs y catálogos; estadísticas volátiles y candidatos que requieren revisión. Fragmentación usa escaneo `LIMITED` y mínimo de 1.000 páginas. |
| Diagnóstico | `get_active_sessions`, `get_blocking_sessions`, `get_deadlocks`, `get_wait_statistics`, `get_resource_usage` | Instantáneas y contadores del motor; `system_health` tiene retención finita. Permisos de rendimiento del servidor pueden revelar datos de varias bases. |

Las respuestas incluyen `ok`, `data`, `metadata`, `limitations` y, cuando aplica, `error` con código y permiso requerido. El límite predeterminado es 20 resultados y el máximo 100.

## Casos de uso y prompts

- “Resume el estado de la base `PortfolioDemo` y separa hechos observados de posibles causas.”
- “Compara las métricas recientes de Query Store de la consulta 12 con el periodo anterior. Indica si hay datos suficientes.”
- “Revisa los candidatos de índices faltantes y explica qué evidencia falta antes de proponer cambios.”
- “¿Qué sesiones están bloqueadas ahora en las bases permitidas? Incluye que es una instantánea puntual.”
- “Muestra las esperas acumuladas y aclara desde cuándo podrían estar acumuladas.”

## Requisitos

- Node.js 24 para uso local.
- SQL Server para ejecutar herramientas. El contenedor oficial de SQL Server para Linux requiere x86-64; el desarrollo en macOS ARM64 sí está soportado, pero no se fuerza emulación. La validación SQL se debe hacer después en una instancia de prueba compatible, local o remota.
- Docker Compose es opcional para el demo.

## Instalación local

```bash
cp .env.example .env
# Edita .env con una instancia de prueba y credenciales propias.
fnm use 24 # o instala Node.js 24 de otra forma
npm ci
npm run build
npm start
```

El proceso MCP lee su configuración de variables de entorno y mantiene el transporte stdio en stdout. Los logs operativos van a stderr. Para comprobar solo el handshake y el catálogo sin depender de SQL:

```bash
npm run smoke:mcp
```

## Demo con Docker Compose

El ejemplo usa SQL Server 2022 Developer, la base `PortfolioDemo`, Query Store, tablas pequeñas y un usuario de diagnóstico. El inicializador usa `sa` solo durante el bootstrap; el proceso MCP recibe únicamente el usuario dedicado.

```bash
cp .env.example .env
# Cambia ambos passwords ficticios por valores locales fuertes.
docker compose build
docker compose up
```

En macOS ARM64, el servicio SQL puede fallar porque Microsoft publica esta imagen Linux para x86-64. No instales emulación para este MVP. La conexión real, `get_server_info` y la denegación de escritura se completarán luego en una instancia compatible. `docker compose down -v` elimina el volumen y los datos del demo.

## Configuración

| Variable | Valor inicial / regla |
|---|---|
| `SQL_HOST`, `SQL_PORT` | `127.0.0.1`, `1433` |
| `SQL_USER`, `SQL_PASSWORD` | Login dedicado; sin valores reales en `.env.example`. |
| `SQL_DATABASE_ALLOWLIST` | Lista separada por comas; no acepta `master`, `model`, `msdb` ni `tempdb`. |
| `SQL_ENCRYPT`, `SQL_TRUST_SERVER_CERTIFICATE` | TLS habilitado por defecto; la confianza del certificado está deshabilitada por defecto. |
| `SQL_CONNECTION_TIMEOUT_MS`, `SQL_QUERY_TIMEOUT_MS`, `SQL_POOL_MAX` | Máximo 10.000 ms, 30.000 ms y 5 conexiones. |
| `DEFAULT_RESULT_LIMIT`, `MAX_RESULT_LIMIT` | Predeterminado 20; máximo permitido 100. |
| `DEFAULT_HISTORY_HOURS`, `MAX_HISTORY_DAYS` | Predeterminado 24 h; máximo 30 días. |
| `ALLOW_SQL_TEXT`, `ALLOW_EXECUTION_PLANS` | Deshabilitados. Los planes requieren ambas variables en `true`. |

No envíes `.env` al repositorio. El `.gitignore` excluye archivos de entorno reales.

`.env.example` activa la confianza del certificado autofirmado solo para el demo local. Para un servidor con certificado válido, establece `SQL_TRUST_SERVER_CERTIFICATE=false`.

## Clientes MCP

Configura el comando local en el cliente compatible con MCP stdio, usando una ruta absoluta al proyecto y las mismas variables de entorno. Por ejemplo, un cliente basado en JSON puede iniciar `node` con `dist/src/index.js` después de `npm run build`. En Docker, el servicio `mcp` está encadenado a la finalización exitosa del inicializador.

```json
{
  "mcpServers": {
    "mcp-sqlserver": {
      "command": "node",
      "args": ["--env-file=/ruta/absoluta/mcp-sqlserver/.env", "/ruta/absoluta/mcp-sqlserver/dist/src/index.js"]
    }
  }
}
```

## Permisos SQL Server 2022

Modelo de mínimo privilegio documentado en [`docs/architecture/permissions.md`](docs/architecture/permissions.md):

- `CONNECT SQL` en el servidor y `CONNECT` solo en bases allowlisted.
- `VIEW DEFINITION` solo en cada base donde se habilite inspección de esquema y metadatos completos de índices.
- `VIEW DATABASE PERFORMANCE STATE` en bases seleccionadas para Query Store y estadísticas de índice por base.
- `VIEW SERVER PERFORMANCE STATE` solo si se necesitan DMVs del servidor, plan cache, sesiones, esperas, recursos, deadlocks o uso de índices. Puede exponer metadatos de múltiples bases.

No usar `sysadmin`, `sa`, `db_owner`, `db_datareader` ni `db_datawriter` como identidad del MCP. El usuario debe revisar las concesiones efectivas de su instancia; esta matriz no es una prueba de permisos. Una denegación se devuelve como error estructurado. El allowlist de la aplicación no restringe consultas SQL que un login pudiera ejecutar por fuera del MCP.

## Seguridad y límites

- No existe entrada para SQL arbitrario ni herramientas de escritura.
- Valores van parametrizados; nombres de bases se cotejan contra allowlist antes de interpolar identificadores.
- Textos SQL y planes pueden contener literales o información sensible y permanecen ocultos por defecto.
- Query Store puede estar apagado, vacío o tener retención distinta; la herramienta comunica disponibilidad/limitaciones y no inventa historial.
- El plan cache y las DMV son acumulativos/volátiles desde el reinicio o reset; no equivalen a histórico persistido.
- Deadlocks se leen del buffer `system_health`, que tiene retención finita.
- Herramientas de fragmentación y análisis de índices ofrecen evidencia parcial y no ejecutan recomendaciones.
- Permisos de rendimiento de servidor amplían visibilidad más allá de la allowlist MCP.

## Estado de validación

| Validación | Estado |
|---|---|
| Instalación reproducible y lockfile | `npm ci` pasó localmente y en el runner Ubuntu 24.04.5 x86-64 con Node.js 24. |
| Compilación TypeScript strict | Pasó localmente y en el workflow manual. |
| Inicio stdio y descubrimiento MCP de las 20 herramientas | Pasó con cliente MCP oficial; las 20 quedaron registradas y visibles en `tools/list`. |
| SQL Server 2022 Developer y conexión real | Pasó en GitHub Actions; `get_server_info` confirmó versión principal 16 y edición Developer. |
| Lecturas MCP ejecutadas contra SQL | Pasaron `get_server_info`, `inspect_schema`, `get_query_history` (Query Store) y `get_wait_statistics`. |
| Permisos efectivos y denegación básica de escritura | Pasó: el usuario dedicado conectó y leyó; el `INSERT` de comprobación fue denegado por SQL Server. |
| Docker Compose y limpieza de recursos | Pasaron el arranque y la inicialización; el workflow eliminó contenedor, volumen y red al terminar. |
| Docker SQL Server en este Mac ARM64 | No validado; la prueba real se hizo en runner x86-64. |
| Workflow manual de integración SQL | Pasó en Ubuntu 24.04.5 x86-64; [ejecución 47143539497](https://github.com/SalvadorAndrade/mcp-sqlserver/actions/runs/47143539497). |

La ejecución verificó SQL para cuatro herramientas representativas. El registro de las otras 16 herramientas fue comprobado, pero su ejecución individual contra SQL queda sin verificar. No hay benchmarks publicados.

La prueba se ejecutó mediante `workflow_dispatch` en un runner estándar gratuito de GitHub Actions. Generó credenciales demostrativas por ejecución, las enmascaró en los logs y completó la limpieza de recursos temporales. La validación no cubre Docker sobre macOS ARM64 ni constituye una suite por herramienta.

## Desarrollo

```bash
npm ci
npm run build
npm run smoke:mcp
```

Las validaciones se mantienen deliberadamente pequeñas; no incluyen suite por herramienta, pruebas de estrés ni benchmarks.

## Autoría

**Salvador Martínez Andrade** · Proyecto de referencia independiente para futuros servidores MCP de bases de datos.

## Roadmap breve

1. Ejecutar conexión, lectura básica y denegación de escritura en SQL Server 2022 compatible.
2. Revisar resultados/permisos reales y cerrar Sprint 001.
3. Preparar `v0.1.0` solo cuando los gates obligatorios estén validados.

Versión de paquete declarada: `0.1.0` (preparación local; no es un release publicado).

import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod/v4';
import sql from 'mssql';
import type { AppConfig } from './config.js';
import { AppAccessError, clampLimit, historyWindow, validateDatabase } from './config.js';
import { databaseParameters, query } from './db.js';
import { mapToolError, success, toolResult, unavailable } from './results.js';

const databaseSchema = z.string().min(1).max(128).regex(/^[A-Za-z0-9_#$@-]+$/);
const limitSchema = z.number().int().min(1).max(100).optional();
const hoursSchema = z.number().int().min(1).max(720).optional();
type ToolInput = z.ZodRawShape;
type ToolHandler<T extends ToolInput> = (input: z.infer<z.ZodObject<T>>) => Promise<ReturnType<typeof success> | ReturnType<typeof unavailable>>;

function register<T extends ToolInput>(server: McpServer, name: string, description: string, schema: z.ZodObject<T>, source: string, permission: string | undefined, handler: ToolHandler<T>, databaseFromInput?: (input: z.infer<z.ZodObject<T>>) => string | undefined): void {
  // The v2 declarations and the Zod v4 subpath can resolve to distinct declaration identities under NodeNext.
  // Runtime protocol validation still uses the Zod v4 object passed below.
  const registerTool = server.registerTool.bind(server) as (...args: unknown[]) => unknown;
  registerTool(name, { description, inputSchema: schema }, async (rawInput: unknown) => {
    const input = rawInput as z.infer<z.ZodObject<T>>;
    const databaseName = databaseFromInput?.(input);
    try {
      return toolResult(await handler(input));
    } catch (error) {
      return toolResult(mapToolError(error, source, databaseName, permission));
    }
  });
}

function dbRef(name: string, config: AppConfig): string {
  return validateDatabase(name, config);
}

async function assertQueryStore(config: AppConfig, databaseName: string, db: string): Promise<void> {
  const rows = await query(config, `SELECT actual_state_desc FROM ${db}.sys.database_query_store_options`);
  const state = rows[0]?.actual_state_desc;
  if (!state || !['READ_WRITE', 'READ_ONLY', 'READ_CAPTURE_SECONDARY'].includes(String(state))) {
    throw new AppAccessError('QUERY_STORE_UNAVAILABLE', `Query Store is not available for read queries in ${databaseName} (state: ${String(state ?? 'not present')}).`);
  }
}

function limit(config: AppConfig, value?: number): number {
  return clampLimit(value, config);
}

export function registerTools(server: McpServer, config: AppConfig): void {
  register(server, 'get_server_info', 'Return SQL Server product metadata for the connected instance.', z.object({}), 'server_metadata', undefined, async () => {
    const rows = await query(config, `
      SELECT
        CONVERT(nvarchar(128), SERVERPROPERTY('ServerName')) AS server_name,
        CONVERT(nvarchar(128), SERVERPROPERTY('ProductVersion')) AS product_version,
        CONVERT(nvarchar(128), SERVERPROPERTY('ProductLevel')) AS product_level,
        CONVERT(nvarchar(128), SERVERPROPERTY('Edition')) AS edition,
        CONVERT(int, SERVERPROPERTY('EngineEdition')) AS engine_edition,
        CONVERT(int, SERVERPROPERTY('ProductMajorVersion')) AS product_major_version,
        CONVERT(nvarchar(128), SERVERPROPERTY('Collation')) AS server_collation,
        CONVERT(nvarchar(128), SERVERPROPERTY('IsHadrEnabled')) AS hadr_enabled
    `);
    return success(rows[0] ?? {}, 'SERVERPROPERTY');
  });

  register(server, 'list_databases', 'List database metadata filtered to the configured MCP allowlist.', z.object({}), 'sys.databases', undefined, async () => {
    const dbp = databaseParameters(config.databaseAllowlist);
    const rows = await query(config, `
      SELECT name, state_desc, recovery_model_desc, compatibility_level, create_date
      FROM sys.databases
      WHERE name IN (${dbp.sql})
      ORDER BY name
    `, dbp.parameters);
    return success(rows, 'sys.databases', { rowCount: rows.length });
  });

  const inspectSchema = z.object({ databaseName: databaseSchema, schemaName: z.string().max(128).optional(), objectName: z.string().max(128).optional(), limit: limitSchema });
  register(server, 'inspect_schema', 'Inspect table, column, key, and index metadata for one allowlisted database.', inspectSchema, 'catalog_views', 'VIEW DEFINITION (database)', async (input) => {
    const db = dbRef(input.databaseName, config);
    const rows = await query(config, `
      SELECT TOP (@limit)
        s.name AS schema_name, t.name AS table_name, c.column_id, c.name AS column_name,
        ty.name AS data_type, c.max_length, c.precision, c.scale, c.is_nullable,
        c.is_identity, c.is_computed, ix.name AS index_name, ix.is_primary_key, ix.is_unique
      FROM ${db}.sys.tables AS t
      JOIN ${db}.sys.schemas AS s ON s.schema_id = t.schema_id
      JOIN ${db}.sys.columns AS c ON c.object_id = t.object_id
      JOIN ${db}.sys.types AS ty ON ty.user_type_id = c.user_type_id
      LEFT JOIN ${db}.sys.index_columns AS ixc ON ixc.object_id = c.object_id AND ixc.column_id = c.column_id
      LEFT JOIN ${db}.sys.indexes AS ix ON ix.object_id = ixc.object_id AND ix.index_id = ixc.index_id
      WHERE t.is_ms_shipped = 0
        AND (@schemaName IS NULL OR s.name = @schemaName)
        AND (@objectName IS NULL OR t.name = @objectName)
      ORDER BY s.name, t.name, c.column_id
    `, { limit: { type: sql.Int, value: limit(config, input.limit) }, schemaName: { type: sql.NVarChar(128), value: input.schemaName ?? null }, objectName: { type: sql.NVarChar(128), value: input.objectName ?? null } });
    return success(rows, 'catalog_views', { database: input.databaseName, rowCount: rows.length, truncated: rows.length === limit(config, input.limit) });
  }, (input) => input.databaseName);

  const databaseInput = z.object({ databaseName: databaseSchema });
  register(server, 'get_database_health', 'Return state and recovery metadata for one allowlisted database; this is not a consistency check.', databaseInput, 'sys.databases', undefined, async (input) => {
    dbRef(input.databaseName, config);
    const rows = await query(config, `
      SELECT name, state_desc, user_access_desc, recovery_model_desc, is_read_only,
             is_auto_close_on, is_auto_shrink_on, page_verify_option_desc,
             containment_desc, compatibility_level
      FROM sys.databases WHERE name = @databaseName
    `, { databaseName: { type: sql.NVarChar(128), value: input.databaseName } });
    if (rows.length === 0) return unavailable('DATABASE_NOT_VISIBLE', 'Database is unavailable or metadata visibility is restricted.', 'sys.databases', undefined, input.databaseName);
    return success(rows[0], 'sys.databases', { database: input.databaseName });
  }, (input) => input.databaseName);

  register(server, 'get_database_size', 'Return allocated data and log file sizes for one allowlisted database.', databaseInput, 'sys.database_files', undefined, async (input) => {
    const db = dbRef(input.databaseName, config);
    const rows = await query(config, `
      SELECT type_desc, COUNT_BIG(*) AS file_count,
             SUM(CONVERT(bigint, size)) * 8 AS allocated_kb,
             SUM(CONVERT(bigint, size)) * 8 / 1024.0 AS allocated_mb
      FROM ${db}.sys.database_files
      GROUP BY type_desc ORDER BY type_desc
    `);
    return success(rows, 'sys.database_files', { database: input.databaseName, units: { allocated_kb: 'KiB', allocated_mb: 'MiB' }, rowCount: rows.length });
  }, (input) => input.databaseName);

  const topQueries = z.object({ databaseName: databaseSchema, source: z.enum(['query_store', 'plan_cache']).default('query_store'), windowHours: hoursSchema, limit: limitSchema, orderBy: z.enum(['total_cpu', 'total_duration', 'execution_count']).default('total_cpu') });
  register(server, 'get_top_queries', 'Rank queries by CPU, duration, or execution count from an explicitly selected source.', topQueries, 'query_performance', 'VIEW DATABASE PERFORMANCE STATE (Query Store) or VIEW SERVER PERFORMANCE STATE (plan cache)', async (input) => {
    const db = dbRef(input.databaseName, config);
    const window = historyWindow(input.windowHours, config);
    const max = limit(config, input.limit);
    const order = { total_cpu: 'total_cpu_us DESC', total_duration: 'total_duration_us DESC', execution_count: 'execution_count DESC' }[input.orderBy];
    const optionalText = config.allowSqlText ? ', LEFT(qt.query_sql_text, 2000) AS query_text' : '';
    let rows: Record<string, unknown>[];
    if (input.source === 'query_store') {
      await assertQueryStore(config, input.databaseName, db);
      rows = await query(config, `
        SELECT TOP (@limit) q.query_id, CONVERT(varchar(18),q.query_hash,1) AS query_hash,
          SUM(CONVERT(decimal(38,0), rs.count_executions)) AS execution_count,
          SUM(CONVERT(decimal(38,2), rs.avg_cpu_time) * rs.count_executions) AS total_cpu_us,
          SUM(CONVERT(decimal(38,2), rs.avg_duration) * rs.count_executions) AS total_duration_us,
          SUM(CONVERT(decimal(38,2), rs.avg_logical_io_reads) * rs.count_executions) AS total_logical_reads,
          SUM(CONVERT(decimal(38,2), rs.avg_cpu_time) * rs.count_executions) / NULLIF(SUM(rs.count_executions), 0) AS avg_cpu_us,
          SUM(CONVERT(decimal(38,2), rs.avg_duration) * rs.count_executions) / NULLIF(SUM(rs.count_executions), 0) AS avg_duration_us
          ${optionalText}
        FROM ${db}.sys.query_store_query AS q
        JOIN ${db}.sys.query_store_plan AS p ON p.query_id = q.query_id
        JOIN ${db}.sys.query_store_runtime_stats AS rs ON rs.plan_id = p.plan_id
        JOIN ${db}.sys.query_store_runtime_stats_interval AS rsi ON rsi.runtime_stats_interval_id = rs.runtime_stats_interval_id
        LEFT JOIN ${db}.sys.query_store_query_text AS qt ON qt.query_text_id = q.query_text_id
        WHERE rsi.start_time >= @fromTime AND rsi.start_time <= @toTime
        GROUP BY q.query_id, q.query_hash ${config.allowSqlText ? ', qt.query_sql_text' : ''}
        ORDER BY ${order}
      `, { limit: { type: sql.Int, value: max }, fromTime: { type: sql.DateTime2, value: window.from }, toTime: { type: sql.DateTime2, value: window.to } });
    } else {
      rows = await query(config, `
        SELECT TOP (@limit) CONVERT(varchar(18),qs.query_hash,1) AS query_hash,
          SUM(qs.execution_count) AS execution_count,
          SUM(CONVERT(decimal(38,0), qs.total_worker_time)) AS total_cpu_us,
          SUM(CONVERT(decimal(38,0), qs.total_elapsed_time)) AS total_duration_us,
          SUM(CONVERT(decimal(38,0), qs.total_logical_reads)) AS total_logical_reads,
          SUM(CONVERT(decimal(38,2), qs.total_worker_time)) / NULLIF(SUM(qs.execution_count),0) AS avg_cpu_us,
          SUM(CONVERT(decimal(38,2), qs.total_elapsed_time)) / NULLIF(SUM(qs.execution_count),0) AS avg_duration_us
          ${config.allowSqlText ? ', LEFT(st.text, 2000) AS query_text' : ''}
        FROM sys.dm_exec_query_stats AS qs
        CROSS APPLY sys.dm_exec_sql_text(qs.sql_handle) AS st
        WHERE st.dbid = DB_ID(@databaseName)
        GROUP BY qs.query_hash ${config.allowSqlText ? ', st.text' : ''}
        ORDER BY ${order}
      `, { limit: { type: sql.Int, value: max }, databaseName: { type: sql.NVarChar(128), value: input.databaseName } });
    }
    const data = rows;
    const limitations = input.source === 'plan_cache' ? [{ code: 'VOLATILE_CUMULATIVE_SOURCE', message: 'Plan-cache statistics are cumulative since cache/reset and are not persisted history.' }] : [{ code: 'QUERY_STORE_INTERVAL_BOUNDARIES', message: 'Query Store stores interval aggregates; the requested window is approximated by including intervals whose start time falls inside it.' }];
    if (input.source === 'plan_cache') limitations.push({ code: 'QUERY_STORE_WINDOW_NOT_APPLIED', message: 'The requested history window does not apply to cumulative plan-cache counters.' });
    if (!config.allowSqlText) limitations.push({ code: 'SQL_TEXT_DISABLED', message: 'SQL text is hidden; enable ALLOW_SQL_TEXT explicitly to expose bounded text.' });
    return success(data, input.source, { database: input.databaseName, ...(input.source === 'query_store' ? { window: { from: window.from.toISOString(), to: window.to.toISOString(), hours: window.hours } } : {}), units: { total_cpu_us: 'microseconds', total_duration_us: 'microseconds', total_logical_reads: '8-KiB pages' }, rowCount: data.length, truncated: data.length === max }, limitations);
  }, (input) => input.databaseName);

  const queryStatistics = z.object({ databaseName: databaseSchema, source: z.enum(['query_store', 'plan_cache']).default('query_store'), queryId: z.number().int().positive().optional(), queryHash: z.string().regex(/^[0-9a-fA-F]{16}$/).optional(), windowHours: hoursSchema });
  register(server, 'get_query_statistics', 'Return focused statistics for one query ID (Query Store) or query hash (plan cache).', queryStatistics, 'query_statistics', 'VIEW DATABASE PERFORMANCE STATE (Query Store) or VIEW SERVER PERFORMANCE STATE (plan cache)', async (input) => {
    const db = dbRef(input.databaseName, config);
    const window = historyWindow(input.windowHours, config);
    if (input.source === 'query_store') {
      if (input.queryId === undefined) return unavailable('INVALID_INPUT', 'queryId is required when source=query_store.', input.source, undefined, input.databaseName);
      await assertQueryStore(config, input.databaseName, db);
      const rows = await query(config, `
      SELECT q.query_id, CONVERT(varchar(18),q.query_hash,1) AS query_hash, COUNT(DISTINCT p.plan_id) AS plan_count,
          SUM(rs.count_executions) AS execution_count,
          SUM(CONVERT(decimal(38,2), rs.avg_cpu_time) * rs.count_executions) / NULLIF(SUM(rs.count_executions),0) AS weighted_avg_cpu_us,
          SUM(CONVERT(decimal(38,2), rs.avg_duration) * rs.count_executions) / NULLIF(SUM(rs.count_executions),0) AS weighted_avg_duration_us,
          MAX(rs.last_execution_time) AS last_execution_time
          ${config.allowSqlText ? ', LEFT(qt.query_sql_text, 2000) AS query_text' : ''}
        FROM ${db}.sys.query_store_query q
        JOIN ${db}.sys.query_store_plan p ON p.query_id = q.query_id
        LEFT JOIN ${db}.sys.query_store_runtime_stats rs ON rs.plan_id = p.plan_id
        LEFT JOIN ${db}.sys.query_store_runtime_stats_interval rsi ON rsi.runtime_stats_interval_id = rs.runtime_stats_interval_id
        LEFT JOIN ${db}.sys.query_store_query_text qt ON qt.query_text_id = q.query_text_id
        WHERE q.query_id = @queryId AND rsi.start_time >= @fromTime AND rsi.start_time <= @toTime
        GROUP BY q.query_id, q.query_hash ${config.allowSqlText ? ', qt.query_sql_text' : ''}
      `, { queryId: { type: sql.BigInt, value: input.queryId }, fromTime: { type: sql.DateTime2, value: window.from }, toTime: { type: sql.DateTime2, value: window.to } });
      if (!config.allowSqlText) return success(rows, input.source, { database: input.databaseName, window: { from: window.from.toISOString(), to: window.to.toISOString(), hours: window.hours }, rowCount: rows.length }, [{ code: 'SQL_TEXT_DISABLED', message: 'SQL text is hidden by default.' }]);
      return success(rows, input.source, { database: input.databaseName, window: { from: window.from.toISOString(), to: window.to.toISOString(), hours: window.hours }, rowCount: rows.length });
    }
    if (!input.queryHash) return unavailable('INVALID_INPUT', 'queryHash is required when source=plan_cache.', input.source, undefined, input.databaseName);
    const rows = await query(config, `
      SELECT CONVERT(varchar(18),qs.query_hash,1) AS query_hash, SUM(qs.execution_count) AS execution_count,
        SUM(CONVERT(decimal(38,2),qs.total_worker_time))/NULLIF(SUM(qs.execution_count),0) AS weighted_avg_cpu_us,
        SUM(CONVERT(decimal(38,2),qs.total_elapsed_time))/NULLIF(SUM(qs.execution_count),0) AS weighted_avg_duration_us,
        MAX(qs.last_execution_time) AS last_execution_time
        ${config.allowSqlText ? ', LEFT(st.text,2000) AS query_text' : ''}
      FROM sys.dm_exec_query_stats qs
      CROSS APPLY sys.dm_exec_sql_text(qs.sql_handle) st
      WHERE qs.query_hash = @queryHash AND st.dbid = DB_ID(@databaseName)
      GROUP BY qs.query_hash ${config.allowSqlText ? ',st.text' : ''}
    `, { queryHash: { type: sql.VarBinary(8), value: Buffer.from(input.queryHash, 'hex') }, databaseName: { type: sql.NVarChar(128), value: input.databaseName } });
    return success(rows, input.source, { database: input.databaseName, rowCount: rows.length }, [{ code: 'VOLATILE_CUMULATIVE_SOURCE', message: 'Plan-cache counters are volatile and cumulative since cache/reset.' }, { code: 'QUERY_STORE_WINDOW_NOT_APPLIED', message: 'The requested history window does not apply to plan-cache counters.' }, ...(!config.allowSqlText ? [{ code: 'SQL_TEXT_DISABLED', message: 'SQL text is hidden by default.' }] : [])]);
  }, (input) => input.databaseName);

  const executionPlan = z.object({ databaseName: databaseSchema, planId: z.number().int().positive() });
  register(server, 'get_execution_plan', 'Return an existing Query Store plan; never compiles or executes the query.', executionPlan, 'query_store_plan', 'VIEW DATABASE PERFORMANCE STATE (database)', async (input) => {
    const db = dbRef(input.databaseName, config);
    if (!config.allowExecutionPlans || !config.allowSqlText) return unavailable('FEATURE_DISABLED', 'Execution plans are disabled unless both ALLOW_EXECUTION_PLANS and ALLOW_SQL_TEXT are explicitly true.', 'query_store_plan', undefined, input.databaseName);
    await assertQueryStore(config, input.databaseName, db);
    const rows = await query(config, `
      SELECT p.plan_id, p.query_id, p.engine_version, p.compatibility_level, p.last_execution_time,
             LEFT(p.query_plan, 250000) AS query_plan
      FROM ${db}.sys.query_store_plan p WHERE p.plan_id = @planId
    `, { planId: { type: sql.BigInt, value: input.planId } });
    return success(rows, 'query_store_plan', { database: input.databaseName, rowCount: rows.length, truncated: rows.some((row) => typeof row.query_plan === 'string' && row.query_plan.length >= 250000) }, [{ code: 'SENSITIVE_PLAN_CONTENT', message: 'Plan XML may contain query text and literals; output is bounded and explicitly opted in.' }]);
  }, (input) => input.databaseName);

  const queryHistory = z.object({ databaseName: databaseSchema, queryId: z.number().int().positive(), windowHours: hoursSchema, limit: limitSchema });
  register(server, 'get_query_history', 'Return per-interval persisted Query Store runtime history for one query ID.', queryHistory, 'query_store', 'VIEW DATABASE PERFORMANCE STATE (database)', async (input) => {
    const db = dbRef(input.databaseName, config);
    const window = historyWindow(input.windowHours, config);
    await assertQueryStore(config, input.databaseName, db);
    const rows = await query(config, `
      SELECT TOP (@limit) q.query_id, CONVERT(varchar(18),q.query_hash,1) AS query_hash, rsi.start_time, rsi.end_time,
        SUM(rs.count_executions) AS execution_count,
        SUM(CONVERT(decimal(38,2),rs.avg_duration)*rs.count_executions)/NULLIF(SUM(rs.count_executions),0) AS weighted_avg_duration_us,
        SUM(CONVERT(decimal(38,2),rs.avg_cpu_time)*rs.count_executions)/NULLIF(SUM(rs.count_executions),0) AS weighted_avg_cpu_us,
        SUM(CONVERT(decimal(38,2),rs.avg_logical_io_reads)*rs.count_executions)/NULLIF(SUM(rs.count_executions),0) AS weighted_avg_logical_reads
        ${config.allowSqlText ? ', LEFT(qt.query_sql_text,2000) AS query_text' : ''}
      FROM ${db}.sys.query_store_query q
      JOIN ${db}.sys.query_store_plan p ON p.query_id=q.query_id
      JOIN ${db}.sys.query_store_runtime_stats rs ON rs.plan_id=p.plan_id
      JOIN ${db}.sys.query_store_runtime_stats_interval rsi ON rsi.runtime_stats_interval_id=rs.runtime_stats_interval_id
      LEFT JOIN ${db}.sys.query_store_query_text qt ON qt.query_text_id=q.query_text_id
      WHERE q.query_id=@queryId AND rsi.start_time >= @fromTime AND rsi.start_time <= @toTime
      GROUP BY q.query_id,q.query_hash,rsi.start_time,rsi.end_time ${config.allowSqlText ? ',qt.query_sql_text' : ''}
      ORDER BY rsi.start_time DESC
    `, { limit: { type: sql.Int, value: limit(config, input.limit) }, queryId: { type: sql.BigInt, value: input.queryId }, fromTime: { type: sql.DateTime2, value: window.from }, toTime: { type: sql.DateTime2, value: window.to } });
    return success(rows, 'query_store', { database: input.databaseName, window: { from: window.from.toISOString(), to: window.to.toISOString(), hours: window.hours }, rowCount: rows.length, truncated: rows.length === limit(config, input.limit) }, [{ code: 'QUERY_STORE_INTERVAL_BOUNDARIES', message: 'Query Store aggregates metrics by configured interval; results are interval-aligned, not exact to the requested timestamps.' }, ...(!config.allowSqlText ? [{ code: 'SQL_TEXT_DISABLED', message: 'SQL text is hidden by default.' }] : [])]);
  }, (input) => input.databaseName);

  const compare = z.object({ databaseName: databaseSchema, queryId: z.number().int().positive(), windowHours: z.number().int().min(2).max(720).optional() });
  register(server, 'compare_query_performance', 'Compare weighted Query Store averages in the older and newer halves of a bounded time window.', compare, 'query_store', 'VIEW DATABASE PERFORMANCE STATE (database)', async (input) => {
    const db = dbRef(input.databaseName, config);
    const window = historyWindow(input.windowHours, config);
    await assertQueryStore(config, input.databaseName, db);
    const midpoint = new Date((window.from.getTime() + window.to.getTime()) / 2);
    const rows = await query(config, `
      SELECT CASE WHEN rsi.start_time < @midpoint THEN 'baseline' ELSE 'recent' END AS period,
        SUM(rs.count_executions) AS execution_count,
        SUM(CONVERT(decimal(38,2),rs.avg_duration)*rs.count_executions)/NULLIF(SUM(rs.count_executions),0) AS weighted_avg_duration_us,
        SUM(CONVERT(decimal(38,2),rs.avg_cpu_time)*rs.count_executions)/NULLIF(SUM(rs.count_executions),0) AS weighted_avg_cpu_us,
        SUM(CONVERT(decimal(38,2),rs.avg_logical_io_reads)*rs.count_executions)/NULLIF(SUM(rs.count_executions),0) AS weighted_avg_logical_reads
      FROM ${db}.sys.query_store_query q
      JOIN ${db}.sys.query_store_plan p ON p.query_id=q.query_id
      JOIN ${db}.sys.query_store_runtime_stats rs ON rs.plan_id=p.plan_id
      JOIN ${db}.sys.query_store_runtime_stats_interval rsi ON rsi.runtime_stats_interval_id=rs.runtime_stats_interval_id
      WHERE q.query_id=@queryId AND rsi.start_time >= @fromTime AND rsi.start_time <= @toTime
      GROUP BY CASE WHEN rsi.start_time < @midpoint THEN 'baseline' ELSE 'recent' END
    `, { queryId: { type: sql.BigInt, value: input.queryId }, midpoint: { type: sql.DateTime2, value: midpoint }, fromTime: { type: sql.DateTime2, value: window.from }, toTime: { type: sql.DateTime2, value: window.to } });
    return success(rows, 'query_store', { database: input.databaseName, window: { from: window.from.toISOString(), to: window.to.toISOString(), hours: window.hours }, rowCount: rows.length, units: { weighted_avg_duration_us: 'microseconds', weighted_avg_cpu_us: 'microseconds', weighted_avg_logical_reads: '8-KiB pages' } }, [{ code: 'QUERY_STORE_INTERVAL_BOUNDARIES', message: 'Query Store aggregates metrics by configured interval; results are interval-aligned, not exact to the requested timestamps.' }, ...(rows.length < 2 ? [{ code: 'INSUFFICIENT_PERIOD_DATA', message: 'Both periods need Query Store intervals before comparison is meaningful.' }] : [])]);
  }, (input) => input.databaseName);

  const regressions = z.object({ databaseName: databaseSchema, windowHours: z.number().int().min(2).max(720).optional(), limit: limitSchema });
  register(server, 'detect_query_regressions', 'List candidates for human review when weighted Query Store duration rose in the recent half of the window.', regressions, 'query_store', 'VIEW DATABASE PERFORMANCE STATE (database)', async (input) => {
    const db = dbRef(input.databaseName, config);
    const window = historyWindow(input.windowHours, config);
    await assertQueryStore(config, input.databaseName, db);
    const midpoint = new Date((window.from.getTime() + window.to.getTime()) / 2);
    const rows = await query(config, `
      WITH periods AS (
        SELECT q.query_id,CONVERT(varchar(18),q.query_hash,1) AS query_hash,
          CASE WHEN rsi.start_time < @midpoint THEN 0 ELSE 1 END AS is_recent,
          SUM(rs.count_executions) AS execution_count,
          SUM(CONVERT(decimal(38,2),rs.avg_duration)*rs.count_executions)/NULLIF(SUM(rs.count_executions),0) AS avg_duration_us
        FROM ${db}.sys.query_store_query q
        JOIN ${db}.sys.query_store_plan p ON p.query_id=q.query_id
        JOIN ${db}.sys.query_store_runtime_stats rs ON rs.plan_id=p.plan_id
        JOIN ${db}.sys.query_store_runtime_stats_interval rsi ON rsi.runtime_stats_interval_id=rs.runtime_stats_interval_id
        WHERE rsi.start_time >= @fromTime AND rsi.start_time <= @toTime
        GROUP BY q.query_id,q.query_hash,CASE WHEN rsi.start_time < @midpoint THEN 0 ELSE 1 END
      ), paired AS (
        SELECT query_id,query_hash,
          MAX(CASE WHEN is_recent=0 THEN execution_count END) AS baseline_executions,
          MAX(CASE WHEN is_recent=1 THEN execution_count END) AS recent_executions,
          MAX(CASE WHEN is_recent=0 THEN avg_duration_us END) AS baseline_avg_duration_us,
          MAX(CASE WHEN is_recent=1 THEN avg_duration_us END) AS recent_avg_duration_us
        FROM periods GROUP BY query_id,query_hash
      )
      SELECT TOP (@limit) query_id,query_hash,baseline_executions,recent_executions,
        baseline_avg_duration_us,recent_avg_duration_us,
        recent_avg_duration_us/NULLIF(baseline_avg_duration_us,0) AS duration_ratio
      FROM paired
      WHERE baseline_executions >= 5 AND recent_executions >= 5
        AND baseline_avg_duration_us > 0 AND recent_avg_duration_us >= baseline_avg_duration_us * 1.5
      ORDER BY duration_ratio DESC
    `, { limit: { type: sql.Int, value: limit(config, input.limit) }, midpoint: { type: sql.DateTime2, value: midpoint }, fromTime: { type: sql.DateTime2, value: window.from }, toTime: { type: sql.DateTime2, value: window.to } });
    return success(rows, 'query_store', { database: input.databaseName, window: { from: window.from.toISOString(), to: window.to.toISOString(), hours: window.hours }, rowCount: rows.length }, [{ code: 'QUERY_STORE_INTERVAL_BOUNDARIES', message: 'Query Store aggregates metrics by configured interval; comparisons are interval-aligned, not exact to the requested timestamps.' }, { code: 'REVIEW_CANDIDATES_ONLY', message: 'Candidates require human review; small sample windows, workload changes, plan mix, and Query Store capture gaps can create false positives.' }]);
  }, (input) => input.databaseName);

  register(server, 'get_missing_indexes', 'Return bounded missing-index DMV candidates for an allowlisted database; no DDL is emitted.', databaseInput.extend({ limit: limitSchema }), 'missing_index_dmvs', 'VIEW SERVER PERFORMANCE STATE', async (input) => {
    dbRef(input.databaseName, config);
    const rows = await query(config, `
      SELECT TOP (@limit) migs.group_handle, mid.index_handle, mid.database_id,
        mid.[statement] AS table_name, mid.equality_columns, mid.inequality_columns, mid.included_columns,
        migs.unique_compiles, migs.user_seeks, migs.user_scans, migs.avg_total_user_cost,
        migs.avg_user_impact, migs.last_user_seek,
        migs.avg_total_user_cost * (migs.avg_user_impact / 100.0) * (migs.user_seeks + migs.user_scans) AS estimated_improvement_score
      FROM sys.dm_db_missing_index_group_stats migs
      JOIN sys.dm_db_missing_index_groups mig ON mig.index_group_handle=migs.group_handle
      JOIN sys.dm_db_missing_index_details mid ON mid.index_handle=mig.index_handle
      WHERE mid.database_id=DB_ID(@databaseName)
      ORDER BY estimated_improvement_score DESC
    `, { limit: { type: sql.Int, value: limit(config, input.limit) }, databaseName: { type: sql.NVarChar(128), value: input.databaseName } });
    return success(rows, 'missing_index_dmvs', { database: input.databaseName, rowCount: rows.length }, [{ code: 'REVIEW_CANDIDATES_ONLY', message: 'Missing-index DMVs are volatile and workload-dependent; validate benefit, write cost, and overlap before any index change.' }]);
  }, (input) => input.databaseName);

  register(server, 'get_unused_indexes', 'Identify indexes with zero recorded user reads since the latest engine start as review candidates.', databaseInput.extend({ limit: limitSchema }), 'sys.dm_db_index_usage_stats', 'VIEW SERVER PERFORMANCE STATE + VIEW DEFINITION (database)', async (input) => {
    const db = dbRef(input.databaseName, config);
    const rows = await query(config, `
      SELECT TOP (@limit) s.name AS schema_name,t.name AS table_name,i.name AS index_name,i.index_id,
        COALESCE(u.user_seeks,0) AS user_seeks,COALESCE(u.user_scans,0) AS user_scans,
        COALESCE(u.user_lookups,0) AS user_lookups,COALESCE(u.user_updates,0) AS user_updates,
        osi.sqlserver_start_time AS stats_since
      FROM ${db}.sys.indexes i
      JOIN ${db}.sys.tables t ON t.object_id=i.object_id
      JOIN ${db}.sys.schemas s ON s.schema_id=t.schema_id
      CROSS JOIN sys.dm_os_sys_info osi
      LEFT JOIN sys.dm_db_index_usage_stats u ON u.database_id=DB_ID(@databaseName) AND u.object_id=i.object_id AND u.index_id=i.index_id
      WHERE i.index_id > 0 AND i.is_hypothetical=0 AND t.is_ms_shipped=0
        AND COALESCE(u.user_seeks,0)+COALESCE(u.user_scans,0)+COALESCE(u.user_lookups,0)=0
      ORDER BY COALESCE(u.user_updates,0) DESC
    `, { limit: { type: sql.Int, value: limit(config, input.limit) }, databaseName: { type: sql.NVarChar(128), value: input.databaseName } });
    return success(rows, 'sys.dm_db_index_usage_stats', { database: input.databaseName, rowCount: rows.length }, [{ code: 'REVIEW_CANDIDATES_ONLY', message: 'Counters reset at engine start and usage may be workload/season dependent; zero recorded reads is not proof an index is unnecessary.' }]);
  }, (input) => input.databaseName);

  register(server, 'get_duplicate_indexes', 'Find exact duplicate rowstore index definitions by ordered key and included columns.', databaseInput.extend({ limit: limitSchema }), 'catalog_views', 'VIEW DEFINITION (database)', async (input) => {
    const db = dbRef(input.databaseName, config);
    const rows = await query(config, `
      WITH signatures AS (
        SELECT i.object_id,i.index_id,i.name,i.is_unique,i.type_desc,
          STRING_AGG(CASE WHEN ic.is_included_column=0 THEN CONCAT(ic.key_ordinal,':',c.name,':',ic.is_descending_key) END,'|') WITHIN GROUP (ORDER BY ic.key_ordinal) AS key_signature,
          STRING_AGG(CASE WHEN ic.is_included_column=1 THEN c.name END,'|') WITHIN GROUP (ORDER BY c.name) AS include_signature
        FROM ${db}.sys.indexes i
        JOIN ${db}.sys.index_columns ic ON ic.object_id=i.object_id AND ic.index_id=i.index_id
        JOIN ${db}.sys.columns c ON c.object_id=ic.object_id AND c.column_id=ic.column_id
        JOIN ${db}.sys.tables t ON t.object_id=i.object_id
        WHERE i.index_id>0 AND i.is_hypothetical=0 AND t.is_ms_shipped=0 AND i.type=2
        GROUP BY i.object_id,i.index_id,i.name,i.is_unique,i.type_desc
      )
      SELECT TOP (@limit) s.name AS schema_name,t.name AS table_name,a.name AS first_index,b.name AS duplicate_index,
        a.key_signature,a.include_signature,a.is_unique
      FROM signatures a JOIN signatures b ON b.object_id=a.object_id AND b.index_id>a.index_id
        AND a.key_signature=b.key_signature AND COALESCE(a.include_signature,'')=COALESCE(b.include_signature,'') AND a.is_unique=b.is_unique
      JOIN ${db}.sys.tables t ON t.object_id=a.object_id
      JOIN ${db}.sys.schemas s ON s.schema_id=t.schema_id
      ORDER BY s.name,t.name,a.name,b.name
    `, { limit: { type: sql.Int, value: limit(config, input.limit) } });
    return success(rows, 'catalog_views', { database: input.databaseName, rowCount: rows.length }, [{ code: 'REVIEW_CANDIDATES_ONLY', message: 'Exact definition equality is a candidate only; verify constraints, includes, filters, workload, and deployment before changing indexes.' }]);
  }, (input) => input.databaseName);

  register(server, 'get_index_fragmentation', 'Return bounded LIMITED-scan fragmentation measurements for indexes with at least 1,000 pages.', databaseInput.extend({ limit: limitSchema }), 'sys.dm_db_index_physical_stats', 'VIEW DATABASE PERFORMANCE STATE + VIEW DEFINITION (database)', async (input) => {
    const db = dbRef(input.databaseName, config);
    const rows = await query(config, `
      SELECT TOP (@limit) s.name AS schema_name,t.name AS table_name,i.name AS index_name,
        ips.index_id,ips.partition_number,ips.page_count,ips.avg_fragmentation_in_percent,ips.avg_page_space_used_in_percent
      FROM sys.dm_db_index_physical_stats(DB_ID(@databaseName),NULL,NULL,NULL,'LIMITED') ips
      JOIN ${db}.sys.indexes i ON i.object_id=ips.object_id AND i.index_id=ips.index_id
      JOIN ${db}.sys.tables t ON t.object_id=i.object_id
      JOIN ${db}.sys.schemas s ON s.schema_id=t.schema_id
      WHERE ips.page_count>=1000 AND i.is_hypothetical=0
      ORDER BY ips.avg_fragmentation_in_percent DESC
    `, { limit: { type: sql.Int, value: limit(config, input.limit) }, databaseName: { type: sql.NVarChar(128), value: input.databaseName } });
    return success(rows, 'sys.dm_db_index_physical_stats', { database: input.databaseName, rowCount: rows.length, units: { avg_fragmentation_in_percent: 'percent', page_count: '8-KiB pages' } }, [{ code: 'REVIEW_CANDIDATES_ONLY', message: 'Fragmentation is not by itself a reason to rebuild; use LIMITED scan and workload/size context.' }]);
  }, (input) => input.databaseName);

  const allowIn = databaseParameters(config.databaseAllowlist);
  const allowedDatabaseFilter = allowIn.sql;
  const activeInputs = z.object({ limit: limitSchema });
  register(server, 'get_active_sessions', 'List active user sessions associated with configured allowlist databases, excluding this MCP connection.', activeInputs, 'sys.dm_exec_sessions/sys.dm_exec_requests', 'VIEW SERVER PERFORMANCE STATE', async (input) => {
    const rows = await query(config, `
      SELECT TOP (@limit) s.session_id,s.login_name,s.status,s.host_name,s.program_name,
        DB_NAME(COALESCE(r.database_id,s.database_id)) AS database_name,
        r.command,r.status AS request_status,r.wait_type,r.wait_time AS wait_time_ms,
        r.blocking_session_id,r.cpu_time AS cpu_time_ms,r.total_elapsed_time AS elapsed_time_ms,
        s.open_transaction_count,s.login_time
      FROM sys.dm_exec_sessions s
      LEFT JOIN sys.dm_exec_requests r ON r.session_id=s.session_id
      WHERE s.is_user_process=1 AND s.session_id<>@@SPID
        AND DB_NAME(COALESCE(r.database_id,s.database_id)) IN (${allowedDatabaseFilter})
      ORDER BY CASE WHEN r.session_id IS NULL THEN 1 ELSE 0 END,r.total_elapsed_time DESC
    `, { limit: { type: sql.Int, value: limit(config, input.limit) }, ...allowIn.parameters });
    return success(rows, 'sys.dm_exec_sessions/sys.dm_exec_requests', { rowCount: rows.length }, [{ code: 'INSTANCE_WIDE_PERMISSION', message: 'VIEW SERVER PERFORMANCE STATE exposes instance-level session metadata; MCP output is filtered to the configured allowlist.' }]);
  });

  register(server, 'get_blocking_sessions', 'List current blocking chains for allowlist databases; this is a point-in-time snapshot.', activeInputs, 'sys.dm_exec_requests', 'VIEW SERVER PERFORMANCE STATE', async (input) => {
    const rows = await query(config, `
      SELECT TOP (@limit) r.session_id AS blocked_session_id,r.blocking_session_id,
        DB_NAME(r.database_id) AS database_name,r.wait_type,r.wait_time AS wait_time_ms,
        r.wait_resource,r.status,r.command,r.total_elapsed_time AS elapsed_time_ms,
        b.status AS blocker_status,b.login_name AS blocker_login
      FROM sys.dm_exec_requests r
      LEFT JOIN sys.dm_exec_sessions b ON b.session_id=r.blocking_session_id
      WHERE r.blocking_session_id>0 AND DB_NAME(r.database_id) IN (${allowedDatabaseFilter})
      ORDER BY r.wait_time DESC
    `, { limit: { type: sql.Int, value: limit(config, input.limit) }, ...allowIn.parameters });
    return success(rows, 'sys.dm_exec_requests', { rowCount: rows.length }, [{ code: 'POINT_IN_TIME', message: 'Blocking relationships can change immediately after observation.' }, { code: 'INSTANCE_WIDE_PERMISSION', message: 'The required server permission spans instance performance metadata.' }]);
  });

  const deadlocks = z.object({ limit: limitSchema, windowHours: hoursSchema });
  register(server, 'get_deadlocks', 'Read recent deadlock events retained by the built-in system_health ring buffer.', deadlocks, 'system_health ring_buffer', 'VIEW SERVER PERFORMANCE STATE', async (input) => {
    const window = historyWindow(input.windowHours, config);
    const includeGraph = config.allowExecutionPlans && config.allowSqlText ? 1 : 0;
    const rows = await query(config, `
      WITH target AS (
        SELECT CAST(t.target_data AS xml) AS target_xml
        FROM sys.dm_xe_sessions s
        JOIN sys.dm_xe_session_targets t ON t.event_session_address=s.address
        WHERE s.name=N'system_health' AND t.target_name=N'ring_buffer'
      )
      SELECT TOP (@limit) e.n.value('@timestamp','datetime2') AS event_time_utc,
        e.n.value('(data/value/deadlock/victim-list/victimProcess/@id)[1]','nvarchar(100)') AS victim_process_id,
        CASE WHEN @includeGraph=1 THEN CONVERT(nvarchar(max),e.n.query('(data/value/deadlock)[1]')) ELSE NULL END AS deadlock_graph
      FROM target
      CROSS APPLY target_xml.nodes('/RingBufferTarget/event[@name="xml_deadlock_report"]') AS e(n)
      WHERE e.n.value('@timestamp','datetime2') >= @fromTime
      ORDER BY event_time_utc DESC
    `, { limit: { type: sql.Int, value: limit(config, input.limit) }, includeGraph: { type: sql.Bit, value: includeGraph }, fromTime: { type: sql.DateTime2, value: window.from } });
    return success(rows, 'system_health ring_buffer', { window: { from: window.from.toISOString(), to: window.to.toISOString(), hours: window.hours }, rowCount: rows.length }, [
      { code: 'FINITE_RETENTION', message: 'system_health ring-buffer history is finite and events may be overwritten.' },
      ...(includeGraph ? [{ code: 'SENSITIVE_DEADLOCK_GRAPH', message: 'Deadlock graphs can contain SQL text and are returned only with both explicit opt-ins.' }] : [{ code: 'DEADLOCK_GRAPH_HIDDEN', message: 'Graph payloads are hidden unless both ALLOW_EXECUTION_PLANS and ALLOW_SQL_TEXT are enabled.' }]),
    ]);
  });

  register(server, 'get_wait_statistics', 'Return top non-benign server wait counters since the last counter reset.', activeInputs, 'sys.dm_os_wait_stats', 'VIEW SERVER PERFORMANCE STATE', async (input) => {
    const rows = await query(config, `
      SELECT TOP (@limit) wait_type,waiting_tasks_count,wait_time_ms,max_wait_time_ms,signal_wait_time_ms
      FROM sys.dm_os_wait_stats
      WHERE wait_time_ms>0 AND wait_type NOT LIKE 'SLEEP[_]%'
        AND wait_type NOT IN ('BROKER_EVENTHANDLER','BROKER_RECEIVE_WAITFOR','BROKER_TASK_STOP','BROKER_TO_FLUSH','SQLTRACE_BUFFER_FLUSH','CLR_AUTO_EVENT','CLR_MANUAL_EVENT','LAZYWRITER_SLEEP','RESOURCE_QUEUE','XE_TIMER_EVENT','XE_DISPATCHER_WAIT','REQUEST_FOR_DEADLOCK_SEARCH','LOGMGR_QUEUE','CHECKPOINT_QUEUE','FT_IFTS_SCHEDULER_IDLE_WAIT','SOS_WORK_DISPATCHER')
      ORDER BY wait_time_ms DESC
    `, { limit: { type: sql.Int, value: limit(config, input.limit) } });
    return success(rows, 'sys.dm_os_wait_stats', { rowCount: rows.length, units: { wait_time_ms: 'milliseconds', signal_wait_time_ms: 'milliseconds', max_wait_time_ms: 'milliseconds' } }, [{ code: 'CUMULATIVE_COUNTERS', message: 'Wait counters are cumulative since the last SQL Server start/reset; this tool does not calculate a historical delta.' }]);
  });

  register(server, 'get_resource_usage', 'Return a bounded server memory snapshot and aggregated file I/O for allowlist databases.', activeInputs, 'sys.dm_os_process_memory/sys.dm_io_virtual_file_stats', 'VIEW SERVER PERFORMANCE STATE', async (input) => {
    const resource = await query(config, `
      SELECT physical_memory_in_use_kb,large_page_allocations_kb,locked_page_allocations_kb,
        virtual_address_space_committed_kb,process_physical_memory_low,process_virtual_memory_low
      FROM sys.dm_os_process_memory
    `);
    const io = await query(config, `
      SELECT TOP (@limit) DB_NAME(vfs.database_id) AS database_name,
        SUM(vfs.num_of_reads) AS reads,SUM(vfs.num_of_writes) AS writes,
        SUM(vfs.num_of_bytes_read) AS bytes_read,SUM(vfs.num_of_bytes_written) AS bytes_written,
        SUM(vfs.io_stall_read_ms) AS read_stall_ms,SUM(vfs.io_stall_write_ms) AS write_stall_ms
      FROM sys.dm_io_virtual_file_stats(NULL,NULL) vfs
      WHERE DB_NAME(vfs.database_id) IN (${allowedDatabaseFilter})
      GROUP BY vfs.database_id ORDER BY SUM(vfs.num_of_bytes_read+vfs.num_of_bytes_written) DESC
    `, { limit: { type: sql.Int, value: limit(config, input.limit) }, ...allowIn.parameters });
    return success({ serverMemory: resource[0] ?? null, databaseIo: io }, 'server performance DMVs', { rowCount: io.length, units: { physical_memory_in_use_kb: 'KiB', bytes_read: 'bytes', bytes_written: 'bytes', read_stall_ms: 'milliseconds', write_stall_ms: 'milliseconds' } }, [{ code: 'INSTANCE_WIDE_PERMISSION', message: 'The server memory values describe the SQL Server process; file I/O output is filtered to the MCP allowlist.' }, { code: 'CUMULATIVE_COUNTERS', message: 'File I/O counters are cumulative since engine start or stats reset.' }]);
  });
}

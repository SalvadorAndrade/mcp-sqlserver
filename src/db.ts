import sql from 'mssql';
import type { ConnectionPool, ISqlType, Request as SqlRequest } from 'mssql';
import type { AppConfig } from './config.js';

export type SqlParameter = { type: (() => ISqlType) | ISqlType; value: unknown };

let activePool: ConnectionPool | undefined;
let connecting: Promise<ConnectionPool> | undefined;
let activeConfig: AppConfig | undefined;

export async function getPool(config: AppConfig): Promise<ConnectionPool> {
  if (activePool?.connected && activeConfig === config) return activePool;
  if (connecting) return connecting;
  activeConfig = config;
  connecting = new sql.ConnectionPool({
    server: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
    database: 'master',
    connectionTimeout: config.connectionTimeoutMs,
    requestTimeout: config.queryTimeoutMs,
    pool: { max: config.poolMax, min: 0, idleTimeoutMillis: 30_000 },
    options: {
      encrypt: config.encrypt,
      trustServerCertificate: config.trustServerCertificate,
      appName: 'mcp-sqlserver-readonly',
      enableArithAbort: true,
    },
  }).connect().then((pool) => {
    activePool = pool;
    pool.on('error', () => {
      activePool = undefined;
      connecting = undefined;
    });
    return pool;
  }).catch((error: unknown) => {
    activePool = undefined;
    throw error;
  }).finally(() => {
    connecting = undefined;
  });
  return connecting;
}

export async function query<T extends Record<string, unknown>>(
  config: AppConfig,
  statement: string,
  parameters: Record<string, SqlParameter> = {},
): Promise<T[]> {
  const pool = await getPool(config);
  const request = pool.request();
  bindParameters(request, parameters);
  const result = await request.query<T>(statement);
  return result.recordset;
}

function bindParameters(request: SqlRequest, parameters: Record<string, SqlParameter>): void {
  for (const [name, parameter] of Object.entries(parameters)) {
    request.input(name, parameter.type, parameter.value);
  }
}

export async function closePool(): Promise<void> {
  const pool = activePool;
  activePool = undefined;
  if (pool) await pool.close();
}

export function sqlErrorCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const record = error as { number?: number; code?: string; message?: string };
  if ([229, 297, 916].includes(record.number ?? -1) || /permission was denied|not have permission|does not have permission|cannot access database/i.test(record.message ?? '')) return 'PERMISSION_DENIED';
  if (record.code === 'ETIMEOUT' || record.code === 'ESOCKETTIMEDOUT') return 'QUERY_TIMEOUT';
  if (record.code === 'ELOGIN') return 'LOGIN_FAILED';
  if (record.code === 'ESOCKET' || record.code === 'ECONNCLOSED') return 'CONNECTION_FAILED';
  return undefined;
}

export function databaseParameters(names: string[]): { sql: string; parameters: Record<string, SqlParameter> } {
  const parameters = Object.fromEntries(names.map((name, index) => [`db${index}`, { type: sql.NVarChar(128), value: name } satisfies SqlParameter]));
  return { sql: names.map((_name, index) => `@db${index}`).join(', '), parameters };
}

import { z } from 'zod/v4';

const identifierPattern = /^[A-Za-z0-9_#$@-]{1,128}$/;

const envSchema = z.object({
  SQL_HOST: z.string().trim().min(1).default('127.0.0.1'),
  SQL_PORT: z.coerce.number().int().min(1).max(65535).default(1433),
  SQL_USER: z.string().trim().min(1).default('mcp_diagnostics'),
  SQL_PASSWORD: z.string().default(''),
  SQL_ENCRYPT: z.string().optional(),
  SQL_TRUST_SERVER_CERTIFICATE: z.string().optional(),
  SQL_DATABASE_ALLOWLIST: z.string().default(''),
  SQL_CONNECTION_TIMEOUT_MS: z.coerce.number().int().min(1000).max(10_000).default(10_000),
  SQL_QUERY_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30_000).default(30_000),
  SQL_POOL_MAX: z.coerce.number().int().min(1).max(5).default(5),
  ALLOW_SQL_TEXT: z.string().optional(),
  ALLOW_EXECUTION_PLANS: z.string().optional(),
  DEFAULT_RESULT_LIMIT: z.coerce.number().int().min(1).max(100).default(20),
  MAX_RESULT_LIMIT: z.coerce.number().int().min(1).max(100).default(100),
  DEFAULT_HISTORY_HOURS: z.coerce.number().int().min(1).max(720).default(24),
  MAX_HISTORY_DAYS: z.coerce.number().int().min(1).max(30).default(30),
});

export interface AppConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  encrypt: boolean;
  trustServerCertificate: boolean;
  databaseAllowlist: string[];
  connectionTimeoutMs: number;
  queryTimeoutMs: number;
  poolMax: number;
  allowSqlText: boolean;
  allowExecutionPlans: boolean;
  defaultResultLimit: number;
  maxResultLimit: number;
  defaultHistoryHours: number;
  maxHistoryHours: number;
}

function flag(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value.trim() === '') return fallback;
  return value.toLowerCase() === 'true';
}

export function readConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.parse(env);
  const databaseAllowlist = [...new Set(parsed.SQL_DATABASE_ALLOWLIST.split(',').map((name) => name.trim()).filter(Boolean))];
  if (databaseAllowlist.length === 0) {
    throw new Error('SQL_DATABASE_ALLOWLIST must contain at least one database name.');
  }
  const invalid = databaseAllowlist.find((name) => !identifierPattern.test(name) || ['master', 'model', 'msdb', 'tempdb'].includes(name.toLowerCase()));
  if (invalid) {
    throw new Error(`Invalid or system database in SQL_DATABASE_ALLOWLIST: ${invalid}`);
  }
  if (parsed.DEFAULT_RESULT_LIMIT > parsed.MAX_RESULT_LIMIT) {
    throw new Error('DEFAULT_RESULT_LIMIT cannot exceed MAX_RESULT_LIMIT.');
  }
  return {
    host: parsed.SQL_HOST,
    port: parsed.SQL_PORT,
    user: parsed.SQL_USER,
    password: parsed.SQL_PASSWORD,
    encrypt: flag(parsed.SQL_ENCRYPT, true),
    trustServerCertificate: flag(parsed.SQL_TRUST_SERVER_CERTIFICATE, false),
    databaseAllowlist,
    connectionTimeoutMs: parsed.SQL_CONNECTION_TIMEOUT_MS,
    queryTimeoutMs: parsed.SQL_QUERY_TIMEOUT_MS,
    poolMax: parsed.SQL_POOL_MAX,
    allowSqlText: flag(parsed.ALLOW_SQL_TEXT, false),
    allowExecutionPlans: flag(parsed.ALLOW_EXECUTION_PLANS, false),
    defaultResultLimit: parsed.DEFAULT_RESULT_LIMIT,
    maxResultLimit: parsed.MAX_RESULT_LIMIT,
    defaultHistoryHours: parsed.DEFAULT_HISTORY_HOURS,
    maxHistoryHours: parsed.MAX_HISTORY_DAYS * 24,
  };
}

export function clampLimit(value: number | undefined, config: AppConfig): number {
  return Math.min(config.maxResultLimit, Math.max(1, Math.trunc(value ?? config.defaultResultLimit)));
}

export function validateDatabase(name: string, config: AppConfig): string {
  if (!config.databaseAllowlist.includes(name)) {
    throw new AppAccessError('DATABASE_NOT_ALLOWED', `Database is not present in SQL_DATABASE_ALLOWLIST: ${name}`);
  }
  return `[${name.replaceAll(']', ']]')}]`;
}

export function historyWindow(hours: number | undefined, config: AppConfig): { from: Date; to: Date; hours: number } {
  const selected = Math.min(config.maxHistoryHours, Math.max(1, Math.trunc(hours ?? config.defaultHistoryHours)));
  const to = new Date();
  return { from: new Date(to.getTime() - selected * 60 * 60 * 1000), to, hours: selected };
}

export class AppAccessError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = 'AppAccessError';
  }
}

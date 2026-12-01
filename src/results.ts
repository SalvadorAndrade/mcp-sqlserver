import { AppAccessError } from './config.js';
import { sqlErrorCode } from './db.js';

export interface ToolEnvelope<T = unknown> {
  ok: boolean;
  data?: T;
  metadata: {
    observedAt: string;
    source: string;
    units?: Record<string, string>;
    database?: string;
    window?: { from: string; to: string; hours?: number };
    rowCount?: number;
    truncated?: boolean;
  };
  limitations: Array<{ code: string; message: string }>;
  error?: { code: string; message: string; requiredPermission?: string };
}

export function success<T>(data: T, source: string, extra: Partial<ToolEnvelope<T>['metadata']> = {}, limitations: ToolEnvelope['limitations'] = []): ToolEnvelope<T> {
  return { ok: true, data, metadata: { observedAt: new Date().toISOString(), source, ...extra }, limitations };
}

export function unavailable(code: string, message: string, source: string, requiredPermission?: string, database?: string): ToolEnvelope {
  return {
    ok: false,
    metadata: { observedAt: new Date().toISOString(), source, ...(database ? { database } : {}) },
    limitations: [{ code, message }],
    error: { code, message, ...(requiredPermission ? { requiredPermission } : {}) },
  };
}

export function mapToolError(error: unknown, source: string, database?: string, requiredPermission?: string): ToolEnvelope {
  if (error instanceof AppAccessError) return unavailable(error.code, error.message, source, undefined, database);
  const code = sqlErrorCode(error);
  if (code === 'PERMISSION_DENIED') {
    const permission = requiredPermission ?? /VIEW DATABASE PERFORMANCE STATE|VIEW SERVER PERFORMANCE STATE|VIEW DEFINITION/i.exec(error instanceof Error ? error.message : '')?.[0];
    return unavailable(code, 'SQL Server denied the diagnostic query. Check the documented least-privilege permission for this tool.', source, permission, database);
  }
  if (code === 'QUERY_TIMEOUT') return unavailable(code, 'The SQL diagnostic exceeded the configured 30 second request timeout.', source, undefined, database);
  if (code === 'LOGIN_FAILED') return unavailable(code, 'SQL Server rejected the configured diagnostic login.', source, undefined, database);
  if (code === 'CONNECTION_FAILED') return unavailable(code, 'The MCP process could not connect to the configured SQL Server test instance.', source, undefined, database);
  return unavailable('DIAGNOSTIC_QUERY_FAILED', 'The diagnostic query failed unexpectedly. Check SQL Server configuration and permissions without sharing credentials or sensitive query text.', source, undefined, database);
}

export function toolResult<T>(envelope: ToolEnvelope<T>) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(envelope) }],
    structuredContent: envelope as unknown as Record<string, unknown>,
    ...(envelope.ok ? {} : { isError: true }),
  };
}

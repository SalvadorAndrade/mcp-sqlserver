import sql from 'mssql';

const host = process.env.SQL_HOST ?? 'sqlserver';
const port = Number(process.env.SQL_PORT ?? 1433);
const adminPassword = process.env.SQL_SA_PASSWORD;
const diagnosticUser = process.env.SQL_USER ?? 'mcp_diagnostics';
const diagnosticPassword = process.env.SQL_PASSWORD;
const databaseName = 'PortfolioDemo';

if (!adminPassword || !diagnosticPassword) {
  throw new Error('SQL_SA_PASSWORD and SQL_PASSWORD must be set for the one-shot demo initializer.');
}
if (!/^[A-Za-z0-9_#$@-]{1,128}$/.test(diagnosticUser)) {
  throw new Error('SQL_USER must be a simple SQL identifier for demo initialization.');
}

const literal = (value: string) => `N'${value.replaceAll("'", "''")}'`;
const identifier = (value: string) => `[${value.replaceAll(']', ']]')}]`;

async function connectWithRetry(): Promise<sql.ConnectionPool> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= 60; attempt += 1) {
    const pool = new sql.ConnectionPool({
      server: host,
      port,
      user: 'sa',
      password: adminPassword,
      database: 'master',
      connectionTimeout: 5_000,
      requestTimeout: 10_000,
      options: { encrypt: false, trustServerCertificate: true, appName: 'mcp-sqlserver-demo-init' },
    });
    try {
      return await pool.connect();
    } catch (error) {
      lastError = error;
      await pool.close().catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, Math.min(1_000 * attempt, 5_000)));
    }
  }
  const message = lastError instanceof Error ? lastError.message : 'unknown connection error';
  throw new Error(`SQL Server did not become available after retrying: ${message}`);
}

const admin = await connectWithRetry();
try {
  const existing = await admin.request().input('databaseName', sql.NVarChar(128), databaseName).query('SELECT DB_ID(@databaseName) AS id');
  if (existing.recordset[0]?.id === null) await admin.request().query(`CREATE DATABASE ${identifier(databaseName)}`);
  await admin.request().query(`
    ALTER DATABASE ${identifier(databaseName)} SET QUERY_STORE = ON;
    ALTER DATABASE ${identifier(databaseName)} SET QUERY_STORE (OPERATION_MODE = READ_WRITE, CLEANUP_POLICY = (STALE_QUERY_THRESHOLD_DAYS = 30), DATA_FLUSH_INTERVAL_SECONDS = 900, INTERVAL_LENGTH_MINUTES = 60, MAX_STORAGE_SIZE_MB = 100);
    IF NOT EXISTS (SELECT 1 FROM sys.sql_logins WHERE name = ${literal(diagnosticUser)})
      CREATE LOGIN ${identifier(diagnosticUser)} WITH PASSWORD = ${literal(diagnosticPassword)}, CHECK_POLICY = ON, CHECK_EXPIRATION = OFF;
    GRANT VIEW SERVER PERFORMANCE STATE TO ${identifier(diagnosticUser)};
  `);

  await admin.request().query(`
    USE ${identifier(databaseName)};
    IF USER_ID(${literal(diagnosticUser)}) IS NULL CREATE USER ${identifier(diagnosticUser)} FOR LOGIN ${identifier(diagnosticUser)};
    GRANT CONNECT TO ${identifier(diagnosticUser)};
    GRANT VIEW DEFINITION TO ${identifier(diagnosticUser)};
    GRANT VIEW DATABASE PERFORMANCE STATE TO ${identifier(diagnosticUser)};
    IF OBJECT_ID(N'dbo.DemoCustomers', N'U') IS NULL
      CREATE TABLE dbo.DemoCustomers (CustomerId int IDENTITY(1,1) PRIMARY KEY, DisplayName nvarchar(100) NOT NULL, CreatedAt datetime2 NOT NULL DEFAULT SYSUTCDATETIME());
    IF OBJECT_ID(N'dbo.DemoOrders', N'U') IS NULL
      CREATE TABLE dbo.DemoOrders (OrderId int IDENTITY(1,1) PRIMARY KEY, CustomerId int NOT NULL REFERENCES dbo.DemoCustomers(CustomerId), Amount decimal(10,2) NOT NULL, CreatedAt datetime2 NOT NULL DEFAULT SYSUTCDATETIME());
    IF NOT EXISTS (SELECT 1 FROM dbo.DemoCustomers)
    BEGIN
      INSERT dbo.DemoCustomers(DisplayName) VALUES (N'Ada Example'), (N'Lin Example'), (N'Grace Example');
      INSERT dbo.DemoOrders(CustomerId, Amount) VALUES (1,125.00),(1,49.50),(2,300.00),(3,75.25);
    END;
  `);

  const diagnostic = await new sql.ConnectionPool({
    server: host,
    port,
    user: diagnosticUser,
    password: diagnosticPassword,
    database: databaseName,
    connectionTimeout: 10_000,
    requestTimeout: 10_000,
    pool: { max: 1, min: 0 },
    options: { encrypt: false, trustServerCertificate: true, appName: 'mcp-sqlserver-demo-permission-check' },
  }).connect();
  try {
    await diagnostic.request().query('SELECT DB_NAME() AS database_name, SERVERPROPERTY(\'ProductVersion\') AS product_version');
    try {
      await diagnostic.request().query('INSERT dbo.DemoCustomers(DisplayName) VALUES (N\'permission-check\')');
      throw new Error('Read-only permission validation failed: diagnostic login was able to write.');
    } catch (error) {
      const number = (error as { number?: number }).number;
      if (number !== 229 && number !== 262) throw error;
    }
  } finally {
    await diagnostic.close();
  }
  process.stdout.write('Demo database ready; diagnostic login connected and write denial was confirmed.\n');
} finally {
  await admin.close();
}

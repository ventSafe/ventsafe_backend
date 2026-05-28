import { Pool, PoolClient } from "pg";
import logger from "../utils/logger";

// ─── Connection Pool ──────────────────────────────────────────────────────────

// Use connectionString if provided, otherwise use individual fields
const poolConfig = process.env.DATABASE_URL
  ? {
      connectionString: process.env.DATABASE_URL,
      ssl:
        process.env.DB_SSL === "true" ? { rejectUnauthorized: false } : false,
    }
  : {
      host: process.env.DB_HOST || "localhost",
      port: parseInt(process.env.DB_PORT || "5432"),
      database: process.env.DB_NAME || "ventsafe",
      user: process.env.DB_USER || "postgres",
      password: process.env.DB_PASSWORD || "password",
      ssl:
        process.env.DB_SSL === "true" ? { rejectUnauthorized: false } : false,
    };

const pool = new Pool({
  ...poolConfig,
  max: 10, // Max pool size — keep low for dev
  idleTimeoutMillis: 30_000, // Close idle clients after 30s
  connectionTimeoutMillis: 10_000, // Wait up to 10s for a connection
  allowExitOnIdle: false, // Don't exit when pool is idle
});

pool.on("connect", () => {
  logger.debug("PostgreSQL: New client connected to pool");
});

pool.on("error", (err: Error) => {
  // Log but don't exit — let the pool recover
  logger.error("PostgreSQL: Unexpected error on idle client", {
    error: err.message,
  });
});

// ─── Query Helper ─────────────────────────────────────────────────────────────

export async function query<T = Record<string, unknown>>(
  text: string,
  params?: unknown[],
): Promise<T[]> {
  const start = Date.now();
  try {
    const result = await pool.query(text, params);
    const duration = Date.now() - start;
    logger.debug("Query executed", {
      query: text,
      duration,
      rows: result.rowCount,
    });
    return result.rows as T[];
  } catch (error) {
    logger.error("Query error", {
      query: text,
      error: (error as Error).message,
    });
    throw error;
  }
}

export async function queryOne<T = Record<string, unknown>>(
  text: string,
  params?: unknown[],
): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}

// ─── Transaction Helper ───────────────────────────────────────────────────────

export async function withTransaction<T>(
  callback: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await callback(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    logger.error("Transaction rolled back", {
      error: (error as Error).message,
    });
    throw error;
  } finally {
    client.release();
  }
}

// ─── Health Check ─────────────────────────────────────────────────────────────

export async function checkDatabaseConnection(): Promise<boolean> {
  try {
    await pool.query("SELECT 1");
    logger.info("PostgreSQL: Connection healthy");
    return true;
  } catch (error) {
    logger.error("PostgreSQL: Connection failed", {
      error: (error as Error).message,
    });
    return false;
  }
}

export { pool };
export default pool;

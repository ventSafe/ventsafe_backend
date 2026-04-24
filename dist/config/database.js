"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.pool = void 0;
exports.query = query;
exports.queryOne = queryOne;
exports.withTransaction = withTransaction;
exports.checkDatabaseConnection = checkDatabaseConnection;
const pg_1 = require("pg");
const logger_1 = __importDefault(require("../utils/logger"));
// ─── Connection Pool ──────────────────────────────────────────────────────────
// Use connectionString if provided, otherwise use individual fields
const poolConfig = process.env.DATABASE_URL
    ? {
        connectionString: process.env.DATABASE_URL,
        ssl: process.env.DB_SSL === "true" ? { rejectUnauthorized: false } : false,
    }
    : {
        host: process.env.DB_HOST || "localhost",
        port: parseInt(process.env.DB_PORT || "5432"),
        database: process.env.DB_NAME || "ventsafe",
        user: process.env.DB_USER || "postgres",
        password: process.env.DB_PASSWORD || "password",
        ssl: process.env.DB_SSL === "true" ? { rejectUnauthorized: false } : false,
    };
const pool = new pg_1.Pool({
    ...poolConfig,
    max: 10, // Max pool size — keep low for dev
    idleTimeoutMillis: 30000, // Close idle clients after 30s
    connectionTimeoutMillis: 10000, // Wait up to 10s for a connection
    allowExitOnIdle: false, // Don't exit when pool is idle
});
exports.pool = pool;
pool.on("connect", () => {
    logger_1.default.debug("PostgreSQL: New client connected to pool");
});
pool.on("error", (err) => {
    // Log but don't exit — let the pool recover
    logger_1.default.error("PostgreSQL: Unexpected error on idle client", {
        error: err.message,
    });
});
// ─── Query Helper ─────────────────────────────────────────────────────────────
async function query(text, params) {
    const start = Date.now();
    try {
        const result = await pool.query(text, params);
        const duration = Date.now() - start;
        logger_1.default.debug("Query executed", {
            query: text,
            duration,
            rows: result.rowCount,
        });
        return result.rows;
    }
    catch (error) {
        logger_1.default.error("Query error", {
            query: text,
            error: error.message,
        });
        throw error;
    }
}
async function queryOne(text, params) {
    const rows = await query(text, params);
    return rows[0] ?? null;
}
// ─── Transaction Helper ───────────────────────────────────────────────────────
async function withTransaction(callback) {
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const result = await callback(client);
        await client.query("COMMIT");
        return result;
    }
    catch (error) {
        await client.query("ROLLBACK");
        logger_1.default.error("Transaction rolled back", {
            error: error.message,
        });
        throw error;
    }
    finally {
        client.release();
    }
}
// ─── Health Check ─────────────────────────────────────────────────────────────
async function checkDatabaseConnection() {
    try {
        await pool.query("SELECT 1");
        logger_1.default.info("PostgreSQL: Connection healthy");
        return true;
    }
    catch (error) {
        logger_1.default.error("PostgreSQL: Connection failed", {
            error: error.message,
        });
        return false;
    }
}
exports.default = pool;
//# sourceMappingURL=database.js.map
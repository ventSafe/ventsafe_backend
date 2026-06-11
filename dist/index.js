"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const app_1 = __importDefault(require("./app"));
const database_1 = require("./config/database");
const redis_1 = require("./config/redis");
const migrate_1 = require("./config/migrate");
const emailService_1 = require("./services/emailService");
const adminService_1 = require("./services/adminService");
const sockets_1 = require("./sockets");
const firebase_1 = require("./services/firebase");
const logger_1 = __importDefault(require("./utils/logger"));
const PORT = parseInt(process.env.PORT || "5000", 10);
async function bootstrap() {
    logger_1.default.info("🚀 Starting VentSafe API...");
    // 1. Check database connection
    const dbOk = await (0, database_1.checkDatabaseConnection)();
    if (!dbOk) {
        logger_1.default.error("❌ Cannot connect to PostgreSQL. Exiting.");
        process.exit(1);
    }
    // 2. Run DB migrations
    try {
        await (0, migrate_1.runMigrations)();
    }
    catch (error) {
        logger_1.default.error("❌ Database migration failed. Exiting.", {
            error: error.message,
        });
        process.exit(1);
    }
    // 3. Seed first admin from .env (only if no admins exist)
    try {
        await (0, adminService_1.seedFirstAdmin)();
    }
    catch (error) {
        logger_1.default.error("❌ Admin seed failed.", { error: error.message });
        process.exit(1);
    }
    // 4. Init Redis
    try {
        await (0, redis_1.initRedis)();
    }
    catch (error) {
        logger_1.default.warn("⚠️ Redis connection failed — running without cache/rate-limiting", {
            error: error.message,
        });
    }
    // 5. Verify email service
    await (0, emailService_1.verifyEmailConnection)();
    // Initialize Firebase Admin for Push Notifications
    (0, firebase_1.initFirebase)();
    // 6. Start HTTP server
    const server = app_1.default.listen(PORT, () => {
        logger_1.default.info(`✅ VentSafe API running on port ${PORT}`);
        logger_1.default.info(`   Environment: ${process.env.NODE_ENV || "development"}`);
        logger_1.default.info(`   Health check: http://localhost:${PORT}/health`);
        logger_1.default.info(`   Auth API:     http://localhost:${PORT}/api/auth`);
        logger_1.default.info(`   Counsellor:   http://localhost:${PORT}/api/counsellor`);
        logger_1.default.info(`   Admin:        http://localhost:${PORT}/api/admin`);
    });
    // 7. Init WebSockets
    (0, sockets_1.initSockets)(server);
    // ─── Graceful Shutdown ────────────────────────────────────────────────────
    const shutdown = async (signal) => {
        logger_1.default.info(`${signal} received — shutting down gracefully`);
        server.close(() => {
            logger_1.default.info("HTTP server closed");
            process.exit(0);
        });
        setTimeout(() => {
            logger_1.default.error("Forced shutdown after timeout");
            process.exit(1);
        }, 10000);
    };
    process.on("SIGTERM", () => shutdown("SIGTERM"));
    process.on("SIGINT", () => shutdown("SIGINT"));
    process.on("unhandledRejection", (reason) => {
        logger_1.default.error("Unhandled promise rejection", { reason });
    });
    process.on("uncaughtException", (error) => {
        logger_1.default.error("Uncaught exception", {
            error: error.message,
            stack: error.stack,
        });
        process.exit(1);
    });
}
bootstrap();
//# sourceMappingURL=index.js.map
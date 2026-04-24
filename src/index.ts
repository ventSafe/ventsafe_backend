import "dotenv/config";
import app from "./app";
import { checkDatabaseConnection } from "./config/database";
import { initRedis } from "./config/redis";
import { runMigrations } from "./config/migrate";
import { verifyEmailConnection } from "./services/emailService";
import { seedFirstAdmin } from "./services/adminService";
import { initSockets } from "./sockets";
import { initFirebase } from "./services/firebase";
import logger from "./utils/logger";

const PORT = parseInt(process.env.PORT || "5000", 10);

async function bootstrap() {
  logger.info("🚀 Starting VentSafe API...");

  // 1. Check database connection
  const dbOk = await checkDatabaseConnection();
  if (!dbOk) {
    logger.error("❌ Cannot connect to PostgreSQL. Exiting.");
    process.exit(1);
  }

  // 2. Run DB migrations
  try {
    await runMigrations();
  } catch (error) {
    logger.error("❌ Database migration failed. Exiting.", {
      error: (error as Error).message,
    });
    process.exit(1);
  }

  // 3. Seed first admin from .env (only if no admins exist)
  try {
    await seedFirstAdmin();
  } catch (error) {
    logger.error("❌ Admin seed failed.", { error: (error as Error).message });
    process.exit(1);
  }

  // 4. Init Redis
  try {
    await initRedis();
  } catch (error) {
    logger.warn(
      "⚠️ Redis connection failed — running without cache/rate-limiting",
      {
        error: (error as Error).message,
      },
    );
  }

  // 5. Verify email service
  await verifyEmailConnection();

  // Initialize Firebase Admin for Push Notifications
  initFirebase();

  // 6. Start HTTP server
  const server = app.listen(PORT, () => {
    logger.info(`✅ VentSafe API running on port ${PORT}`);
    logger.info(`   Environment: ${process.env.NODE_ENV || "development"}`);
    logger.info(`   Health check: http://localhost:${PORT}/health`);
    logger.info(`   Auth API:     http://localhost:${PORT}/api/auth`);
    logger.info(`   Counsellor:   http://localhost:${PORT}/api/counsellor`);
    logger.info(`   Admin:        http://localhost:${PORT}/api/admin`);
  });

  // 7. Init WebSockets
  initSockets(server);


  // ─── Graceful Shutdown ────────────────────────────────────────────────────

  const shutdown = async (signal: string) => {
    logger.info(`${signal} received — shutting down gracefully`);
    server.close(() => {
      logger.info("HTTP server closed");
      process.exit(0);
    });
    setTimeout(() => {
      logger.error("Forced shutdown after timeout");
      process.exit(1);
    }, 10_000);
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));

  process.on("unhandledRejection", (reason) => {
    logger.error("Unhandled promise rejection", { reason });
  });

  process.on("uncaughtException", (error) => {
    logger.error("Uncaught exception", {
      error: error.message,
      stack: error.stack,
    });
    process.exit(1);
  });
}

bootstrap();

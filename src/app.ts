import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import compression from "compression";
import cookieParser from "cookie-parser";

import { errorHandler, notFound } from "./middleware/errorHandler";
import { apiRateLimiter } from "./middleware/rateLimit";
import authRoutes from "./routes/auth";
import counsellorRoutes from "./routes/counsellor";
import adminRoutes from "./routes/admin";
import logger from "./utils/logger";

const app = express();

// ─── Security ─────────────────────────────────────────────────────────────────

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
      },
    },
    hsts: {
      maxAge: 31536000,
      includeSubDomains: true,
      preload: true,
    },
  }),
);

// ─── CORS ─────────────────────────────────────────────────────────────────────

app.use(
  cors({
    origin: process.env.FRONTEND_URL || "http://localhost:3000",
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);

// ─── Body Parsing ─────────────────────────────────────────────────────────────

app.use(express.json({ limit: "10kb" })); // Limit body size to prevent abuse
app.use(express.urlencoded({ extended: true, limit: "10kb" }));
app.use(cookieParser());
app.use(compression());

// ─── Logging ──────────────────────────────────────────────────────────────────

if (process.env.NODE_ENV !== "test") {
  app.use(
    morgan("combined", {
      stream: { write: (msg) => logger.http(msg.trim()) },
    }),
  );
}

// ─── Global Rate Limiter ──────────────────────────────────────────────────────

app.use("/api", apiRateLimiter);

// ─── Health Check ─────────────────────────────────────────────────────────────

app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "ventsafe-api",
    timestamp: new Date().toISOString(),
    version: process.env.npm_package_version || "1.0.0",
  });
});

// ─── Routes ───────────────────────────────────────────────────────────────────

app.use("/api/auth", authRoutes);
app.use("/api/counsellor", counsellorRoutes);
app.use("/api/admin", adminRoutes);

// Placeholder routes to be implemented later
app.use("/api/posts", (_req, res) =>
  res.json({ message: "Posts API — coming soon" }),
);
app.use("/api/chat", (_req, res) =>
  res.json({ message: "Chat API — coming soon" }),
);
app.use("/api/mood", (_req, res) =>
  res.json({ message: "Mood tracking API — coming soon" }),
);
app.use("/api/crisis", (_req, res) =>
  res.json({ message: "Crisis API — coming soon" }),
);

// ─── Error Handling ───────────────────────────────────────────────────────────

app.use(notFound);
app.use(errorHandler);

export default app;

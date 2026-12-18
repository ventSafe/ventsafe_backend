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
import postsRouter from "./routes/posts";
import resourcesRouter from "./routes/resources";
import moodRouter from "./routes/mood";
import chatRoutes from "./routes/chat";
import contactRoutes from "./routes/contact";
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

// Build allowed-origins list from env (comma-separated for multiple)
const allowedOrigins = (process.env.FRONTEND_URL || "http://localhost:3000")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (server-to-server, curl, mobile apps)
      if (!origin) return callback(null, true);
      if (allowedOrigins.some((allowed) => origin === allowed || origin.endsWith(allowed.replace(/^https?:\/\//, ".")))) {
        return callback(null, true);
      }
      // In development allow everything
      if (process.env.NODE_ENV !== "production") return callback(null, true);
      callback(new Error(`CORS: ${origin} not allowed`));
    },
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

// Auth, counsellor onboarding, admin panel
app.use("/api/auth", authRoutes);
app.use("/api/counsellor", counsellorRoutes);
app.use("/api/admin", adminRoutes);
 
// Social feed — posts, resources, mood tracking, counsellor discovery
app.use("/api/posts", postsRouter);
app.use("/api/resources", resourcesRouter);
app.use("/api/mood", moodRouter);
app.use("/api/counsellor", counsellorRoutes);   // singular — existing
app.use("/api/counsellors", counsellorRoutes);  // plural  — what the frontend calls

// Real-Time Chat & "Double-Blind" Communication
app.use("/api/chat", chatRoutes);

// Public Contact & Support Inquiries
app.use("/api/contact", contactRoutes);

// ─── Error Handling ───────────────────────────────────────────────────────────

app.use(notFound);
app.use(errorHandler);

export default app;

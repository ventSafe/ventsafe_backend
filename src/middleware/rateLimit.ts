import rateLimit from "express-rate-limit";
import { Request, Response } from "express";
import logger from "../utils/logger";

// ─── General API Rate Limiter ─────────────────────────────────────────────────

export const apiRateLimiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || "900000"), // 15 minutes
  max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || "100"),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: "Too many requests. Please try again later.",
    statusCode: 429,
  },
  handler: (req: Request, res: Response) => {
    logger.warn("Rate limit exceeded", { ip: req.ip, path: req.path });
    res.status(429).json({
      success: false,
      error: "Too many requests. Please slow down.",
      statusCode: 429,
    });
  },
});

// ─── Auth Rate Limiter (stricter for login/signup) ────────────────────────────

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: parseInt(process.env.AUTH_RATE_LIMIT_MAX || "10"),
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true, // Only count failed attempts
  message: {
    success: false,
    error: "Too many authentication attempts. Please wait 15 minutes.",
    statusCode: 429,
  },
  handler: (req: Request, res: Response) => {
    logger.warn("Auth rate limit exceeded", { ip: req.ip });
    res.status(429).json({
      success: false,
      error: "Too many authentication attempts. Please wait 15 minutes.",
      statusCode: 429,
    });
  },
});

// ─── Key Generation Rate Limiter (very strict) ────────────────────────────────

export const keyGenRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 7, // Only 7 new accounts per IP per hour
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error:
      "Too many accounts created from this IP. Please try again in an hour.",
    statusCode: 429,
  },
});

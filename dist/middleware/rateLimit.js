"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.keyGenRateLimiter = exports.authRateLimiter = exports.apiRateLimiter = void 0;
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const logger_1 = __importDefault(require("../utils/logger"));
// ─── General API Rate Limiter ─────────────────────────────────────────────────
exports.apiRateLimiter = (0, express_rate_limit_1.default)({
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || "900000"), // 15 minutes
    max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || "100"),
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        error: "Too many requests. Please try again later.",
        statusCode: 429,
    },
    handler: (req, res) => {
        logger_1.default.warn("Rate limit exceeded", { ip: req.ip, path: req.path });
        res.status(429).json({
            success: false,
            error: "Too many requests. Please slow down.",
            statusCode: 429,
        });
    },
});
// ─── Auth Rate Limiter (stricter for login/signup) ────────────────────────────
exports.authRateLimiter = (0, express_rate_limit_1.default)({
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
    handler: (req, res) => {
        logger_1.default.warn("Auth rate limit exceeded", { ip: req.ip });
        res.status(429).json({
            success: false,
            error: "Too many authentication attempts. Please wait 15 minutes.",
            statusCode: 429,
        });
    },
});
// ─── Key Generation Rate Limiter (very strict) ────────────────────────────────
exports.keyGenRateLimiter = (0, express_rate_limit_1.default)({
    windowMs: 60 * 60 * 1000, // 1 hour
    max: 7, // Only 7 new accounts per IP per hour
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        error: "Too many accounts created from this IP. Please try again in an hour.",
        statusCode: 429,
    },
});
//# sourceMappingURL=rateLimit.js.map
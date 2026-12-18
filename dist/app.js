"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const helmet_1 = __importDefault(require("helmet"));
const morgan_1 = __importDefault(require("morgan"));
const compression_1 = __importDefault(require("compression"));
const cookie_parser_1 = __importDefault(require("cookie-parser"));
const errorHandler_1 = require("./middleware/errorHandler");
const rateLimit_1 = require("./middleware/rateLimit");
const auth_1 = __importDefault(require("./routes/auth"));
const counsellor_1 = __importDefault(require("./routes/counsellor"));
const admin_1 = __importDefault(require("./routes/admin"));
const posts_1 = __importDefault(require("./routes/posts"));
const resources_1 = __importDefault(require("./routes/resources"));
const mood_1 = __importDefault(require("./routes/mood"));
const chat_1 = __importDefault(require("./routes/chat"));
const contact_1 = __importDefault(require("./routes/contact"));
const logger_1 = __importDefault(require("./utils/logger"));
const app = (0, express_1.default)();
// ─── Security ─────────────────────────────────────────────────────────────────
app.use((0, helmet_1.default)({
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
}));
// ─── CORS ─────────────────────────────────────────────────────────────────────
// Build allowed-origins list from env (comma-separated for multiple)
const allowedOrigins = (process.env.FRONTEND_URL || "http://localhost:3000")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
app.use((0, cors_1.default)({
    origin: (origin, callback) => {
        // Allow requests with no origin (server-to-server, curl, mobile apps)
        if (!origin)
            return callback(null, true);
        if (allowedOrigins.some((allowed) => origin === allowed || origin.endsWith(allowed.replace(/^https?:\/\//, ".")))) {
            return callback(null, true);
        }
        // In development allow everything
        if (process.env.NODE_ENV !== "production")
            return callback(null, true);
        callback(new Error(`CORS: ${origin} not allowed`));
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
}));
// ─── Body Parsing ─────────────────────────────────────────────────────────────
app.use(express_1.default.json({ limit: "10kb" })); // Limit body size to prevent abuse
app.use(express_1.default.urlencoded({ extended: true, limit: "10kb" }));
app.use((0, cookie_parser_1.default)());
app.use((0, compression_1.default)());
// ─── Logging ──────────────────────────────────────────────────────────────────
if (process.env.NODE_ENV !== "test") {
    app.use((0, morgan_1.default)("combined", {
        stream: { write: (msg) => logger_1.default.http(msg.trim()) },
    }));
}
// ─── Global Rate Limiter ──────────────────────────────────────────────────────
app.use("/api", rateLimit_1.apiRateLimiter);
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
app.use("/api/auth", auth_1.default);
app.use("/api/counsellor", counsellor_1.default);
app.use("/api/admin", admin_1.default);
// Social feed — posts, resources, mood tracking, counsellor discovery
app.use("/api/posts", posts_1.default);
app.use("/api/resources", resources_1.default);
app.use("/api/mood", mood_1.default);
app.use("/api/counsellor", counsellor_1.default); // singular — existing
app.use("/api/counsellors", counsellor_1.default); // plural  — what the frontend calls
// Real-Time Chat & "Double-Blind" Communication
app.use("/api/chat", chat_1.default);
// Public Contact & Support Inquiries
app.use("/api/contact", contact_1.default);
// ─── Error Handling ───────────────────────────────────────────────────────────
app.use(errorHandler_1.notFound);
app.use(errorHandler_1.errorHandler);
exports.default = app;
//# sourceMappingURL=app.js.map
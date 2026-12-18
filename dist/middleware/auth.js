"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.authenticate = authenticate;
exports.optionalAuthenticate = optionalAuthenticate;
exports.requireRole = requireRole;
const jwt_1 = require("../utils/jwt");
const database_1 = require("../config/database");
const types_1 = require("../types");
const logger_1 = __importDefault(require("../utils/logger"));
// ─── JWT Auth Middleware ───────────────────────────────────────────────────────
async function authenticate(req, res, next) {
    try {
        const authHeader = req.headers.authorization;
        let token = "";
        if (authHeader && authHeader.startsWith("Bearer ")) {
            token = authHeader.slice(7);
        }
        else if (req.cookies && req.cookies["ventsafe-token"]) {
            token = req.cookies["ventsafe-token"];
        }
        if (!token) {
            throw new types_1.AppError("Authentication token missing. Please log in.", 401, "MISSING_TOKEN");
        }
        // Check blacklist first (for logged-out tokens)
        const blacklisted = await (0, jwt_1.isTokenBlacklisted)(token);
        if (blacklisted) {
            throw new types_1.AppError("Token has been invalidated. Please log in again.", 401, "TOKEN_REVOKED");
        }
        // Verify token signature and expiry
        let payload;
        try {
            payload = (0, jwt_1.verifyAccessToken)(token);
        }
        catch (err) {
            const errorMessage = err instanceof Error ? err.message : "Unknown error";
            if (errorMessage.includes("expired")) {
                throw new types_1.AppError("Token has expired. Please refresh your session.", 401, "TOKEN_EXPIRED");
            }
            throw new types_1.AppError("Invalid token.", 401, "INVALID_TOKEN");
        }
        // Verify user is still active and session hasn't been globally or individually revoked
        const userState = await (0, database_1.queryOne)(`SELECT u.is_active,
              COALESCE(u.token_version, 0) AS token_version,
              rt.is_revoked AS session_revoked,
              rt.expires_at AS session_expires_at
       FROM users u
       LEFT JOIN refresh_tokens rt
         ON rt.id = $2::uuid AND rt.user_id = u.id
       WHERE u.id = $1`, [payload.userId, payload.sessionId ?? null]);
        if (!userState || !userState.is_active) {
            throw new types_1.AppError("Account is inactive or has been deleted.", 401, "TOKEN_REVOKED");
        }
        if ((payload.tokenVersion ?? 0) < userState.token_version) {
            throw new types_1.AppError("Session has been logged out from all devices. Please log in again.", 401, "TOKEN_REVOKED");
        }
        if (payload.sessionId &&
            (userState.session_revoked !== false ||
                !userState.session_expires_at ||
                new Date(userState.session_expires_at) <= new Date())) {
            throw new types_1.AppError("This device session has been logged out. Please log in again.", 401, "TOKEN_REVOKED");
        }
        // Attach user info to request
        req.user = payload;
        logger_1.default.debug("Request authenticated", {
            userId: payload.userId,
            role: payload.role,
        });
        next();
    }
    catch (error) {
        next(error);
    }
}
// ─── Optional Auth Middleware (doesn't fail if no token) ─────────────────────
async function optionalAuthenticate(req, _res, next) {
    try {
        const authHeader = req.headers.authorization;
        if (!authHeader?.startsWith("Bearer ")) {
            return next();
        }
        const token = authHeader.slice(7);
        const blacklisted = await (0, jwt_1.isTokenBlacklisted)(token);
        if (blacklisted)
            return next();
        const payload = (0, jwt_1.verifyAccessToken)(token);
        req.user = payload;
    }
    catch {
        // Silently ignore auth failures for optional routes
    }
    next();
}
// ─── Role Guard Middleware ────────────────────────────────────────────────────
function requireRole(...roles) {
    return (req, _res, next) => {
        if (!req.user) {
            return next(new types_1.AppError("Not authenticated.", 401, "UNAUTHENTICATED"));
        }
        if (!roles.includes(req.user.role)) {
            return next(new types_1.AppError(`Access denied. Required role: ${roles.join(" or ")}.`, 403, "INSUFFICIENT_ROLE"));
        }
        next();
    };
}
//# sourceMappingURL=auth.js.map
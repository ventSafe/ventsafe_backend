"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateAccessToken = generateAccessToken;
exports.generateRefreshToken = generateRefreshToken;
exports.generateTokenPair = generateTokenPair;
exports.verifyAccessToken = verifyAccessToken;
exports.verifyRefreshToken = verifyRefreshToken;
exports.blacklistToken = blacklistToken;
exports.isTokenBlacklisted = isTokenBlacklisted;
exports.saveRefreshToken = saveRefreshToken;
exports.validateRefreshToken = validateRefreshToken;
exports.rotateSessionRefreshToken = rotateSessionRefreshToken;
exports.getActiveUserSessions = getActiveUserSessions;
exports.revokeUserSessionById = revokeUserSessionById;
exports.revokeRefreshToken = revokeRefreshToken;
exports.revokeAllUserTokens = revokeAllUserTokens;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const crypto_1 = __importDefault(require("crypto"));
const database_1 = require("../config/database");
const redis_1 = require("../config/redis");
const logger_1 = __importDefault(require("../utils/logger"));
const JWT_SECRET = process.env.JWT_SECRET || "change-me-in-production";
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || "change-refresh-in-production";
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "7d";
const JWT_REFRESH_EXPIRES_IN = process.env.JWT_REFRESH_EXPIRES_IN || "30d";
// ─── Token Generation ─────────────────────────────────────────────────────────
function generateAccessToken(payload) {
    return jsonwebtoken_1.default.sign(payload, JWT_SECRET, {
        expiresIn: JWT_EXPIRES_IN,
        issuer: "ventsafe",
        audience: "ventsafe-client",
    });
}
function generateRefreshToken(payload) {
    return jsonwebtoken_1.default.sign(payload, JWT_REFRESH_SECRET, {
        expiresIn: JWT_REFRESH_EXPIRES_IN,
        issuer: "ventsafe",
        audience: "ventsafe-client",
    });
}
function generateTokenPair(payload) {
    return {
        token: generateAccessToken(payload),
        refreshToken: generateRefreshToken(payload),
    };
}
// ─── Token Verification ───────────────────────────────────────────────────────
function verifyAccessToken(token) {
    return jsonwebtoken_1.default.verify(token, JWT_SECRET, {
        issuer: "ventsafe",
        audience: "ventsafe-client",
    });
}
function verifyRefreshToken(token) {
    return jsonwebtoken_1.default.verify(token, JWT_REFRESH_SECRET, {
        issuer: "ventsafe",
        audience: "ventsafe-client",
    });
}
// ─── Token Blacklisting (Redis) ───────────────────────────────────────────────
async function blacklistToken(token, expiresAt) {
    const ttl = Math.max(expiresAt - Math.floor(Date.now() / 1000), 0);
    if (ttl > 0) {
        await redis_1.redis.set(`blacklist:${token}`, "1", ttl);
        logger_1.default.debug("Token blacklisted", { ttl });
    }
}
async function isTokenBlacklisted(token) {
    return redis_1.redis.exists(`blacklist:${token}`);
}
function summarizeUserAgent(ua) {
    if (!ua)
        return "Unknown device";
    let browser = "Browser";
    if (ua.includes("Edg/"))
        browser = "Edge";
    else if (ua.includes("OPR/") || ua.includes("Opera"))
        browser = "Opera";
    else if (ua.includes("Chrome/"))
        browser = "Chrome";
    else if (ua.includes("Firefox/"))
        browser = "Firefox";
    else if (ua.includes("Safari/"))
        browser = "Safari";
    let os = "Device";
    if (ua.includes("Windows"))
        os = "Windows";
    else if (ua.includes("iPhone") || ua.includes("iPad"))
        os = "iOS";
    else if (ua.includes("Android"))
        os = "Android";
    else if (ua.includes("Mac OS X"))
        os = "macOS";
    else if (ua.includes("Linux"))
        os = "Linux";
    return `${browser} on ${os}`;
}
async function saveRefreshToken(userId, refreshToken, ipAddress, userAgent, sessionId) {
    const tokenHash = crypto_1.default
        .createHash("sha256")
        .update(refreshToken)
        .digest("hex");
    const id = sessionId || crypto_1.default.randomUUID();
    const decoded = verifyRefreshToken(refreshToken);
    const expiresAt = new Date((decoded.exp || 0) * 1000);
    await (0, database_1.query)(`INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, ip_address, user_agent)
     VALUES ($1, $2, $3, $4, $5, $6)`, [id, userId, tokenHash, expiresAt, ipAddress, userAgent]);
    return id;
}
async function validateRefreshToken(refreshToken) {
    const tokenHash = crypto_1.default
        .createHash("sha256")
        .update(refreshToken)
        .digest("hex");
    const record = await (0, database_1.queryOne)(`SELECT id FROM refresh_tokens
     WHERE token_hash = $1
       AND is_revoked = FALSE
       AND expires_at > NOW()`, [tokenHash]);
    return record;
}
async function rotateSessionRefreshToken(sessionId, newRefreshToken, ipAddress, userAgent) {
    const tokenHash = crypto_1.default
        .createHash("sha256")
        .update(newRefreshToken)
        .digest("hex");
    const decoded = verifyRefreshToken(newRefreshToken);
    const expiresAt = new Date((decoded.exp || 0) * 1000);
    await (0, database_1.query)(`UPDATE refresh_tokens
     SET token_hash = $2,
         expires_at = $3,
         ip_address = COALESCE($4, ip_address),
         user_agent = COALESCE($5, user_agent)
     WHERE id = $1 AND is_revoked = FALSE`, [sessionId, tokenHash, expiresAt, ipAddress ?? null, userAgent ?? null]);
}
async function getActiveUserSessions(userId, currentSessionId, currentRefreshToken) {
    const currentHash = currentRefreshToken
        ? crypto_1.default.createHash("sha256").update(currentRefreshToken).digest("hex")
        : null;
    const rows = await (0, database_1.query)(`SELECT id, token_hash, ip_address, user_agent, created_at, expires_at
     FROM refresh_tokens
     WHERE user_id = $1
       AND is_revoked = FALSE
       AND expires_at > NOW()
     ORDER BY created_at DESC`, [userId]);
    return rows.map((row) => ({
        id: row.id,
        ipAddress: row.ip_address,
        userAgent: row.user_agent,
        deviceLabel: summarizeUserAgent(row.user_agent),
        createdAt: new Date(row.created_at).toISOString(),
        expiresAt: new Date(row.expires_at).toISOString(),
        isCurrent: (!!currentSessionId && row.id === currentSessionId) ||
            (!!currentHash && row.token_hash === currentHash),
    }));
}
async function revokeUserSessionById(userId, sessionId) {
    const rows = await (0, database_1.query)(`UPDATE refresh_tokens
     SET is_revoked = TRUE
     WHERE id = $1 AND user_id = $2 AND is_revoked = FALSE
     RETURNING id`, [sessionId, userId]);
    return rows.length > 0;
}
async function revokeRefreshToken(refreshToken) {
    const tokenHash = crypto_1.default
        .createHash("sha256")
        .update(refreshToken)
        .digest("hex");
    await (0, database_1.query)(`UPDATE refresh_tokens SET is_revoked = TRUE WHERE token_hash = $1`, [tokenHash]);
}
async function revokeAllUserTokens(userId) {
    await (0, database_1.query)(`UPDATE refresh_tokens SET is_revoked = TRUE WHERE user_id = $1`, [userId]);
    await (0, database_1.query)(`UPDATE users SET token_version = COALESCE(token_version, 0) + 1, updated_at = NOW() WHERE id = $1`, [userId]);
}
//# sourceMappingURL=jwt.js.map
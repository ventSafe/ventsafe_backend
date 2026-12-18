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
// ─── Refresh Token Persistence (PostgreSQL) ───────────────────────────────────
async function saveRefreshToken(userId, refreshToken, ipAddress, userAgent) {
    const tokenHash = crypto_1.default
        .createHash("sha256")
        .update(refreshToken)
        .digest("hex");
    // Parse expiry from token
    const decoded = verifyRefreshToken(refreshToken);
    const expiresAt = new Date((decoded.exp || 0) * 1000);
    await (0, database_1.query)(`INSERT INTO refresh_tokens (user_id, token_hash, expires_at, ip_address, user_agent)
     VALUES ($1, $2, $3, $4, $5)`, [userId, tokenHash, expiresAt, ipAddress, userAgent]);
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
    return !!record;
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
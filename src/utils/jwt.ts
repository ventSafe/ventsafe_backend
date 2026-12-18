import jwt from "jsonwebtoken";
import crypto from "crypto";
import { JWTPayload, JWTTokenPair } from "../types";
import { query, queryOne } from "../config/database";
import { redis } from "../config/redis";
import logger from "../utils/logger";

const JWT_SECRET = process.env.JWT_SECRET || "change-me-in-production";
const JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET || "change-refresh-in-production";
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "7d";
const JWT_REFRESH_EXPIRES_IN = process.env.JWT_REFRESH_EXPIRES_IN || "30d";

// ─── Token Generation ─────────────────────────────────────────────────────────

export function generateAccessToken(
  payload: Omit<JWTPayload, "iat" | "exp">,
): string {
  return jwt.sign(payload, JWT_SECRET, {
    expiresIn: JWT_EXPIRES_IN as jwt.SignOptions["expiresIn"],
    issuer: "ventsafe",
    audience: "ventsafe-client",
  });
}

export function generateRefreshToken(
  payload: Omit<JWTPayload, "iat" | "exp">,
): string {
  return jwt.sign(payload, JWT_REFRESH_SECRET, {
    expiresIn: JWT_REFRESH_EXPIRES_IN as jwt.SignOptions["expiresIn"],
    issuer: "ventsafe",
    audience: "ventsafe-client",
  });
}

export function generateTokenPair(
  payload: Omit<JWTPayload, "iat" | "exp">,
): JWTTokenPair {
  return {
    token: generateAccessToken(payload),
    refreshToken: generateRefreshToken(payload),
  };
}

// ─── Token Verification ───────────────────────────────────────────────────────

export function verifyAccessToken(token: string): JWTPayload {
  return jwt.verify(token, JWT_SECRET, {
    issuer: "ventsafe",
    audience: "ventsafe-client",
  }) as JWTPayload;
}

export function verifyRefreshToken(token: string): JWTPayload {
  return jwt.verify(token, JWT_REFRESH_SECRET, {
    issuer: "ventsafe",
    audience: "ventsafe-client",
  }) as JWTPayload;
}

// ─── Token Blacklisting (Redis) ───────────────────────────────────────────────

export async function blacklistToken(
  token: string,
  expiresAt: number,
): Promise<void> {
  const ttl = Math.max(expiresAt - Math.floor(Date.now() / 1000), 0);
  if (ttl > 0) {
    await redis.set(`blacklist:${token}`, "1", ttl);
    logger.debug("Token blacklisted", { ttl });
  }
}

export async function isTokenBlacklisted(token: string): Promise<boolean> {
  return redis.exists(`blacklist:${token}`);
}

// ─── Refresh Token Persistence (PostgreSQL) ───────────────────────────────────

export async function saveRefreshToken(
  userId: string,
  refreshToken: string,
  ipAddress?: string,
  userAgent?: string,
): Promise<void> {
  const tokenHash = crypto
    .createHash("sha256")
    .update(refreshToken)
    .digest("hex");

  // Parse expiry from token
  const decoded = verifyRefreshToken(refreshToken);
  const expiresAt = new Date((decoded.exp || 0) * 1000);

  await query(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at, ip_address, user_agent)
     VALUES ($1, $2, $3, $4, $5)`,
    [userId, tokenHash, expiresAt, ipAddress, userAgent],
  );
}

export async function validateRefreshToken(
  refreshToken: string,
): Promise<boolean> {
  const tokenHash = crypto
    .createHash("sha256")
    .update(refreshToken)
    .digest("hex");

  const record = await queryOne(
    `SELECT id FROM refresh_tokens
     WHERE token_hash = $1
       AND is_revoked = FALSE
       AND expires_at > NOW()`,
    [tokenHash],
  );

  return !!record;
}

export async function revokeRefreshToken(refreshToken: string): Promise<void> {
  const tokenHash = crypto
    .createHash("sha256")
    .update(refreshToken)
    .digest("hex");

  await query(
    `UPDATE refresh_tokens SET is_revoked = TRUE WHERE token_hash = $1`,
    [tokenHash],
  );
}

export async function revokeAllUserTokens(userId: string): Promise<void> {
  await query(
    `UPDATE refresh_tokens SET is_revoked = TRUE WHERE user_id = $1`,
    [userId],
  );
  await query(
    `UPDATE users SET token_version = COALESCE(token_version, 0) + 1, updated_at = NOW() WHERE id = $1`,
    [userId],
  );
}

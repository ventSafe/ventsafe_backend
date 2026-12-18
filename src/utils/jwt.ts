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

export interface UserSessionInfo {
  id: string;
  ipAddress: string | null;
  userAgent: string | null;
  deviceLabel: string;
  createdAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

function summarizeUserAgent(ua: string | null): string {
  if (!ua) return "Unknown device";
  let browser = "Browser";
  if (ua.includes("Edg/")) browser = "Edge";
  else if (ua.includes("OPR/") || ua.includes("Opera")) browser = "Opera";
  else if (ua.includes("Chrome/")) browser = "Chrome";
  else if (ua.includes("Firefox/")) browser = "Firefox";
  else if (ua.includes("Safari/")) browser = "Safari";

  let os = "Device";
  if (ua.includes("Windows")) os = "Windows";
  else if (ua.includes("iPhone") || ua.includes("iPad")) os = "iOS";
  else if (ua.includes("Android")) os = "Android";
  else if (ua.includes("Mac OS X")) os = "macOS";
  else if (ua.includes("Linux")) os = "Linux";

  return `${browser} on ${os}`;
}

export async function saveRefreshToken(
  userId: string,
  refreshToken: string,
  ipAddress?: string,
  userAgent?: string,
  sessionId?: string,
): Promise<string> {
  const tokenHash = crypto
    .createHash("sha256")
    .update(refreshToken)
    .digest("hex");

  const id = sessionId || crypto.randomUUID();
  const decoded = verifyRefreshToken(refreshToken);
  const expiresAt = new Date((decoded.exp || 0) * 1000);

  await query(
    `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, ip_address, user_agent)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [id, userId, tokenHash, expiresAt, ipAddress, userAgent],
  );

  return id;
}

export async function validateRefreshToken(
  refreshToken: string,
): Promise<{ id: string } | null> {
  const tokenHash = crypto
    .createHash("sha256")
    .update(refreshToken)
    .digest("hex");

  const record = await queryOne<{ id: string }>(
    `SELECT id FROM refresh_tokens
     WHERE token_hash = $1
       AND is_revoked = FALSE
       AND expires_at > NOW()`,
    [tokenHash],
  );

  return record;
}

export async function rotateSessionRefreshToken(
  sessionId: string,
  newRefreshToken: string,
  ipAddress?: string,
  userAgent?: string,
): Promise<void> {
  const tokenHash = crypto
    .createHash("sha256")
    .update(newRefreshToken)
    .digest("hex");

  const decoded = verifyRefreshToken(newRefreshToken);
  const expiresAt = new Date((decoded.exp || 0) * 1000);

  await query(
    `UPDATE refresh_tokens
     SET token_hash = $2,
         expires_at = $3,
         ip_address = COALESCE($4, ip_address),
         user_agent = COALESCE($5, user_agent)
     WHERE id = $1 AND is_revoked = FALSE`,
    [sessionId, tokenHash, expiresAt, ipAddress ?? null, userAgent ?? null],
  );
}

export async function getActiveUserSessions(
  userId: string,
  currentSessionId?: string,
  currentRefreshToken?: string,
): Promise<UserSessionInfo[]> {
  const currentHash = currentRefreshToken
    ? crypto.createHash("sha256").update(currentRefreshToken).digest("hex")
    : null;

  const rows = await query<{
    id: string;
    token_hash: string;
    ip_address: string | null;
    user_agent: string | null;
    created_at: Date;
    expires_at: Date;
  }>(
    `SELECT id, token_hash, ip_address, user_agent, created_at, expires_at
     FROM refresh_tokens
     WHERE user_id = $1
       AND is_revoked = FALSE
       AND expires_at > NOW()
     ORDER BY created_at DESC`,
    [userId],
  );

  return rows.map((row) => ({
    id: row.id,
    ipAddress: row.ip_address,
    userAgent: row.user_agent,
    deviceLabel: summarizeUserAgent(row.user_agent),
    createdAt: new Date(row.created_at).toISOString(),
    expiresAt: new Date(row.expires_at).toISOString(),
    isCurrent:
      (!!currentSessionId && row.id === currentSessionId) ||
      (!!currentHash && row.token_hash === currentHash),
  }));
}

export async function revokeUserSessionById(
  userId: string,
  sessionId: string,
): Promise<boolean> {
  const rows = await query<{ id: string }>(
    `UPDATE refresh_tokens
     SET is_revoked = TRUE
     WHERE id = $1 AND user_id = $2 AND is_revoked = FALSE
     RETURNING id`,
    [sessionId, userId],
  );
  return rows.length > 0;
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

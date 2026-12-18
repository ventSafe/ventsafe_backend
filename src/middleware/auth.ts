import { Request, Response, NextFunction } from "express";
import { verifyAccessToken, isTokenBlacklisted } from "../utils/jwt";
import { queryOne } from "../config/database";
import { AppError, JWTPayload } from "../types";
import logger from "../utils/logger";

// ─── JWT Auth Middleware ───────────────────────────────────────────────────────

export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    let token = "";

    if (authHeader && authHeader.startsWith("Bearer ")) {
      token = authHeader.slice(7);
    } else if (req.cookies && req.cookies["ventsafe-token"]) {
      token = req.cookies["ventsafe-token"];
    }

    if (!token) {
      throw new AppError(
        "Authentication token missing. Please log in.",
        401,
        "MISSING_TOKEN",
      );
    }

    // Check blacklist first (for logged-out tokens)
    const blacklisted = await isTokenBlacklisted(token);
    if (blacklisted) {
      throw new AppError(
        "Token has been invalidated. Please log in again.",
        401,
        "TOKEN_REVOKED",
      );
    }

    // Verify token signature and expiry
    let payload: JWTPayload;
    try {
      payload = verifyAccessToken(token);
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : "Unknown error";
      if (errorMessage.includes("expired")) {
        throw new AppError(
          "Token has expired. Please refresh your session.",
          401,
          "TOKEN_EXPIRED",
        );
      }
      throw new AppError("Invalid token.", 401, "INVALID_TOKEN");
    }

    // Verify user is still active and session hasn't been globally or individually revoked
    const userState = await queryOne<{
      is_active: boolean;
      token_version: number;
      session_revoked: boolean | null;
      session_expires_at: Date | null;
    }>(
      `SELECT u.is_active,
              COALESCE(u.token_version, 0) AS token_version,
              rt.is_revoked AS session_revoked,
              rt.expires_at AS session_expires_at
       FROM users u
       LEFT JOIN refresh_tokens rt
         ON rt.id = $2::uuid AND rt.user_id = u.id
       WHERE u.id = $1`,
      [payload.userId, payload.sessionId ?? null],
    );
    if (!userState || !userState.is_active) {
      throw new AppError(
        "Account is inactive or has been deleted.",
        401,
        "TOKEN_REVOKED",
      );
    }
    if ((payload.tokenVersion ?? 0) < userState.token_version) {
      throw new AppError(
        "Session has been logged out from all devices. Please log in again.",
        401,
        "TOKEN_REVOKED",
      );
    }
    if (
      payload.sessionId &&
      (userState.session_revoked !== false ||
        !userState.session_expires_at ||
        new Date(userState.session_expires_at) <= new Date())
    ) {
      throw new AppError(
        "This device session has been logged out. Please log in again.",
        401,
        "TOKEN_REVOKED",
      );
    }

    // Attach user info to request
    req.user = payload;

    logger.debug("Request authenticated", {
      userId: payload.userId,
      role: payload.role,
    });
    next();
  } catch (error) {
    next(error);
  }
}

// ─── Optional Auth Middleware (doesn't fail if no token) ─────────────────────

export async function optionalAuthenticate(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
      return next();
    }

    const token = authHeader.slice(7);
    const blacklisted = await isTokenBlacklisted(token);
    if (blacklisted) return next();

    const payload = verifyAccessToken(token);
    req.user = payload;
  } catch {
    // Silently ignore auth failures for optional routes
  }
  next();
}

// ─── Role Guard Middleware ────────────────────────────────────────────────────

export function requireRole(...roles: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new AppError("Not authenticated.", 401, "UNAUTHENTICATED"));
    }

    if (!roles.includes(req.user.role)) {
      return next(
        new AppError(
          `Access denied. Required role: ${roles.join(" or ")}.`,
          403,
          "INSUFFICIENT_ROLE",
        ),
      );
    }

    next();
  };
}

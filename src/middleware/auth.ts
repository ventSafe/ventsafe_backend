import { Request, Response, NextFunction } from "express";
import { verifyAccessToken, isTokenBlacklisted } from "../utils/jwt";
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

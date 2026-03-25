import { Request, Response, NextFunction } from "express";
import { AppError } from "../types";
import logger from "../utils/logger";

export function errorHandler(
  error: Error | AppError,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  // Log the error
  logger.error("Request error", {
    message: error.message,
    stack: process.env.NODE_ENV === "development" ? error.stack : undefined,
    path: req.path,
    method: req.method,
    ip: req.ip,
  });

  // Handle known app errors
  if (error instanceof AppError) {
    res.status(error.statusCode).json({
      success: false,
      error: error.message,
      code: error.code,
      statusCode: error.statusCode,
    });
    return;
  }

  // Handle JWT errors
  if (error.name === "JsonWebTokenError") {
    res.status(401).json({
      success: false,
      error: "Invalid token",
      code: "INVALID_TOKEN",
      statusCode: 401,
    });
    return;
  }

  if (error.name === "TokenExpiredError") {
    res.status(401).json({
      success: false,
      error: "Token expired",
      code: "TOKEN_EXPIRED",
      statusCode: 401,
    });
    return;
  }

  // Handle PostgreSQL errors
  const pgError = error as NodeJS.ErrnoException;
  if (pgError.code === "23505") {
    res.status(409).json({
      success: false,
      error: "Resource already exists",
      code: "DUPLICATE_RESOURCE",
      statusCode: 409,
    });
    return;
  }

  if (pgError.code === "23503") {
    res.status(400).json({
      success: false,
      error: "Referenced resource not found",
      code: "FOREIGN_KEY_VIOLATION",
      statusCode: 400,
    });
    return;
  }

  // Unknown errors — don't leak internals in production
  res.status(500).json({
    success: false,
    error:
      process.env.NODE_ENV === "development"
        ? error.message
        : "Internal server error",
    statusCode: 500,
  });
}

export function notFound(req: Request, res: Response): void {
  res.status(404).json({
    success: false,
    error: `Route ${req.method} ${req.path} not found`,
    statusCode: 404,
  });
}

"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.errorHandler = errorHandler;
exports.notFound = notFound;
const types_1 = require("../types");
const logger_1 = __importDefault(require("../utils/logger"));
function errorHandler(error, req, res, _next) {
    // Log the error
    logger_1.default.error("Request error", {
        message: error.message,
        stack: process.env.NODE_ENV === "development" ? error.stack : undefined,
        path: req.path,
        method: req.method,
        ip: req.ip,
    });
    // Handle known app errors
    if (error instanceof types_1.AppError) {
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
    const pgError = error;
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
        error: process.env.NODE_ENV === "development"
            ? error.message
            : "Internal server error",
        statusCode: 500,
    });
}
function notFound(req, res) {
    res.status(404).json({
        success: false,
        error: `Route ${req.method} ${req.path} not found`,
        statusCode: 404,
    });
}
//# sourceMappingURL=errorHandler.js.map
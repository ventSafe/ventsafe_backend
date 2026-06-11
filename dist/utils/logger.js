"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const winston_1 = __importDefault(require("winston"));
const path_1 = __importDefault(require("path"));
const { combine, timestamp, errors, json, colorize, simple } = winston_1.default.format;
const isDev = process.env.NODE_ENV !== "production";
const logger = winston_1.default.createLogger({
    level: process.env.LOG_LEVEL || "info",
    format: combine(timestamp({ format: "YYYY-MM-DD HH:mm:ss" }), errors({ stack: true }), json()),
    defaultMeta: { service: "ventsafe-api" },
    transports: [
        // Write errors to error.log
        new winston_1.default.transports.File({
            filename: path_1.default.join(process.cwd(), "logs", "error.log"),
            level: "error",
            maxsize: 10 * 1024 * 1024, // 10MB
            maxFiles: 5,
        }),
        // Write all logs to combined.log
        new winston_1.default.transports.File({
            filename: path_1.default.join(process.cwd(), "logs", "combined.log"),
            maxsize: 10 * 1024 * 1024,
            maxFiles: 10,
        }),
    ],
});
// Always log to stdout (required for Render/cloud platforms to capture logs)
// Use pretty colorized format in dev, plain JSON in production
logger.add(new winston_1.default.transports.Console({
    format: isDev
        ? combine(colorize(), simple())
        : combine(timestamp({ format: "YYYY-MM-DD HH:mm:ss" }), errors({ stack: true }), json()),
}));
exports.default = logger;
//# sourceMappingURL=logger.js.map
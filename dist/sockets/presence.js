"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.markUserOnline = markUserOnline;
exports.markUserOffline = markUserOffline;
exports.isUserOnline = isUserOnline;
const redis_1 = require("../config/redis");
const database_1 = __importDefault(require("../config/database"));
const logger_1 = __importDefault(require("../utils/logger"));
/**
 * Marks a user as online in DB and stores their socketId in Redis.
 */
async function markUserOnline(userId, socketId) {
    try {
        if ((0, redis_1.isRedisAvailable)()) {
            const redis = (0, redis_1.getRedisClient)();
            // Use a Set to handle multiple tabs/devices per user
            await redis.sAdd(`user:sockets:${userId}`, socketId);
            // Set an expiration so it cleans up if server crashes (e.g., 24h)
            await redis.expire(`user:sockets:${userId}`, 86400);
        }
        // Update DB
        await database_1.default.query(`UPDATE users SET is_online = true, last_seen = NOW() WHERE id = $1`, [userId]);
    }
    catch (error) {
        logger_1.default.error("Failed to mark user online", { error, userId });
    }
}
/**
 * Removes socketId from Redis and marks user offline if no active sockets left.
 */
async function markUserOffline(userId, socketId) {
    try {
        let activeSockets = 0;
        if ((0, redis_1.isRedisAvailable)()) {
            const redis = (0, redis_1.getRedisClient)();
            await redis.sRem(`user:sockets:${userId}`, socketId);
            // Check if user has any other active connections
            activeSockets = await redis.sCard(`user:sockets:${userId}`);
        }
        if (activeSockets === 0) {
            await database_1.default.query(`UPDATE users SET is_online = false, last_seen = NOW() WHERE id = $1`, [userId]);
        }
    }
    catch (error) {
        logger_1.default.error("Failed to mark user offline", { error, userId });
    }
}
/**
 * Checks if a user is currently online (has active WebSocket connections)
 */
async function isUserOnline(userId) {
    try {
        if (!(0, redis_1.isRedisAvailable)()) {
            const result = await database_1.default.query(`SELECT is_online FROM users WHERE id = $1`, [userId]);
            return Boolean(result.rows[0]?.is_online);
        }
        const redis = (0, redis_1.getRedisClient)();
        const activeSockets = await redis.sCard(`user:sockets:${userId}`);
        return activeSockets > 0;
    }
    catch (error) {
        logger_1.default.error("Failed to check if user online", { error, userId });
        return false;
    }
}
//# sourceMappingURL=presence.js.map
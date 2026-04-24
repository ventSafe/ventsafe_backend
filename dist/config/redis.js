"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.redis = void 0;
exports.initRedis = initRedis;
exports.getRedisClient = getRedisClient;
exports.checkRedisConnection = checkRedisConnection;
const redis_1 = require("redis");
const logger_1 = __importDefault(require("../utils/logger"));
let redisClient;
async function initRedis() {
    redisClient = (0, redis_1.createClient)({
        url: process.env.REDIS_URL || "redis://localhost:6379",
        socket: {
            reconnectStrategy: (retries) => {
                if (retries > 10) {
                    logger_1.default.error("Redis: Too many reconnection attempts, giving up");
                    return new Error("Redis max retries exceeded");
                }
                return Math.min(retries * 100, 3000); // Exponential backoff, max 3s
            },
        },
    });
    redisClient.on("connect", () => logger_1.default.info("Redis: Connected"));
    redisClient.on("ready", () => logger_1.default.info("Redis: Ready"));
    redisClient.on("error", (err) => logger_1.default.error("Redis error", { error: err.message }));
    redisClient.on("reconnecting", () => logger_1.default.warn("Redis: Reconnecting..."));
    await redisClient.connect();
    return redisClient;
}
function getRedisClient() {
    if (!redisClient) {
        throw new Error("Redis client not initialized. Call initRedis() first.");
    }
    return redisClient;
}
// ─── Redis Helper Methods ─────────────────────────────────────────────────────
exports.redis = {
    async set(key, value, ttlSeconds) {
        const client = getRedisClient();
        if (ttlSeconds) {
            await client.setEx(key, ttlSeconds, value);
        }
        else {
            await client.set(key, value);
        }
    },
    async get(key) {
        return getRedisClient().get(key);
    },
    async del(key) {
        await getRedisClient().del(key);
    },
    async exists(key) {
        const result = await getRedisClient().exists(key);
        return result === 1;
    },
    async setJSON(key, value, ttlSeconds) {
        await exports.redis.set(key, JSON.stringify(value), ttlSeconds);
    },
    async getJSON(key) {
        const value = await exports.redis.get(key);
        if (!value)
            return null;
        try {
            return JSON.parse(value);
        }
        catch {
            return null;
        }
    },
    async incr(key) {
        return getRedisClient().incr(key);
    },
    async expire(key, ttlSeconds) {
        await getRedisClient().expire(key, ttlSeconds);
    },
};
async function checkRedisConnection() {
    try {
        await getRedisClient().ping();
        logger_1.default.info("Redis: Health check passed");
        return true;
    }
    catch (error) {
        logger_1.default.error("Redis: Health check failed", {
            error: error.message,
        });
        return false;
    }
}
exports.default = exports.redis;
//# sourceMappingURL=redis.js.map
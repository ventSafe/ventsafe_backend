"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.redis = void 0;
exports.initRedis = initRedis;
exports.getRedisClient = getRedisClient;
exports.isRedisAvailable = isRedisAvailable;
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
// ─── Availability Check ───────────────────────────────────────────────────────
// node-redis exposes isReady on the client once connected; this stays false
// if init failed at boot, or after reconnection attempts are exhausted.
function isRedisAvailable() {
    return !!redisClient && redisClient.isReady;
}
// ─── Redis Helper Methods (fail-open) ─────────────────────────────────────────
// Every method below swallows Redis errors instead of throwing, so a Redis
// outage degrades caching/rate-limiting/blacklisting instead of 500ing every
// route that happens to touch Redis. Each catch logs a warning so outages are
// still visible in your logs — they just stop being fatal.
exports.redis = {
    async set(key, value, ttlSeconds) {
        if (!isRedisAvailable()) {
            logger_1.default.warn("Redis unavailable — skipping set()", { key });
            return;
        }
        try {
            if (ttlSeconds) {
                await redisClient.setEx(key, ttlSeconds, value);
            }
            else {
                await redisClient.set(key, value);
            }
        }
        catch (error) {
            logger_1.default.warn("Redis set() failed — continuing without cache", {
                key,
                error: error.message,
            });
        }
    },
    async get(key) {
        if (!isRedisAvailable()) {
            logger_1.default.warn("Redis unavailable — skipping get()", { key });
            return null;
        }
        try {
            return await redisClient.get(key);
        }
        catch (error) {
            logger_1.default.warn("Redis get() failed — continuing without cache", {
                key,
                error: error.message,
            });
            return null;
        }
    },
    async del(key) {
        if (!isRedisAvailable())
            return;
        try {
            await redisClient.del(key);
        }
        catch (error) {
            logger_1.default.warn("Redis del() failed", {
                key,
                error: error.message,
            });
        }
    },
    async exists(key) {
        if (!isRedisAvailable()) {
            logger_1.default.warn("Redis unavailable — treating key as not-blacklisted", {
                key,
            });
            return false;
        }
        try {
            const result = await redisClient.exists(key);
            return result === 1;
        }
        catch (error) {
            logger_1.default.warn("Redis exists() failed — failing open", {
                key,
                error: error.message,
            });
            return false;
        }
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
        if (!isRedisAvailable())
            return 0;
        try {
            return await redisClient.incr(key);
        }
        catch (error) {
            logger_1.default.warn("Redis incr() failed", {
                key,
                error: error.message,
            });
            return 0;
        }
    },
    async expire(key, ttlSeconds) {
        if (!isRedisAvailable())
            return;
        try {
            await redisClient.expire(key, ttlSeconds);
        }
        catch (error) {
            logger_1.default.warn("Redis expire() failed", {
                key,
                error: error.message,
            });
        }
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
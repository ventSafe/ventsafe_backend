import { createClient, RedisClientType } from "redis";
import logger from "../utils/logger";

let redisClient: RedisClientType;

export async function initRedis(): Promise<RedisClientType> {
  redisClient = createClient({
    url: process.env.REDIS_URL || "redis://localhost:6379",
    socket: {
      reconnectStrategy: (retries) => {
        if (retries > 10) {
          logger.error("Redis: Too many reconnection attempts, giving up");
          return new Error("Redis max retries exceeded");
        }
        return Math.min(retries * 100, 3000); // Exponential backoff, max 3s
      },
    },
  }) as RedisClientType;

  redisClient.on("connect", () => logger.info("Redis: Connected"));
  redisClient.on("ready", () => logger.info("Redis: Ready"));
  redisClient.on("error", (err) =>
    logger.error("Redis error", { error: err.message }),
  );
  redisClient.on("reconnecting", () => logger.warn("Redis: Reconnecting..."));

  await redisClient.connect();
  return redisClient;
}

export function getRedisClient(): RedisClientType {
  if (!redisClient) {
    throw new Error("Redis client not initialized. Call initRedis() first.");
  }
  return redisClient;
}

// ─── Availability Check ───────────────────────────────────────────────────────
// node-redis exposes isReady on the client once connected; this stays false
// if init failed at boot, or after reconnection attempts are exhausted.

export function isRedisAvailable(): boolean {
  return !!redisClient && redisClient.isReady;
}

// ─── Redis Helper Methods (fail-open) ─────────────────────────────────────────
// Every method below swallows Redis errors instead of throwing, so a Redis
// outage degrades caching/rate-limiting/blacklisting instead of 500ing every
// route that happens to touch Redis. Each catch logs a warning so outages are
// still visible in your logs — they just stop being fatal.

export const redis = {
  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    if (!isRedisAvailable()) {
      logger.warn("Redis unavailable — skipping set()", { key });
      return;
    }
    try {
      if (ttlSeconds) {
        await redisClient.setEx(key, ttlSeconds, value);
      } else {
        await redisClient.set(key, value);
      }
    } catch (error) {
      logger.warn("Redis set() failed — continuing without cache", {
        key,
        error: (error as Error).message,
      });
    }
  },

  async get(key: string): Promise<string | null> {
    if (!isRedisAvailable()) {
      logger.warn("Redis unavailable — skipping get()", { key });
      return null;
    }
    try {
      return await redisClient.get(key);
    } catch (error) {
      logger.warn("Redis get() failed — continuing without cache", {
        key,
        error: (error as Error).message,
      });
      return null;
    }
  },

  async del(key: string): Promise<void> {
    if (!isRedisAvailable()) return;
    try {
      await redisClient.del(key);
    } catch (error) {
      logger.warn("Redis del() failed", {
        key,
        error: (error as Error).message,
      });
    }
  },

  async exists(key: string): Promise<boolean> {
    if (!isRedisAvailable()) {
      logger.warn("Redis unavailable — treating key as not-blacklisted", {
        key,
      });
      return false;
    }
    try {
      const result = await redisClient.exists(key);
      return result === 1;
    } catch (error) {
      logger.warn("Redis exists() failed — failing open", {
        key,
        error: (error as Error).message,
      });
      return false;
    }
  },

  async setJSON<T>(key: string, value: T, ttlSeconds?: number): Promise<void> {
    await redis.set(key, JSON.stringify(value), ttlSeconds);
  },

  async getJSON<T>(key: string): Promise<T | null> {
    const value = await redis.get(key);
    if (!value) return null;
    try {
      return JSON.parse(value) as T;
    } catch {
      return null;
    }
  },

  async incr(key: string): Promise<number> {
    if (!isRedisAvailable()) return 0;
    try {
      return await redisClient.incr(key);
    } catch (error) {
      logger.warn("Redis incr() failed", {
        key,
        error: (error as Error).message,
      });
      return 0;
    }
  },

  async expire(key: string, ttlSeconds: number): Promise<void> {
    if (!isRedisAvailable()) return;
    try {
      await redisClient.expire(key, ttlSeconds);
    } catch (error) {
      logger.warn("Redis expire() failed", {
        key,
        error: (error as Error).message,
      });
    }
  },
};

export async function checkRedisConnection(): Promise<boolean> {
  try {
    await getRedisClient().ping();
    logger.info("Redis: Health check passed");
    return true;
  } catch (error) {
    logger.error("Redis: Health check failed", {
      error: (error as Error).message,
    });
    return false;
  }
}

export default redis;

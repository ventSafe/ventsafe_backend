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

// ─── Redis Helper Methods ─────────────────────────────────────────────────────

export const redis = {
  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    const client = getRedisClient();
    if (ttlSeconds) {
      await client.setEx(key, ttlSeconds, value);
    } else {
      await client.set(key, value);
    }
  },

  async get(key: string): Promise<string | null> {
    return getRedisClient().get(key);
  },

  async del(key: string): Promise<void> {
    await getRedisClient().del(key);
  },

  async exists(key: string): Promise<boolean> {
    const result = await getRedisClient().exists(key);
    return result === 1;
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
    return getRedisClient().incr(key);
  },

  async expire(key: string, ttlSeconds: number): Promise<void> {
    await getRedisClient().expire(key, ttlSeconds);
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

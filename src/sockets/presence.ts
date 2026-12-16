import { getRedisClient, isRedisAvailable } from "../config/redis";
import pool from "../config/database";
import logger from "../utils/logger";

/**
 * Marks a user as online in DB and stores their socketId in Redis.
 */
export async function markUserOnline(userId: string, socketId: string) {
  try {
    if (isRedisAvailable()) {
      const redis = getRedisClient();
      // Use a Set to handle multiple tabs/devices per user
      await redis.sAdd(`user:sockets:${userId}`, socketId);

      // Set an expiration so it cleans up if server crashes (e.g., 24h)
      await redis.expire(`user:sockets:${userId}`, 86400);
    }

    // Update DB
    await pool.query(
      `UPDATE users SET is_online = true, last_seen = NOW() WHERE id = $1`,
      [userId]
    );
  } catch (error) {
    logger.error("Failed to mark user online", { error, userId });
  }
}

/**
 * Removes socketId from Redis and marks user offline if no active sockets left.
 */
export async function markUserOffline(userId: string, socketId: string) {
  try {
    let activeSockets = 0;
    if (isRedisAvailable()) {
      const redis = getRedisClient();
      await redis.sRem(`user:sockets:${userId}`, socketId);

      // Check if user has any other active connections
      activeSockets = await redis.sCard(`user:sockets:${userId}`);
    }

    if (activeSockets === 0) {
      await pool.query(
        `UPDATE users SET is_online = false, last_seen = NOW() WHERE id = $1`,
        [userId]
      );
    }
  } catch (error) {
    logger.error("Failed to mark user offline", { error, userId });
  }
}

/**
 * Checks if a user is currently online (has active WebSocket connections)
 */
export async function isUserOnline(userId: string): Promise<boolean> {
  try {
    if (!isRedisAvailable()) {
      const result = await pool.query(
        `SELECT is_online FROM users WHERE id = $1`,
        [userId]
      );
      return Boolean(result.rows[0]?.is_online);
    }
    const redis = getRedisClient();
    const activeSockets = await redis.sCard(`user:sockets:${userId}`);
    return activeSockets > 0;
  } catch (error) {
    logger.error("Failed to check if user online", { error, userId });
    return false;
  }
}

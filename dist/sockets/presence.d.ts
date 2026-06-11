/**
 * Marks a user as online in DB and stores their socketId in Redis.
 */
export declare function markUserOnline(userId: string, socketId: string): Promise<void>;
/**
 * Removes socketId from Redis and marks user offline if no active sockets left.
 */
export declare function markUserOffline(userId: string, socketId: string): Promise<void>;
/**
 * Checks if a user is currently online (has active WebSocket connections)
 */
export declare function isUserOnline(userId: string): Promise<boolean>;
//# sourceMappingURL=presence.d.ts.map
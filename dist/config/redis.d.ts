import { RedisClientType } from "redis";
export declare function initRedis(): Promise<RedisClientType>;
export declare function getRedisClient(): RedisClientType;
export declare function isRedisAvailable(): boolean;
export declare const redis: {
    set(key: string, value: string, ttlSeconds?: number): Promise<void>;
    get(key: string): Promise<string | null>;
    del(key: string): Promise<void>;
    exists(key: string): Promise<boolean>;
    setJSON<T>(key: string, value: T, ttlSeconds?: number): Promise<void>;
    getJSON<T>(key: string): Promise<T | null>;
    incr(key: string): Promise<number>;
    expire(key: string, ttlSeconds: number): Promise<void>;
};
export declare function checkRedisConnection(): Promise<boolean>;
export default redis;
//# sourceMappingURL=redis.d.ts.map
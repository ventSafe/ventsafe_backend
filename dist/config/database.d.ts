import { Pool, PoolClient } from "pg";
declare const pool: Pool;
export declare function query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
export declare function queryOne<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T | null>;
export declare function withTransaction<T>(callback: (client: PoolClient) => Promise<T>): Promise<T>;
export declare function checkDatabaseConnection(): Promise<boolean>;
export { pool };
export default pool;
//# sourceMappingURL=database.d.ts.map
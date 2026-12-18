import { JWTPayload, JWTTokenPair } from "../types";
export declare function generateAccessToken(payload: Omit<JWTPayload, "iat" | "exp">): string;
export declare function generateRefreshToken(payload: Omit<JWTPayload, "iat" | "exp">): string;
export declare function generateTokenPair(payload: Omit<JWTPayload, "iat" | "exp">): JWTTokenPair;
export declare function verifyAccessToken(token: string): JWTPayload;
export declare function verifyRefreshToken(token: string): JWTPayload;
export declare function blacklistToken(token: string, expiresAt: number): Promise<void>;
export declare function isTokenBlacklisted(token: string): Promise<boolean>;
export interface UserSessionInfo {
    id: string;
    ipAddress: string | null;
    userAgent: string | null;
    deviceLabel: string;
    createdAt: string;
    expiresAt: string;
    isCurrent: boolean;
}
export declare function saveRefreshToken(userId: string, refreshToken: string, ipAddress?: string, userAgent?: string, sessionId?: string): Promise<string>;
export declare function validateRefreshToken(refreshToken: string): Promise<{
    id: string;
} | null>;
export declare function rotateSessionRefreshToken(sessionId: string, newRefreshToken: string, ipAddress?: string, userAgent?: string): Promise<void>;
export declare function getActiveUserSessions(userId: string, currentSessionId?: string, currentRefreshToken?: string): Promise<UserSessionInfo[]>;
export declare function revokeUserSessionById(userId: string, sessionId: string): Promise<boolean>;
export declare function revokeRefreshToken(refreshToken: string): Promise<void>;
export declare function revokeAllUserTokens(userId: string): Promise<void>;
//# sourceMappingURL=jwt.d.ts.map
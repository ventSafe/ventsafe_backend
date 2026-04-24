import { User, CreateUserPayload, PublicUser } from '../types';
export declare function createUser(payload: CreateUserPayload): Promise<User>;
export declare function updateSignupStatus(userId: string, status: 'keys_generated' | 'pin_set' | 'complete'): Promise<void>;
export declare function findUserById(id: string): Promise<User | null>;
export declare function findUserByAnonymousId(anonymousId: string): Promise<User | null>;
export declare function findUserByPublicKeyFingerprint(fingerprint: string): Promise<User | null>;
export declare function findUserByPublicKey(publicKey: string): Promise<User | null>;
export declare function updateUserOnlineStatus(userId: string, isOnline: boolean): Promise<void>;
export declare function updateLastSeen(userId: string): Promise<void>;
export declare function updateUser(userId: string, updates: Partial<Pick<User, 'anonymous_name' | 'is_online' | 'is_active'>>): Promise<User | null>;
export declare function saveBlockchainIdentity(userId: string, did: string, publicKey: string, network?: string): Promise<void>;
export declare function findBlockchainIdentity(userId: string): Promise<Record<string, unknown> | null>;
export declare function logAuthAction(action: string, success: boolean, options?: {
    userId?: string;
    anonymousId?: string;
    ipAddress?: string;
    userAgent?: string;
    failureReason?: string;
}): Promise<void>;
export declare function toPublicUser(user: User): PublicUser;
//# sourceMappingURL=userRepository.d.ts.map
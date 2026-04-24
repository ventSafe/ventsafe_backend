import { SignupRequest, SignupResponse, LoginRequest, LoginResponse } from "../types";
/**
 * Creates a new anonymous user account.
 *
 * Flow:
 * 1. Generate RSA-2048 key pair on the server
 * 2. Derive anonymous ID + DID from the public key
 * 3. Create user record in PostgreSQL (public key only — private key is returned once and never stored)
 * 4. Save blockchain identity (DID)
 * 5. Issue JWT + refresh token
 * 6. Return key pair to client (private key returned exactly once)
 */
export declare function signupService(data: SignupRequest, ipAddress?: string, userAgent?: string): Promise<SignupResponse>;
/**
 * Authenticates an existing user with their RSA key pair.
 *
 * Flow:
 * 1. Validate that both keys are valid PEM format
 * 2. Compute fingerprint from public key → look up user in DB
 * 3. Verify key pair via RSA challenge-response (private key only used in memory)
 * 4. Issue new JWT + refresh token
 * 5. Private key is immediately discarded — never logged, never stored
 */
export declare function loginService(data: LoginRequest, ipAddress?: string, userAgent?: string): Promise<LoginResponse>;
/**
 * Checks for existence of an account with a specific name and role.
 * Used for "Account Switching" UI to detect other roles.
 */
export declare function checkAssociatedAccountService(anonymousName: string, targetRole: string, currentUserId?: string): Promise<{
    exists: boolean;
}>;
//# sourceMappingURL=authService.d.ts.map
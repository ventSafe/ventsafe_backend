"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.signup = signup;
exports.login = login;
exports.refreshToken = refreshToken;
exports.logout = logout;
exports.logoutAll = logoutAll;
exports.getSessions = getSessions;
exports.revokeSession = revokeSession;
exports.getMe = getMe;
exports.verifyKeys = verifyKeys;
exports.deleteAccount = deleteAccount;
exports.pinConfirmed = pinConfirmed;
exports.checkAccount = checkAccount;
exports.heartbeat = heartbeat;
exports.checkAssociatedAccount = checkAssociatedAccount;
exports.updateAnonymousName = updateAnonymousName;
const authService_1 = require("../services/authService");
const keys_1 = require("../blockchain/keys");
const jwt_1 = require("../utils/jwt");
const userRepository_1 = require("../services/userRepository");
const database_1 = require("../config/database");
const types_1 = require("../types");
const logger_1 = __importDefault(require("../utils/logger"));
// ─── Helper ───────────────────────────────────────────────────────────────────
function sendSuccess(res, data, message, statusCode = 200) {
    return res.status(statusCode).json({
        success: true,
        data,
        message,
        statusCode,
    });
}
function getClientIP(req) {
    return (req.headers['x-forwarded-for']?.split(',')[0]?.trim() ||
        req.ip ||
        'unknown');
}
// ─── POST /auth/signup ────────────────────────────────────────────────────────
async function signup(req, res, next) {
    try {
        const { gender, agreeToTerms, publicKey } = req.body;
        if (!agreeToTerms) {
            throw new types_1.AppError('You must agree to the terms of service.', 400, 'TERMS_NOT_AGREED');
        }
        if (!publicKey || typeof publicKey !== 'string') {
            throw new types_1.AppError('Public key is required.', 400, 'MISSING_PUBLIC_KEY');
        }
        if (!['male', 'female'].includes(gender)) {
            throw new types_1.AppError('Gender must be "male" or "female".', 400, 'INVALID_GENDER');
        }
        const role = req.body.role === 'counsellor_pending' ? 'counsellor_pending' : 'student';
        const result = await (0, authService_1.signupService)({ publicKey, gender, agreeToTerms, role }, getClientIP(req), req.headers['user-agent']);
        // Set refresh token as httpOnly cookie
        res.cookie('refreshToken', result.refreshToken, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'strict',
            maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
        });
        // Also set a non-httpOnly cookie so Next.js middleware can detect auth state
        res.cookie('ventsafe-token', result.token, {
            httpOnly: false,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days — matches refresh token
        });
        return sendSuccess(res, {
            user: result.user,
            token: result.token,
        }, result.message, 201);
    }
    catch (error) {
        next(error);
    }
}
// ─── POST /auth/login ─────────────────────────────────────────────────────────
async function login(req, res, next) {
    try {
        const { publicKey, privateKey } = req.body;
        if (!publicKey || typeof publicKey !== 'string') {
            throw new types_1.AppError('Public key is required.', 400, 'MISSING_PUBLIC_KEY');
        }
        if (!privateKey || typeof privateKey !== 'string') {
            throw new types_1.AppError('Private key is required.', 400, 'MISSING_PRIVATE_KEY');
        }
        const result = await (0, authService_1.loginService)({ publicKey, privateKey }, getClientIP(req), req.headers['user-agent']);
        // Set refresh token as httpOnly cookie
        res.cookie('refreshToken', result.refreshToken, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'strict',
            maxAge: 30 * 24 * 60 * 60 * 1000,
        });
        // Also set a non-httpOnly cookie so Next.js middleware can detect auth state
        res.cookie('ventsafe-token', result.token, {
            httpOnly: false,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days — matches refresh token
        });
        return sendSuccess(res, {
            user: result.user,
            token: result.token,
            isNewUser: result.isNewUser,
        }, result.message);
    }
    catch (error) {
        next(error);
    }
}
// ─── POST /auth/refresh ───────────────────────────────────────────────────────
async function refreshToken(req, res, next) {
    try {
        // Accept from cookie or body
        const token = req.cookies?.refreshToken || req.body?.refreshToken;
        if (!token) {
            throw new types_1.AppError('Refresh token is required.', 401, 'MISSING_REFRESH_TOKEN');
        }
        // Verify JWT signature
        let payload;
        try {
            payload = (0, jwt_1.verifyRefreshToken)(token);
        }
        catch {
            throw new types_1.AppError('Invalid or expired refresh token.', 401, 'INVALID_REFRESH_TOKEN');
        }
        // Check DB for token validity (handles revocation)
        const sessionRecord = await (0, jwt_1.validateRefreshToken)(token);
        if (!sessionRecord) {
            throw new types_1.AppError('Refresh token has been revoked.', 401, 'REVOKED_REFRESH_TOKEN');
        }
        // Fetch fresh user data
        const user = await (0, userRepository_1.findUserById)(payload.userId);
        if (!user || !user.is_active) {
            throw new types_1.AppError('User not found or inactive.', 401, 'USER_INACTIVE');
        }
        // Rotate refresh token on the same session ID so device tracking stays accurate
        const tokens = (0, jwt_1.generateTokenPair)({
            userId: user.id,
            anonymousId: user.anonymous_id,
            role: user.role,
            tokenVersion: user.token_version ?? 0,
            sessionId: sessionRecord.id,
        });
        await (0, jwt_1.rotateSessionRefreshToken)(sessionRecord.id, tokens.refreshToken, getClientIP(req), req.headers['user-agent']);
        res.cookie('refreshToken', tokens.refreshToken, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'strict',
            maxAge: 30 * 24 * 60 * 60 * 1000,
        });
        res.cookie('ventsafe-token', tokens.token, {
            httpOnly: false,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 30 * 24 * 60 * 60 * 1000,
        });
        logger_1.default.debug('Access token refreshed', { userId: user.id });
        return sendSuccess(res, { token: tokens.token }, 'Token refreshed');
    }
    catch (error) {
        next(error);
    }
}
async function clearCurrentSessionAuth(req, res) {
    const authHeader = req.headers.authorization;
    const accessToken = authHeader?.startsWith('Bearer ')
        ? authHeader.slice(7)
        : req.cookies?.['ventsafe-token'] || null;
    if (accessToken) {
        try {
            const decoded = (0, jwt_1.verifyAccessToken)(accessToken);
            if (decoded.exp) {
                await (0, jwt_1.blacklistToken)(accessToken, decoded.exp);
            }
        }
        catch {
            // Token might already be invalid — still proceed with clearing cookies
        }
    }
    res.clearCookie('refreshToken', {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
    });
    res.clearCookie('ventsafe-token', {
        httpOnly: false,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
    });
}
// ─── POST /auth/logout ────────────────────────────────────────────────────────
async function logout(req, res, next) {
    try {
        const refreshTokenValue = req.cookies?.refreshToken || req.body?.refreshToken;
        if (refreshTokenValue) {
            await (0, jwt_1.revokeRefreshToken)(refreshTokenValue);
        }
        if (req.user?.userId) {
            await (0, userRepository_1.updateUserOnlineStatus)(req.user.userId, false);
        }
        await clearCurrentSessionAuth(req, res);
        return sendSuccess(res, null, 'Logged out successfully');
    }
    catch (error) {
        next(error);
    }
}
// ─── POST /auth/logout/all ────────────────────────────────────────────────────
async function logoutAll(req, res, next) {
    try {
        if (!req.user?.userId) {
            throw new types_1.AppError('Not authenticated.', 401, 'UNAUTHENTICATED');
        }
        await (0, jwt_1.revokeAllUserTokens)(req.user.userId);
        await (0, userRepository_1.updateUserOnlineStatus)(req.user.userId, false);
        await clearCurrentSessionAuth(req, res);
        logger_1.default.info('User logged out from all devices', { userId: req.user.userId });
        return sendSuccess(res, null, 'Logged out from all devices');
    }
    catch (error) {
        next(error);
    }
}
// ─── GET /auth/sessions ───────────────────────────────────────────────────────
async function getSessions(req, res, next) {
    try {
        if (!req.user?.userId) {
            throw new types_1.AppError('Not authenticated.', 401, 'UNAUTHENTICATED');
        }
        const currentRefreshToken = req.cookies?.refreshToken;
        const sessions = await (0, jwt_1.getActiveUserSessions)(req.user.userId, req.user.sessionId, currentRefreshToken);
        return sendSuccess(res, { sessions });
    }
    catch (error) {
        next(error);
    }
}
// ─── DELETE /auth/sessions/:sessionId ─────────────────────────────────────────
async function revokeSession(req, res, next) {
    try {
        if (!req.user?.userId) {
            throw new types_1.AppError('Not authenticated.', 401, 'UNAUTHENTICATED');
        }
        const { sessionId } = req.params;
        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        if (!sessionId || !uuidRegex.test(sessionId)) {
            throw new types_1.AppError('Invalid session ID.', 400, 'INVALID_SESSION_ID');
        }
        const currentRefreshToken = req.cookies?.refreshToken;
        const sessionsBefore = await (0, jwt_1.getActiveUserSessions)(req.user.userId, req.user.sessionId, currentRefreshToken);
        const targetSession = sessionsBefore.find((s) => s.id === sessionId);
        if (!targetSession) {
            throw new types_1.AppError('Device session not found or already logged out.', 404, 'SESSION_NOT_FOUND');
        }
        const revoked = await (0, jwt_1.revokeUserSessionById)(req.user.userId, sessionId);
        if (!revoked) {
            throw new types_1.AppError('Device session not found or already logged out.', 404, 'SESSION_NOT_FOUND');
        }
        const revokedCurrentSession = targetSession.isCurrent;
        if (revokedCurrentSession) {
            await clearCurrentSessionAuth(req, res);
        }
        logger_1.default.info('User revoked specific device session', {
            userId: req.user.userId,
            sessionId,
            revokedCurrentSession,
        });
        return sendSuccess(res, { revokedCurrentSession }, revokedCurrentSession
            ? 'Logged out from current device.'
            : 'Device logged out successfully.');
    }
    catch (error) {
        next(error);
    }
}
// ─── GET /auth/me ─────────────────────────────────────────────────────────────
async function getMe(req, res, next) {
    try {
        if (!req.user?.userId) {
            throw new types_1.AppError('Not authenticated.', 401, 'UNAUTHENTICATED');
        }
        const user = await (0, userRepository_1.findUserById)(req.user.userId);
        if (!user) {
            throw new types_1.AppError('User not found.', 404, 'USER_NOT_FOUND');
        }
        return sendSuccess(res, { user });
    }
    catch (error) {
        next(error);
    }
}
// ─── POST /auth/verify-keys ───────────────────────────────────────────────────
// Used by the frontend "Forgot PIN" flow.
// Verifies that the public + private key pair is valid WITHOUT issuing a new session.
// If valid, the frontend can re-encrypt the private key with a new PIN.
async function verifyKeys(req, res, next) {
    try {
        const { publicKey, privateKey } = req.body;
        if (!publicKey || typeof publicKey !== 'string') {
            throw new types_1.AppError('Public key is required.', 400, 'MISSING_PUBLIC_KEY');
        }
        if (!privateKey || typeof privateKey !== 'string') {
            throw new types_1.AppError('Private key is required.', 400, 'MISSING_PRIVATE_KEY');
        }
        if (!(0, keys_1.isValidPublicKey)(publicKey)) {
            throw new types_1.AppError('Invalid public key format.', 400, 'INVALID_PUBLIC_KEY');
        }
        if (!(0, keys_1.isValidPrivateKey)(privateKey)) {
            throw new types_1.AppError('Invalid private key format.', 400, 'INVALID_PRIVATE_KEY');
        }
        // We only verify the key pair mathematically — no session issued
        const isValid = (0, keys_1.verifyKeyPair)(publicKey, privateKey);
        if (!isValid) {
            return sendSuccess(res, { valid: false }, 'Key pair is invalid.');
        }
        return sendSuccess(res, { valid: true }, 'Key pair verified. You can now re-encrypt with a new PIN.');
    }
    catch (error) {
        next(error);
    }
}
// ─── DELETE /auth/account ─────────────────────────────────────────────────────
// Permanently deletes the authenticated user's account and cascades related
// records (used both from Settings and when regenerating keys during signup).
async function deleteAccount(req, res, next) {
    try {
        if (!req.user?.userId) {
            throw new types_1.AppError('Not authenticated.', 401, 'UNAUTHENTICATED');
        }
        const user = await (0, userRepository_1.findUserById)(req.user.userId);
        if (!user) {
            throw new types_1.AppError('User not found.', 404, 'USER_NOT_FOUND');
        }
        // Delete user and all related records (cascade handled by DB foreign keys)
        await (0, database_1.query)('DELETE FROM blockchain_identities WHERE user_id = $1', [user.id]);
        await (0, database_1.query)('DELETE FROM refresh_tokens WHERE user_id = $1', [user.id]);
        await (0, database_1.query)('DELETE FROM auth_logs WHERE user_id = $1', [user.id]);
        await (0, database_1.query)('DELETE FROM users WHERE id = $1', [user.id]);
        await clearCurrentSessionAuth(req, res);
        logger_1.default.info('User account deleted permanently', { userId: user.id });
        return sendSuccess(res, null, 'Account deleted successfully.');
    }
    catch (error) {
        next(error);
    }
}
// ─── POST /auth/pin-confirmed ─────────────────────────────────────────────────
// Called by the frontend immediately after the user saves their PIN.
// Updates signup_status from 'keys_generated' → 'pin_set' in the DB.
// This is the production-grade replacement for localStorage step tracking.
async function pinConfirmed(req, res, next) {
    try {
        if (!req.user?.userId) {
            throw new types_1.AppError('Not authenticated.', 401, 'UNAUTHENTICATED');
        }
        const user = await (0, userRepository_1.findUserById)(req.user.userId);
        if (!user) {
            throw new types_1.AppError('User not found.', 404, 'USER_NOT_FOUND');
        }
        if (user.signup_status === 'complete') {
            // Already completed signup — idempotent, just return success
            return sendSuccess(res, { signupStatus: 'complete' }, 'Signup already complete.');
        }
        await (0, userRepository_1.updateSignupStatus)(req.user.userId, 'pin_set');
        logger_1.default.info('PIN confirmed — signup_status set to pin_set', { userId: req.user.userId });
        return sendSuccess(res, { signupStatus: 'pin_set' }, 'PIN confirmed. Proceed to login.');
    }
    catch (error) {
        next(error);
    }
}
// ─── POST /auth/check-account ─────────────────────────────────────────────────
// Public endpoint — accepts a public key, checks if it exists in the DB.
// Returns { exists: boolean, role: string | null } so the frontend can decide
// whether to show "Log in" or "Sign up" in the role-switch modal.
// Safe to be public: no sensitive data is returned, only a boolean + role string.
async function checkAccount(req, res, next) {
    try {
        const { publicKey } = req.body;
        if (!publicKey || typeof publicKey !== 'string') {
            throw new types_1.AppError('Public key is required.', 400, 'MISSING_PUBLIC_KEY');
        }
        if (!(0, keys_1.isValidPublicKey)(publicKey)) {
            return sendSuccess(res, { exists: false, role: null }, 'Invalid public key format.');
        }
        const fingerprint = (0, keys_1.computePublicKeyFingerprint)(publicKey);
        const user = await (0, userRepository_1.findUserByPublicKeyFingerprint)(fingerprint);
        if (!user) {
            return sendSuccess(res, { exists: false, role: null }, 'No account found.');
        }
        return sendSuccess(res, { exists: true, role: user.role }, 'Account found.');
    }
    catch (error) {
        next(error);
    }
}
// ─── POST /auth/heartbeat ─────────────────────────────────────────────────────
// Called periodically by the frontend (e.g. every minute) to keep the user marked
// as online.
async function heartbeat(req, res, next) {
    try {
        if (!req.user?.userId) {
            throw new types_1.AppError('Not authenticated.', 401, 'UNAUTHENTICATED');
        }
        await (0, userRepository_1.updateUserOnlineStatus)(req.user.userId, true);
        return sendSuccess(res, { online: true }, 'Status updated.', 200);
    }
    catch (error) {
        next(error);
    }
}
// ─── POST /auth/check-associated ──────────────────────────────────────────────
// Checks for existence of another account role by name.
async function checkAssociatedAccount(req, res, next) {
    try {
        const { anonymousName, targetRole } = req.body;
        if (!anonymousName) {
            throw new types_1.AppError('Anonymous name is required.', 400, 'MISSING_NAME');
        }
        if (!targetRole) {
            throw new types_1.AppError('Target role is required.', 400, 'MISSING_ROLE');
        }
        const currentUserId = req.user?.userId;
        const result = await (0, authService_1.checkAssociatedAccountService)(anonymousName, targetRole, currentUserId);
        return sendSuccess(res, result, 'Check complete.');
    }
    catch (error) {
        next(error);
    }
}
// ─── PUT /auth/anonymous-name ──────────────────────────────────────────────────
async function updateAnonymousName(req, res, next) {
    try {
        if (!req.user?.userId) {
            throw new types_1.AppError('Not authenticated.', 401, 'UNAUTHENTICATED');
        }
        const { anonymousName } = req.body;
        if (!anonymousName || typeof anonymousName !== 'string' || anonymousName.trim().length < 2 || anonymousName.trim().length > 30) {
            throw new types_1.AppError('Anonymous name must be between 2 and 30 characters.', 400, 'INVALID_NAME');
        }
        const trimmedName = anonymousName.trim();
        // Check if the name is already taken by another active user
        const existingResult = await (0, database_1.query)('SELECT id FROM users WHERE anonymous_name = $1 AND id != $2 AND is_active = TRUE', [trimmedName, req.user.userId]);
        if (existingResult.length > 0) {
            throw new types_1.AppError('This anonymous name is already taken.', 400, 'NAME_TAKEN');
        }
        const updatedUser = await (0, userRepository_1.updateUser)(req.user.userId, { anonymous_name: trimmedName });
        if (!updatedUser) {
            throw new types_1.AppError('Failed to update anonymous name.', 500, 'UPDATE_FAILED');
        }
        return sendSuccess(res, { user: updatedUser }, 'Anonymous name updated successfully.');
    }
    catch (error) {
        next(error);
    }
}
//# sourceMappingURL=authController.js.map
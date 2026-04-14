import { Request, Response, NextFunction } from 'express';
import { signupService, loginService, checkAssociatedAccountService } from '../services/authService';
import {
  isValidPublicKey,
  isValidPrivateKey,
  verifyKeyPair,
  computePublicKeyFingerprint,
} from '../blockchain/keys';
import {
  verifyRefreshToken,
  generateAccessToken,
  saveRefreshToken,
  validateRefreshToken,
  revokeRefreshToken,
  revokeAllUserTokens,
  blacklistToken,
  verifyAccessToken,
} from '../utils/jwt';
import {
  findUserById,
  updateUserOnlineStatus,
  updateSignupStatus,
  findUserByPublicKeyFingerprint,
} from '../services/userRepository';
import { query } from '../config/database';
import { AppError } from '../types';
import logger from '../utils/logger';

// ─── Helper ───────────────────────────────────────────────────────────────────

function sendSuccess<T>(res: Response, data: T, message?: string, statusCode = 200) {
  return res.status(statusCode).json({
    success: true,
    data,
    message,
    statusCode,
  });
}

function getClientIP(req: Request): string {
  return (
    (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
    req.ip ||
    'unknown'
  );
}

// ─── POST /auth/signup ────────────────────────────────────────────────────────

export async function signup(req: Request, res: Response, next: NextFunction) {
  try {
    const { gender, agreeToTerms } = req.body;

    if (!agreeToTerms) {
      throw new AppError('You must agree to the terms of service.', 400, 'TERMS_NOT_AGREED');
    }

    if (!['male', 'female'].includes(gender)) {
      throw new AppError('Gender must be "male" or "female".', 400, 'INVALID_GENDER');
    }

    const role = req.body.role === 'counsellor_pending' ? 'counsellor_pending' : 'student';

    const result = await signupService(
      { gender, agreeToTerms, role },
      getClientIP(req),
      req.headers['user-agent']
    );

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

    return sendSuccess(
      res,
      {
        user: result.user,
        keyPair: result.keyPair,  // One-time key delivery
        token: result.token,
      },
      result.message,
      201
    );
  } catch (error) {
    next(error);
  }
}

// ─── POST /auth/login ─────────────────────────────────────────────────────────

export async function login(req: Request, res: Response, next: NextFunction) {
  try {
    const { publicKey, privateKey } = req.body;

    if (!publicKey || typeof publicKey !== 'string') {
      throw new AppError('Public key is required.', 400, 'MISSING_PUBLIC_KEY');
    }
    if (!privateKey || typeof privateKey !== 'string') {
      throw new AppError('Private key is required.', 400, 'MISSING_PRIVATE_KEY');
    }

    const result = await loginService(
      { publicKey, privateKey },
      getClientIP(req),
      req.headers['user-agent']
    );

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

    return sendSuccess(
      res,
      {
        user: result.user,
        token: result.token,
        isNewUser: result.isNewUser,
      },
      result.message
    );
  } catch (error) {
    next(error);
  }
}

// ─── POST /auth/refresh ───────────────────────────────────────────────────────

export async function refreshToken(req: Request, res: Response, next: NextFunction) {
  try {
    // Accept from cookie or body
    const token = req.cookies?.refreshToken || req.body?.refreshToken;

    if (!token) {
      throw new AppError('Refresh token is required.', 401, 'MISSING_REFRESH_TOKEN');
    }

    // Verify JWT signature
    let payload;
    try {
      payload = verifyRefreshToken(token);
    } catch {
      throw new AppError('Invalid or expired refresh token.', 401, 'INVALID_REFRESH_TOKEN');
    }

    // Check DB for token validity (handles revocation)
    const isValid = await validateRefreshToken(token);
    if (!isValid) {
      throw new AppError('Refresh token has been revoked.', 401, 'REVOKED_REFRESH_TOKEN');
    }

    // Fetch fresh user data
    const user = await findUserById(payload.userId);
    if (!user || !user.is_active) {
      throw new AppError('User not found or inactive.', 401, 'USER_INACTIVE');
    }

    // Rotate: revoke old, issue new
    await revokeRefreshToken(token);

    const newAccessToken = generateAccessToken({
      userId: user.id,
      anonymousId: user.anonymous_id,
      role: user.role,
    });

    logger.debug('Access token refreshed', { userId: user.id });

    return sendSuccess(res, { token: newAccessToken }, 'Token refreshed');
  } catch (error) {
    next(error);
  }
}

// ─── POST /auth/logout ────────────────────────────────────────────────────────

export async function logout(req: Request, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;
    const accessToken = authHeader?.startsWith('Bearer ')
      ? authHeader.slice(7)
      : null;

    const refreshTokenValue = req.cookies?.refreshToken || req.body?.refreshToken;

    // Blacklist access token if present
    if (accessToken) {
      try {
        const decoded = verifyAccessToken(accessToken);
        if (decoded.exp) {
          await blacklistToken(accessToken, decoded.exp);
        }
      } catch {
        // Token might already be invalid — still proceed with logout
      }
    }

    // Revoke refresh token
    if (refreshTokenValue) {
      await revokeRefreshToken(refreshTokenValue);
    }

    // Mark user offline
    if (req.user?.userId) {
      await updateUserOnlineStatus(req.user.userId, false);
    }

    // Clear cookies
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

    return sendSuccess(res, null, 'Logged out successfully');
  } catch (error) {
    next(error);
  }
}

// ─── POST /auth/logout/all ────────────────────────────────────────────────────

export async function logoutAll(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user?.userId) {
      throw new AppError('Not authenticated.', 401, 'UNAUTHENTICATED');
    }

    await revokeAllUserTokens(req.user.userId);
    await updateUserOnlineStatus(req.user.userId, false);
    res.clearCookie('refreshToken');

    return sendSuccess(res, null, 'Logged out from all devices');
  } catch (error) {
    next(error);
  }
}

// ─── GET /auth/me ─────────────────────────────────────────────────────────────

export async function getMe(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user?.userId) {
      throw new AppError('Not authenticated.', 401, 'UNAUTHENTICATED');
    }

    const user = await findUserById(req.user.userId);
    if (!user) {
      throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
    }

    return sendSuccess(res, { user });
  } catch (error) {
    next(error);
  }
}

// ─── POST /auth/verify-keys ───────────────────────────────────────────────────
// Used by the frontend "Forgot PIN" flow.
// Verifies that the public + private key pair is valid WITHOUT issuing a new session.
// If valid, the frontend can re-encrypt the private key with a new PIN.

export async function verifyKeys(req: Request, res: Response, next: NextFunction) {
  try {
    const { publicKey, privateKey } = req.body;

    if (!publicKey || typeof publicKey !== 'string') {
      throw new AppError('Public key is required.', 400, 'MISSING_PUBLIC_KEY');
    }
    if (!privateKey || typeof privateKey !== 'string') {
      throw new AppError('Private key is required.', 400, 'MISSING_PRIVATE_KEY');
    }

    if (!isValidPublicKey(publicKey)) {
      throw new AppError('Invalid public key format.', 400, 'INVALID_PUBLIC_KEY');
    }
    if (!isValidPrivateKey(privateKey)) {
      throw new AppError('Invalid private key format.', 400, 'INVALID_PRIVATE_KEY');
    }

    // We only verify the key pair mathematically — no session issued
    const isValid = verifyKeyPair(publicKey, privateKey);
    if (!isValid) {
      return sendSuccess(res, { valid: false }, 'Key pair is invalid.');
    }

    return sendSuccess(res, { valid: true }, 'Key pair verified. You can now re-encrypt with a new PIN.');
  } catch (error) {
    next(error);
  }
}

// ─── DELETE /auth/account ─────────────────────────────────────────────────────
// Called when a user regenerates their keys on the signup page.
// Deletes their account so no orphaned records are left in the DB.
// Only valid for accounts that have never set a PIN (i.e. still in signup flow).

export async function deleteAccount(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user?.userId) {
      throw new AppError('Not authenticated.', 401, 'UNAUTHENTICATED');
    }

    const user = await findUserById(req.user.userId);
    if (!user) {
      throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
    }

    // Delete user and all related records (cascade handled by DB foreign keys)
    await query('DELETE FROM blockchain_identities WHERE user_id = $1', [user.id]);
    await query('DELETE FROM refresh_tokens WHERE user_id = $1', [user.id]);
    await query('DELETE FROM auth_logs WHERE user_id = $1', [user.id]);
    await query('DELETE FROM users WHERE id = $1', [user.id]);

    // Clear cookies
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

    logger.info('User account deleted during signup regeneration', { userId: user.id });

    return sendSuccess(res, null, 'Account deleted successfully.');
  } catch (error) {
    next(error);
  }
}

// ─── POST /auth/pin-confirmed ─────────────────────────────────────────────────
// Called by the frontend immediately after the user saves their PIN.
// Updates signup_status from 'keys_generated' → 'pin_set' in the DB.
// This is the production-grade replacement for localStorage step tracking.

export async function pinConfirmed(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user?.userId) {
      throw new AppError('Not authenticated.', 401, 'UNAUTHENTICATED');
    }

    const user = await findUserById(req.user.userId);
    if (!user) {
      throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
    }

    if (user.signup_status === 'complete') {
      // Already completed signup — idempotent, just return success
      return sendSuccess(res, { signupStatus: 'complete' }, 'Signup already complete.');
    }

    await updateSignupStatus(req.user.userId, 'pin_set');

    logger.info('PIN confirmed — signup_status set to pin_set', { userId: req.user.userId });

    return sendSuccess(
      res,
      { signupStatus: 'pin_set' },
      'PIN confirmed. Proceed to login.'
    );
  } catch (error) {
    next(error);
  }
}

// ─── POST /auth/update-name ───────────────────────────────────────────────────
// Called before logout when user wants to change their anonymous name.
// Must be called while the user still has a valid token.

export async function updateAnonymousName(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user?.userId) {
      throw new AppError('Not authenticated.', 401, 'UNAUTHENTICATED');
    }

    const { anonymousName } = req.body;
    if (!anonymousName || typeof anonymousName !== 'string' || anonymousName.trim().length < 2) {
      throw new AppError('A valid name is required.', 400, 'INVALID_NAME');
    }

    // Validate name is from the allowed list
    const MALE_NAMES = [
      'Emeka', 'Chidi', 'Tunde', 'Kola', 'Femi', 'Bayo', 'Seun', 'Tobi',
      'Dele', 'Wale', 'Ade', 'Gbenga', 'Kunle', 'Rotimi', 'Lanre', 'Biodun',
      'Ifeanyi', 'Uche', 'Obinna', 'Chidera', 'Nnamdi', 'Ikenna', 'Chukwu',
      'Aminu', 'Ibrahim', 'Musa', 'Yusuf', 'Abdullahi', 'Suleiman', 'Abubakar',
    ];
    const FEMALE_NAMES = [
      'Adaeze', 'Chisom', 'Ngozi', 'Amaka', 'Ify', 'Ifeoma', 'Chiamaka',
      'Temi', 'Bisi', 'Yemi', 'Sola', 'Folake', 'Ronke', 'Funmi', 'Shade',
      'Kemi', 'Lola', 'Toyin', 'Dupe', 'Nneka', 'Obiageli', 'Chinwe',
      'Fatima', 'Aisha', 'Zainab', 'Hauwa', 'Maryam', 'Halima', 'Ramatu',
    ];
    const ALL_NAMES = [...MALE_NAMES, ...FEMALE_NAMES];

    if (!ALL_NAMES.includes(anonymousName.trim())) {
      throw new AppError('Name must be from the allowed list.', 400, 'INVALID_NAME');
    }

    await query(
      `UPDATE users SET anonymous_name = $1, updated_at = NOW() WHERE id = $2`,
      [anonymousName.trim(), req.user.userId]
    );

    logger.info('Anonymous name updated', { userId: req.user.userId, newName: anonymousName });

    return sendSuccess(res, { anonymousName: anonymousName.trim() }, 'Name updated successfully.');
  } catch (error) {
    next(error);
  }
}

// ─── POST /auth/check-account ─────────────────────────────────────────────────
// Public endpoint — accepts a public key, checks if it exists in the DB.
// Returns { exists: boolean, role: string | null } so the frontend can decide
// whether to show "Log in" or "Sign up" in the role-switch modal.
// Safe to be public: no sensitive data is returned, only a boolean + role string.

export async function checkAccount(req: Request, res: Response, next: NextFunction) {
  try {
    const { publicKey } = req.body;

    if (!publicKey || typeof publicKey !== 'string') {
      throw new AppError('Public key is required.', 400, 'MISSING_PUBLIC_KEY');
    }

    if (!isValidPublicKey(publicKey)) {
      return sendSuccess(res, { exists: false, role: null }, 'Invalid public key format.');
    }

    const fingerprint = computePublicKeyFingerprint(publicKey);
    const user = await findUserByPublicKeyFingerprint(fingerprint);

    if (!user) {
      return sendSuccess(res, { exists: false, role: null }, 'No account found.');
    }

    return sendSuccess(
      res,
      { exists: true, role: user.role },
      'Account found.',
    );
  } catch (error) {
    next(error);
  }
}

// ─── POST /auth/heartbeat ─────────────────────────────────────────────────────
// Called periodically by the frontend (e.g. every minute) to keep the user marked
// as online.

export async function heartbeat(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user?.userId) {
      throw new AppError('Not authenticated.', 401, 'UNAUTHENTICATED');
    }

    await updateUserOnlineStatus(req.user.userId, true);

    return sendSuccess(res, { online: true }, 'Status updated.', 200);
  } catch (error) {
    next(error);
  }
}

// ─── POST /auth/check-associated ──────────────────────────────────────────────
// Checks for existence of another account role by name.
export async function checkAssociatedAccount(req: Request, res: Response, next: NextFunction) {
  try {
    const { anonymousName, targetRole } = req.body;

    if (!anonymousName) {
      throw new AppError('Anonymous name is required.', 400, 'MISSING_NAME');
    }
    if (!targetRole) {
      throw new AppError('Target role is required.', 400, 'MISSING_ROLE');
    }

    const currentUserId = (req as any).user?.userId;
    const result = await checkAssociatedAccountService(anonymousName, targetRole, currentUserId);

    return sendSuccess(res, result, 'Check complete.');
  } catch (error) {
    next(error);
  }
}
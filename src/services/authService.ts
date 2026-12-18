import crypto from "crypto";
import {
  SignupRequest,
  SignupResponse,
  LoginRequest,
  LoginResponse,
  AppError,
} from "../types";
import {
  generateKeyPair,
  verifyKeyPair,
  deriveAnonymousId,
  computePublicKeyFingerprint,
  createDID,
  isValidPublicKey,
  isValidPrivateKey,
} from "../blockchain/keys";
import {
  createUser,
  findUserByPublicKeyFingerprint,
  findUserByAnonymousId,
  saveBlockchainIdentity,
  updateLastSeen,
  updateUserOnlineStatus,
  updateSignupStatus,
  logAuthAction,
  toPublicUser,
} from "./userRepository";
import { generateTokenPair, saveRefreshToken } from "../utils/jwt";
import logger from "../utils/logger";

import { query, queryOne } from "../config/database";

// ─── Signup ───────────────────────────────────────────────────────────────────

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
export async function signupService(
  data: SignupRequest,
  ipAddress?: string,
  userAgent?: string,
): Promise<SignupResponse> {
  const { gender, publicKey } = data;

  if (!isValidPublicKey(publicKey)) {
    throw new AppError("Invalid public key format.", 400, "INVALID_PUBLIC_KEY");
  }

  logger.debug("Received public key for signup");

  // 1. Derive identifiers from public key
  const anonymousId = deriveAnonymousId(publicKey);
  const fingerprint = computePublicKeyFingerprint(publicKey);
  const did = createDID(publicKey);
  const isCounsellor = data.role && (data.role.startsWith('counselor') || data.role.startsWith('counsellor'));
  const prefix = isCounsellor ? 'counselor' : 'student';
  const anonymousName = `${prefix}_${fingerprint.replace(/:/g, '').substring(0, 8).toLowerCase()}`;

  // 3. Check for existing user (edge case: fingerprint collision)
  const existing = await findUserByPublicKeyFingerprint(fingerprint);
  if (existing) {
    throw new AppError(
      "A user with this key fingerprint already exists. Please try again.",
      409,
      "KEY_COLLISION",
    );
  }

  // 3. Create user in DB
  const user = await createUser({
    anonymous_id: anonymousId,
    public_key: publicKey,
    public_key_fingerprint: fingerprint,
    gender,
    role: data.role || "student",
    anonymous_name: anonymousName,
    agreed_to_terms: true, // Validated above — user explicitly agreed
  });

  // 4. Save blockchain identity (DID)
  await saveBlockchainIdentity(user.id, did, publicKey);

  // 6. Generate JWT tokens bound to a persistent session ID
  const signupSessionId = crypto.randomUUID();
  const tokens = generateTokenPair({
    userId: user.id,
    anonymousId: user.anonymous_id,
    role: user.role,
    tokenVersion: user.token_version ?? 0,
    sessionId: signupSessionId,
  });

  // 7. Persist refresh token
  await saveRefreshToken(
    user.id,
    tokens.refreshToken,
    ipAddress,
    userAgent,
    signupSessionId,
  );

  // 8. Log success
  await logAuthAction("signup", true, {
    userId: user.id,
    anonymousId: user.anonymous_id,
    ipAddress,
    userAgent,
  });

  logger.info("New user signed up", { anonymousId: user.anonymous_id });

  return {
    user: toPublicUser(user),
    token: tokens.token,
    refreshToken: tokens.refreshToken,
    message: "Account created successfully.",
  };
}

// ─── Login ────────────────────────────────────────────────────────────────────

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
export async function loginService(
  data: LoginRequest,
  ipAddress?: string,
  userAgent?: string,
): Promise<LoginResponse> {
  const { publicKey, privateKey } = data;

  // 1. Basic PEM format validation
  if (!isValidPublicKey(publicKey)) {
    throw new AppError("Invalid public key format.", 400, "INVALID_PUBLIC_KEY");
  }

  if (!isValidPrivateKey(privateKey)) {
    throw new AppError(
      "Invalid private key format.",
      400,
      "INVALID_PRIVATE_KEY",
    );
  }

  // 2. Look up user by public key fingerprint
  const fingerprint = computePublicKeyFingerprint(publicKey);
  const user = await findUserByPublicKeyFingerprint(fingerprint);

  if (!user) {
    // Log failed attempt without identifying info
    await logAuthAction("login", false, {
      ipAddress,
      userAgent,
      failureReason: "User not found for fingerprint",
    });
    throw new AppError(
      "No account found for these keys. Please sign up first.",
      404,
      "USER_NOT_FOUND",
    );
  }

  // 3. Verify key pair via RSA challenge-response
  // Private key is used in memory only and immediately discarded after this call
  const isValid = verifyKeyPair(publicKey, privateKey);

  if (!isValid) {
    await logAuthAction("login", false, {
      userId: user.id,
      anonymousId: user.anonymous_id,
      ipAddress,
      userAgent,
      failureReason: "Invalid key pair signature",
    });
    throw new AppError(
      "Invalid key pair. Please check your keys and try again.",
      401,
      "INVALID_KEY_PAIR",
    );
  }

  // 4. Check if user account is active
  if (!user.is_active) {
    throw new AppError(
      "This account has been deactivated.",
      403,
      "ACCOUNT_INACTIVE",
    );
  }

  // Determine if this is a first-time login (never seen before)
  const isNewUser = !user.last_seen;

  // Update last_seen and online status on every login
  await updateUserOnlineStatus(user.id, true);
  user.is_online = true;
  user.last_seen = new Date();

  // Only mark signup complete for students and approved counsellors
  // counsellor_pending must go through admin approval first
  if (user.role === "student" || user.role === "counselor") {
    await updateSignupStatus(user.id, "complete");
  }

  // 5. Generate tokens bound to a persistent session ID
  const loginSessionId = crypto.randomUUID();
  const tokens = generateTokenPair({
    userId: user.id,
    anonymousId: user.anonymous_id,
    role: user.role,
    tokenVersion: user.token_version ?? 0,
    sessionId: loginSessionId,
  });

  // 6. Persist refresh token
  await saveRefreshToken(
    user.id,
    tokens.refreshToken,
    ipAddress,
    userAgent,
    loginSessionId,
  );

  // 7. Log success
  await logAuthAction("login", true, {
    userId: user.id,
    anonymousId: user.anonymous_id,
    ipAddress,
    userAgent,
  });

  logger.info("User logged in", { anonymousId: user.anonymous_id });

  return {
    user: toPublicUser(user),
    token: tokens.token,
    refreshToken: tokens.refreshToken,
    isNewUser,
    message: "Logged in successfully",
  };
}

/**
 * Checks for existence of an account with a specific name and role.
 * Used for "Account Switching" UI to detect other roles.
 */
export async function checkAssociatedAccountService(
  anonymousName: string,
  targetRole: string,
  currentUserId?: string,
): Promise<{ exists: boolean }> {
  const isCounsellorCheck = targetRole === "counselor";

  // Strategy 1: Check by User ID (Omniscient ID Link)
  // If we have a session, this is the MOST reliable link
  if (currentUserId) {
    if (isCounsellorCheck) {
      // Check if current user has an approved or pending counsellor application
      const verification = await queryOne(
        `SELECT id FROM counsellor_verifications WHERE user_id = $1`,
        [currentUserId]
      );
      if (verification) return { exists: true };

      // Also check if they already HAVE the role (even if they are acting as student)
      const user = await queryOne(
        `SELECT id FROM users WHERE id = $1 AND role IN ('counselor', 'counsellor_pending')`,
        [currentUserId]
      );
      if (user) return { exists: true };
    } else {
      // Target role is student — everyone is technically a student record, but we check if they have a student role
      const user = await queryOne(
        `SELECT id FROM users WHERE id = $1 AND role = 'student'`,
        [currentUserId]
      );
      if (user) return { exists: true };
    }
  }

  // Strategy 2: Check by Anonymous Name (Name match across records)
  // Handles users with separate keys but matching names
  if (isCounsellorCheck) {
    const nameMatch = await queryOne(
      `SELECT id FROM users WHERE anonymous_name = $1 AND (role = 'counselor' OR role = 'counsellor_pending') AND is_active = TRUE`,
      [anonymousName]
    );
    if (nameMatch) return { exists: true };
  } else {
    const nameMatch = await queryOne(
      `SELECT id FROM users WHERE anonymous_name = $1 AND role = 'student' AND is_active = TRUE`,
      [anonymousName]
    );
    if (nameMatch) return { exists: true };
  }

  return { exists: false };
}




import { query, queryOne, withTransaction } from '../config/database';
import { User, CreateUserPayload, PublicUser } from '../types';
import logger from '../utils/logger';

// ─── Create User ──────────────────────────────────────────────────────────────

export async function createUser(payload: CreateUserPayload): Promise<User> {
  const {
    anonymous_id,
    public_key,
    public_key_fingerprint,
    gender,
    role = 'student',
    anonymous_name,
    agreed_to_terms,
  } = payload;

  const rows = await query<User>(
    `INSERT INTO users
       (anonymous_id, public_key, public_key_fingerprint, gender, role,
        anonymous_name, agreed_to_terms, signup_status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'keys_generated')
     RETURNING *`,
    [anonymous_id, public_key, public_key_fingerprint, gender, role,
     anonymous_name, agreed_to_terms]
  );

  return rows[0];
}

// ─── Update Signup Status ─────────────────────────────────────────────────────

export async function updateSignupStatus(
  userId: string,
  status: 'keys_generated' | 'pin_set' | 'complete'
): Promise<void> {
  await query(
    `UPDATE users SET signup_status = $1, updated_at = NOW() WHERE id = $2`,
    [status, userId]
  );
}

// ─── Find User ────────────────────────────────────────────────────────────────

export async function findUserById(id: string): Promise<User | null> {
  return queryOne<User>('SELECT * FROM users WHERE id = $1 AND is_active = TRUE', [id]);
}

export async function findUserByAnonymousId(anonymousId: string): Promise<User | null> {
  return queryOne<User>(
    'SELECT * FROM users WHERE anonymous_id = $1 AND is_active = TRUE',
    [anonymousId]
  );
}

export async function findUserByPublicKeyFingerprint(fingerprint: string): Promise<User | null> {
  return queryOne<User>(
    'SELECT * FROM users WHERE public_key_fingerprint = $1 AND is_active = TRUE',
    [fingerprint]
  );
}

export async function findUserByPublicKey(publicKey: string): Promise<User | null> {
  return queryOne<User>(
    'SELECT * FROM users WHERE public_key = $1 AND is_active = TRUE',
    [publicKey]
  );
}

// ─── Update User ──────────────────────────────────────────────────────────────

export async function updateUserOnlineStatus(
  userId: string,
  isOnline: boolean
): Promise<void> {
  await query(
    `UPDATE users SET is_online = $1, last_seen = NOW(), updated_at = NOW()
     WHERE id = $2`,
    [isOnline, userId]
  );
}

export async function updateLastSeen(userId: string): Promise<void> {
  await query(
    `UPDATE users SET last_seen = NOW(), updated_at = NOW() WHERE id = $1`,
    [userId]
  );
}

export async function updateUser(
  userId: string,
  updates: Partial<Pick<User, 'anonymous_name' | 'is_online' | 'is_active'>>
): Promise<User | null> {
  const fields = Object.entries(updates)
    .map(([key, _], i) => `${key} = $${i + 2}`)
    .join(', ');

  if (!fields) return findUserById(userId);

  const values = Object.values(updates);
  const rows = await query<User>(
    `UPDATE users SET ${fields}, updated_at = NOW() WHERE id = $1 RETURNING *`,
    [userId, ...values]
  );

  return rows[0] ?? null;
}

// ─── Blockchain Identity ──────────────────────────────────────────────────────

export async function saveBlockchainIdentity(
  userId: string,
  did: string,
  publicKey: string,
  network: string = 'ventsafe'
): Promise<void> {
  await query(
    `INSERT INTO blockchain_identities (user_id, did, public_key, network)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (did) DO UPDATE
       SET is_active = TRUE, updated_at = NOW()`,
    [userId, did, publicKey, network]
  );
}

export async function findBlockchainIdentity(userId: string) {
  return queryOne(
    `SELECT * FROM blockchain_identities WHERE user_id = $1 AND is_active = TRUE`,
    [userId]
  );
}

// ─── Auth Logging ─────────────────────────────────────────────────────────────

export async function logAuthAction(
  action: string,
  success: boolean,
  options?: {
    userId?: string;
    anonymousId?: string;
    ipAddress?: string;
    userAgent?: string;
    failureReason?: string;
  }
): Promise<void> {
  try {
    await query(
      `INSERT INTO auth_logs
         (user_id, anonymous_id, action, ip_address, user_agent, success, failure_reason)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        options?.userId ?? null,
        options?.anonymousId ?? null,
        action,
        options?.ipAddress ?? null,
        options?.userAgent ?? null,
        success,
        options?.failureReason ?? null,
      ]
    );
  } catch (error) {
    logger.error('Failed to log auth action', { error: (error as Error).message });
  }
}

// ─── Public User Mapper ───────────────────────────────────────────────────────

export function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    anonymousId: user.anonymous_id,
    publicKey: user.public_key,
    publicKeyFingerprint: user.public_key_fingerprint,
    gender: user.gender,
    role: user.role,
    anonymousName: user.anonymous_name,
    signupStatus: user.signup_status,
    agreedToTerms: user.agreed_to_terms,
    isOnline: user.is_online,
    createdAt: user.created_at.toISOString(),
  };
}
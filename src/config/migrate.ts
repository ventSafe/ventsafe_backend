import { pool } from '../config/database';
import logger from '../utils/logger';

const migrations = [
  // ─── Enable extensions ───────────────────────────────────────────
  `CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`,
  `CREATE EXTENSION IF NOT EXISTS "pgcrypto"`,

  // ─── Admins table ─────────────────────────────────────────────────
  // Separate from users — admins are known people, not anonymous
  `CREATE TABLE IF NOT EXISTS admins (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    username        VARCHAR(100) UNIQUE NOT NULL,
    password_hash   TEXT NOT NULL,
    email           VARCHAR(255) UNIQUE NOT NULL,
    full_name       VARCHAR(255) NOT NULL,
    is_super_admin  BOOLEAN NOT NULL DEFAULT FALSE,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    last_login      TIMESTAMPTZ,
    created_by      UUID REFERENCES admins(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,

  // ─── Users table ─────────────────────────────────────────────────
  `CREATE TABLE IF NOT EXISTS users (
    id                     UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    anonymous_id           VARCHAR(255) UNIQUE NOT NULL,
    public_key             TEXT UNIQUE NOT NULL,
    public_key_fingerprint VARCHAR(255) UNIQUE NOT NULL,
    gender                 VARCHAR(10) NOT NULL CHECK (gender IN ('male', 'female')),
    role                   VARCHAR(20) NOT NULL DEFAULT 'student'
                             CHECK (role IN ('student', 'counsellor_pending', 'counselor', 'admin')),
    anonymous_name         VARCHAR(100),
    is_active              BOOLEAN NOT NULL DEFAULT TRUE,
    is_online              BOOLEAN NOT NULL DEFAULT FALSE,
    last_seen              TIMESTAMPTZ,
    created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,

  // ─── Blockchain identities table ──────────────────────────────────
  `CREATE TABLE IF NOT EXISTS blockchain_identities (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    did         VARCHAR(500) UNIQUE NOT NULL,
    public_key  TEXT NOT NULL,
    network     VARCHAR(50) NOT NULL DEFAULT 'ventsafe',
    is_active   BOOLEAN NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,

  // ─── Refresh tokens table ─────────────────────────────────────────
  `CREATE TABLE IF NOT EXISTS refresh_tokens (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash  VARCHAR(500) UNIQUE NOT NULL,
    expires_at  TIMESTAMPTZ NOT NULL,
    is_revoked  BOOLEAN NOT NULL DEFAULT FALSE,
    ip_address  VARCHAR(45),
    user_agent  TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,

  // ─── Auth logs table ──────────────────────────────────────────────
  `CREATE TABLE IF NOT EXISTS auth_logs (
    id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id        UUID REFERENCES users(id) ON DELETE SET NULL,
    anonymous_id   VARCHAR(255),
    action         VARCHAR(50) NOT NULL,
    ip_address     VARCHAR(45),
    user_agent     TEXT,
    success        BOOLEAN NOT NULL,
    failure_reason TEXT,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,

  // ─── Mood entries table ───────────────────────────────────────────
  `CREATE TABLE IF NOT EXISTS mood_entries (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    mood            VARCHAR(20) NOT NULL
                      CHECK (mood IN ('very-bad', 'bad', 'neutral', 'good', 'very-good')),
    intensity_score INTEGER NOT NULL CHECK (intensity_score BETWEEN 0 AND 10),
    notes           TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,

  // ─── Posts table ──────────────────────────────────────────────────
  `CREATE TABLE IF NOT EXISTS posts (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content         TEXT NOT NULL,
    category        VARCHAR(50) NOT NULL,
    privacy         VARCHAR(20) NOT NULL DEFAULT 'public'
                      CHECK (privacy IN ('private', 'following_counsellors', 'all_counsellors', 'public')),
    intensity_level INTEGER NOT NULL DEFAULT 0 CHECK (intensity_level BETWEEN 0 AND 10),
    is_anonymous    BOOLEAN NOT NULL DEFAULT TRUE,
    comments_count  INTEGER NOT NULL DEFAULT 0,
    support_count   INTEGER NOT NULL DEFAULT 0,
    reposts_count   INTEGER NOT NULL DEFAULT 0,
    view_count      INTEGER NOT NULL DEFAULT 0,
    ai_risk_level   VARCHAR(20) DEFAULT 'low'
                      CHECK (ai_risk_level IN ('low', 'moderate', 'high', 'critical')),
    ai_mood         VARCHAR(20) DEFAULT NULL
                      CHECK (ai_mood IN ('very-bad', 'bad', 'neutral', 'good', 'very-good')),
    is_flagged      BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,

  // ─── Counsellor verifications table ──────────────────────────────
  // reviewed_by references admins(id) — not users
  `CREATE TABLE IF NOT EXISTS counsellor_verifications (
    id                       UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id                  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    tier                     VARCHAR(20) NOT NULL CHECK (tier IN ('volunteer', 'professional')),
    real_name_encrypted      TEXT NOT NULL,
    email_encrypted          TEXT NOT NULL,
    institution              VARCHAR(255),
    license_number_encrypted TEXT,
    specialisations          TEXT[],
    statement                TEXT NOT NULL,
    document_url             TEXT,
    status                   VARCHAR(20) NOT NULL DEFAULT 'pending'
                               CHECK (status IN ('pending', 'approved', 'rejected')),
    admin_note               TEXT,
    reviewed_by              UUID REFERENCES admins(id) ON DELETE SET NULL,
    reviewed_at              TIMESTAMPTZ,
    created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,

  // ─── Additive column migrations (safe on existing DB) ────────────
  `ALTER TABLE users
     ADD COLUMN IF NOT EXISTS signup_status VARCHAR(20)
       NOT NULL DEFAULT 'keys_generated'
       CHECK (signup_status IN ('keys_generated', 'pin_set', 'complete'))`,

  `ALTER TABLE users
     ADD COLUMN IF NOT EXISTS agreed_to_terms BOOLEAN NOT NULL DEFAULT FALSE`,

  // Fix role constraint to include counsellor_pending
  `ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check`,
  `ALTER TABLE users ADD CONSTRAINT users_role_check
     CHECK (role IN ('student', 'counsellor_pending', 'counselor', 'admin'))`,

  // ─── Admins additive columns ─────────────────────────────────────────
  `ALTER TABLE admins
     ADD COLUMN IF NOT EXISTS is_super_admin BOOLEAN NOT NULL DEFAULT FALSE`,

  // Set the first/oldest admin as super admin (for existing DBs)
  `UPDATE admins SET is_super_admin = TRUE
   WHERE id = (SELECT id FROM admins ORDER BY created_at ASC LIMIT 1)
   AND NOT EXISTS (SELECT 1 FROM admins WHERE is_super_admin = TRUE)`,

  // ─── Posts additive columns (safe on existing DB) ─────────────────
  `ALTER TABLE posts
     ADD COLUMN IF NOT EXISTS privacy VARCHAR(20) NOT NULL DEFAULT 'public'`,

  `ALTER TABLE posts DROP CONSTRAINT IF EXISTS posts_privacy_check`,
  `ALTER TABLE posts ADD CONSTRAINT posts_privacy_check
     CHECK (privacy IN ('private', 'following_counsellors', 'all_counsellors', 'public'))`,

  `ALTER TABLE posts
     ADD COLUMN IF NOT EXISTS ai_mood VARCHAR(20) DEFAULT NULL`,

  `ALTER TABLE posts DROP CONSTRAINT IF EXISTS posts_ai_mood_check`,
  `ALTER TABLE posts ADD CONSTRAINT posts_ai_mood_check
     CHECK (ai_mood IN ('very-bad', 'bad', 'neutral', 'good', 'very-good') OR ai_mood IS NULL)`,

  `ALTER TABLE posts
     ADD COLUMN IF NOT EXISTS reposts_count INTEGER NOT NULL DEFAULT 0`,

  // ─── Fix counsellor_verifications.reviewed_by → admins ───────────
  `ALTER TABLE counsellor_verifications
     DROP CONSTRAINT IF EXISTS counsellor_verifications_reviewed_by_fkey`,

  `ALTER TABLE counsellor_verifications
     ADD CONSTRAINT counsellor_verifications_reviewed_by_fkey
     FOREIGN KEY (reviewed_by) REFERENCES admins(id) ON DELETE SET NULL`,

  // ─── Indexes ──────────────────────────────────────────────────────
  `CREATE INDEX IF NOT EXISTS idx_users_anonymous_id            ON users(anonymous_id)`,
  `CREATE INDEX IF NOT EXISTS idx_users_public_key_fingerprint  ON users(public_key_fingerprint)`,
  `CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_id        ON refresh_tokens(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_refresh_tokens_token_hash     ON refresh_tokens(token_hash)`,
  `CREATE INDEX IF NOT EXISTS idx_auth_logs_user_id             ON auth_logs(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_mood_entries_user_id          ON mood_entries(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_posts_user_id                 ON posts(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_posts_privacy                 ON posts(privacy)`,
  `CREATE INDEX IF NOT EXISTS idx_counsellor_verifications_user_id ON counsellor_verifications(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_counsellor_verifications_status  ON counsellor_verifications(status)`,
  `CREATE INDEX IF NOT EXISTS idx_admins_username               ON admins(username)`,

  // ─── updated_at trigger function ─────────────────────────────────
  `CREATE OR REPLACE FUNCTION update_updated_at_column()
   RETURNS TRIGGER AS $$
   BEGIN
     NEW.updated_at = NOW();
     RETURN NEW;
   END;
   $$ language 'plpgsql'`,

  `DROP TRIGGER IF EXISTS update_users_updated_at ON users`,
  `CREATE TRIGGER update_users_updated_at
   BEFORE UPDATE ON users
   FOR EACH ROW EXECUTE FUNCTION update_updated_at_column()`,

  `DROP TRIGGER IF EXISTS update_admins_updated_at ON admins`,
  `CREATE TRIGGER update_admins_updated_at
   BEFORE UPDATE ON admins
   FOR EACH ROW EXECUTE FUNCTION update_updated_at_column()`,

  `DROP TRIGGER IF EXISTS update_counsellor_verifications_updated_at ON counsellor_verifications`,
  `CREATE TRIGGER update_counsellor_verifications_updated_at
   BEFORE UPDATE ON counsellor_verifications
   FOR EACH ROW EXECUTE FUNCTION update_updated_at_column()`,

  `DROP TRIGGER IF EXISTS update_posts_updated_at ON posts`,
  `CREATE TRIGGER update_posts_updated_at
   BEFORE UPDATE ON posts
   FOR EACH ROW EXECUTE FUNCTION update_updated_at_column()`,
];

export async function runMigrations(): Promise<void> {
  logger.info('Running database migrations...');
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    for (const sql of migrations) {
      await client.query(sql);
    }
    await client.query('COMMIT');
    logger.info('✅ All migrations completed successfully');
  } catch (error) {
    await client.query('ROLLBACK');
    logger.error('❌ Migration failed', { error: (error as Error).message });
    throw error;
  } finally {
    client.release();
  }
}

// Run directly if called as a script
if (require.main === module) {
  runMigrations()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}
"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.runMigrations = runMigrations;
require("dotenv/config");
const database_1 = require("../config/database");
const logger_1 = __importDefault(require("../utils/logger"));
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
    // ─────────────────────────────────────────────────────────────────────────────
    // PASTE THESE INTO YOUR migrations ARRAY IN src/config/migrate.ts
    // Add them BEFORE the closing ]; of the migrations array
    // All statements are safe — they use IF NOT EXISTS / ADD COLUMN IF NOT EXISTS
    // ─────────────────────────────────────────────────────────────────────────────
    // ─── Fix posts table: rename support_count → likes_count ─────────────────
    // support_count was ambiguous. likes_count is clear.
    // SAFE: uses IF EXISTS so it only runs once.
    `DO $$
   BEGIN
     IF EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_name = 'posts' AND column_name = 'support_count'
     ) AND NOT EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_name = 'posts' AND column_name = 'likes_count'
     ) THEN
       ALTER TABLE posts RENAME COLUMN support_count TO likes_count;
     END IF;
   END $$`,
    // Add likes_count if somehow it was never added (new DB case)
    `ALTER TABLE posts ADD COLUMN IF NOT EXISTS likes_count INTEGER NOT NULL DEFAULT 0`,
    // Add dislikes_count to posts (students/counsellors can dislike a post)
    `ALTER TABLE posts ADD COLUMN IF NOT EXISTS dislikes_count INTEGER NOT NULL DEFAULT 0`,
    // ─── Post likes table ─────────────────────────────────────────────────────
    // Tracks who liked which post. Toggle: insert = like, delete = unlike.
    `CREATE TABLE IF NOT EXISTS post_likes (
    id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    post_id    UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT post_likes_unique UNIQUE (post_id, user_id)
  )`,
    `CREATE INDEX IF NOT EXISTS idx_post_likes_post_id ON post_likes(post_id)`,
    `CREATE INDEX IF NOT EXISTS idx_post_likes_user_id ON post_likes(user_id)`,
    // ─── Post dislikes table ──────────────────────────────────────────────────
    // Separate from likes. A user can like OR dislike, not both.
    `CREATE TABLE IF NOT EXISTS post_dislikes (
    id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    post_id    UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT post_dislikes_unique UNIQUE (post_id, user_id)
  )`,
    `CREATE INDEX IF NOT EXISTS idx_post_dislikes_post_id ON post_dislikes(post_id)`,
    `CREATE INDEX IF NOT EXISTS idx_post_dislikes_user_id ON post_dislikes(user_id)`,
    // ─── Post reposts table ───────────────────────────────────────────────────
    // A repost = sharing someone else's post to your own feed.
    // reposts_count on posts table stays in sync.
    `CREATE TABLE IF NOT EXISTS post_reposts (
    id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    post_id    UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT post_reposts_unique UNIQUE (post_id, user_id)
  )`,
    `CREATE INDEX IF NOT EXISTS idx_post_reposts_post_id ON post_reposts(post_id)`,
    `CREATE INDEX IF NOT EXISTS idx_post_reposts_user_id ON post_reposts(user_id)`,
    // ─── Post reports table ───────────────────────────────────────────────────
    // Any user can report a post. Admin reviews flagged posts.
    `CREATE TABLE IF NOT EXISTS post_reports (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    post_id     UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    reporter_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reason      TEXT NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT post_reports_unique UNIQUE (post_id, reporter_id)
  )`,
    `CREATE INDEX IF NOT EXISTS idx_post_reports_post_id ON post_reports(post_id)`,
    // ─── Comments table ───────────────────────────────────────────────────────
    // comments_count on posts table stays in sync via triggers below.
    // Permission rules (enforced in app logic, not DB):
    //   - Students can only comment on counsellor posts (not other student posts)
    //   - Anyone can comment on their own post
    //   - Counsellors can comment on any post
    `CREATE TABLE IF NOT EXISTS comments (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    post_id     UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    author_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    parent_id   UUID REFERENCES comments(id) ON DELETE CASCADE,
    content     TEXT NOT NULL CHECK (char_length(content) BETWEEN 1 AND 2000),
    likes_count INTEGER NOT NULL DEFAULT 0,
    is_flagged  BOOLEAN NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
    // Safe on existing DB — parent_id may have been added before the table was created in old migrations
    `ALTER TABLE comments
     ADD COLUMN IF NOT EXISTS parent_id UUID REFERENCES comments(id) ON DELETE CASCADE`,
    `CREATE INDEX IF NOT EXISTS idx_comments_post_id   ON comments(post_id)`,
    `CREATE INDEX IF NOT EXISTS idx_comments_author_id ON comments(author_id)`,
    // ─── Comment likes table ──────────────────────────────────────────────────
    // Toggle: insert = like, delete = unlike.
    // likes_count on comments table stays in sync.
    `CREATE TABLE IF NOT EXISTS comment_likes (
    id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    comment_id UUID NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT comment_likes_unique UNIQUE (comment_id, user_id)
  )`,
    `CREATE INDEX IF NOT EXISTS idx_comment_likes_comment_id ON comment_likes(comment_id)`,
    // ─── Comment reports table ────────────────────────────────────────────────
    `CREATE TABLE IF NOT EXISTS comment_reports (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    comment_id  UUID NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
    reporter_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reason      TEXT NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT comment_reports_unique UNIQUE (comment_id, reporter_id)
  )`,
    `CREATE INDEX IF NOT EXISTS idx_comment_reports_comment_id ON comment_reports(comment_id)`,
    // ─── Follows table ────────────────────────────────────────────────────────
    // Students follow counsellors only (enforced in app logic).
    // Used for:
    //   1. Privacy level "following_counsellors" — counsellors the author follows
    //      can see the post
    //   2. Chat restriction — students can only chat with followed counsellors
    //   3. The Follow/Unfollow button on the counsellor strip in vent-space
    `CREATE TABLE IF NOT EXISTS follows (
    id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    follower_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    following_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT follows_unique UNIQUE (follower_id, following_id),
    CONSTRAINT follows_no_self CHECK (follower_id != following_id)
  )`,
    `CREATE INDEX IF NOT EXISTS idx_follows_follower   ON follows(follower_id)`,
    `CREATE INDEX IF NOT EXISTS idx_follows_following  ON follows(following_id)`,
    // ─── Resources table ──────────────────────────────────────────────────────
    // Only counsellors can CREATE resources (enforced in app logic).
    // Both students and counsellors can view, like, dislike, report.
    `CREATE TABLE IF NOT EXISTS resources (
    id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    author_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title          VARCHAR(300) NOT NULL,
    content        TEXT NOT NULL,
    excerpt        VARCHAR(500),
    category       VARCHAR(50) NOT NULL
                     CHECK (category IN (
                       'anxiety','depression','academic','financial',
                       'relationships','family','health','crisis','general'
                     )),
    is_pinned      BOOLEAN NOT NULL DEFAULT FALSE,
    is_published   BOOLEAN NOT NULL DEFAULT TRUE,
    view_count     INTEGER NOT NULL DEFAULT 0,
    likes_count    INTEGER NOT NULL DEFAULT 0,
    dislikes_count INTEGER NOT NULL DEFAULT 0,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
    `CREATE INDEX IF NOT EXISTS idx_resources_author_id ON resources(author_id)`,
    `CREATE INDEX IF NOT EXISTS idx_resources_category  ON resources(category)`,
    `CREATE INDEX IF NOT EXISTS idx_resources_is_pinned ON resources(is_pinned)`,
    // ─── Resource reactions table ─────────────────────────────────────────────
    // One row per user per resource. reaction = 'like' | 'dislike'.
    // Can toggle: like → dislike, dislike → like, or remove.
    `CREATE TABLE IF NOT EXISTS resource_reactions (
    id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    resource_id  UUID NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
    user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reaction     VARCHAR(10) NOT NULL CHECK (reaction IN ('like', 'dislike')),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT resource_reactions_unique UNIQUE (resource_id, user_id)
  )`,
    `CREATE INDEX IF NOT EXISTS idx_resource_reactions_resource_id ON resource_reactions(resource_id)`,
    `CREATE INDEX IF NOT EXISTS idx_resource_reactions_user_id     ON resource_reactions(user_id)`,
    // ─── Resource views table ─────────────────────────────────────────────────
    // One row per viewer per resource (unique — no duplicates).
    // Counsellors can see view stats for their own articles.
    `CREATE TABLE IF NOT EXISTS resource_views (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    resource_id UUID NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
    viewer_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    viewed_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT resource_views_unique UNIQUE (resource_id, viewer_id)
  )`,
    `CREATE INDEX IF NOT EXISTS idx_resource_views_resource_id ON resource_views(resource_id)`,
    // ─── Resource reports table ───────────────────────────────────────────────
    `CREATE TABLE IF NOT EXISTS resource_reports (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    resource_id UUID NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
    reporter_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reason      TEXT NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT resource_reports_unique UNIQUE (resource_id, reporter_id)
  )`,
    `CREATE INDEX IF NOT EXISTS idx_resource_reports_resource_id ON resource_reports(resource_id)`,
    // ─── DB Triggers: keep counter columns in sync automatically ─────────────
    // Instead of doing manual UPDATE in every service function,
    // these triggers keep counts accurate even if rows are inserted/deleted
    // from outside the app (e.g. admin tools, tests).
    // Function: recalculate posts.likes_count
    `CREATE OR REPLACE FUNCTION sync_post_likes_count()
   RETURNS TRIGGER AS $$
   BEGIN
     IF TG_OP = 'INSERT' THEN
       UPDATE posts SET likes_count = likes_count + 1 WHERE id = NEW.post_id;
     ELSIF TG_OP = 'DELETE' THEN
       UPDATE posts SET likes_count = GREATEST(likes_count - 1, 0) WHERE id = OLD.post_id;
     END IF;
     RETURN NULL;
   END;
   $$ LANGUAGE plpgsql`,
    `DROP TRIGGER IF EXISTS trg_post_likes_count ON post_likes`,
    `CREATE TRIGGER trg_post_likes_count
   AFTER INSERT OR DELETE ON post_likes
   FOR EACH ROW EXECUTE FUNCTION sync_post_likes_count()`,
    // Function: recalculate posts.dislikes_count
    `CREATE OR REPLACE FUNCTION sync_post_dislikes_count()
   RETURNS TRIGGER AS $$
   BEGIN
     IF TG_OP = 'INSERT' THEN
       UPDATE posts SET dislikes_count = dislikes_count + 1 WHERE id = NEW.post_id;
     ELSIF TG_OP = 'DELETE' THEN
       UPDATE posts SET dislikes_count = GREATEST(dislikes_count - 1, 0) WHERE id = OLD.post_id;
     END IF;
     RETURN NULL;
   END;
   $$ LANGUAGE plpgsql`,
    `DROP TRIGGER IF EXISTS trg_post_dislikes_count ON post_dislikes`,
    `CREATE TRIGGER trg_post_dislikes_count
   AFTER INSERT OR DELETE ON post_dislikes
   FOR EACH ROW EXECUTE FUNCTION sync_post_dislikes_count()`,
    // Function: recalculate posts.reposts_count
    `CREATE OR REPLACE FUNCTION sync_post_reposts_count()
   RETURNS TRIGGER AS $$
   BEGIN
     IF TG_OP = 'INSERT' THEN
       UPDATE posts SET reposts_count = reposts_count + 1 WHERE id = NEW.post_id;
     ELSIF TG_OP = 'DELETE' THEN
       UPDATE posts SET reposts_count = GREATEST(reposts_count - 1, 0) WHERE id = OLD.post_id;
     END IF;
     RETURN NULL;
   END;
   $$ LANGUAGE plpgsql`,
    `DROP TRIGGER IF EXISTS trg_post_reposts_count ON post_reposts`,
    `CREATE TRIGGER trg_post_reposts_count
   AFTER INSERT OR DELETE ON post_reposts
   FOR EACH ROW EXECUTE FUNCTION sync_post_reposts_count()`,
    // Function: recalculate posts.comments_count
    `CREATE OR REPLACE FUNCTION sync_post_comments_count()
   RETURNS TRIGGER AS $$
   BEGIN
     IF TG_OP = 'INSERT' THEN
       UPDATE posts SET comments_count = comments_count + 1 WHERE id = NEW.post_id;
     ELSIF TG_OP = 'DELETE' THEN
       UPDATE posts SET comments_count = GREATEST(comments_count - 1, 0) WHERE id = OLD.post_id;
     END IF;
     RETURN NULL;
   END;
   $$ LANGUAGE plpgsql`,
    `DROP TRIGGER IF EXISTS trg_post_comments_count ON comments`,
    `CREATE TRIGGER trg_post_comments_count
   AFTER INSERT OR DELETE ON comments
   FOR EACH ROW EXECUTE FUNCTION sync_post_comments_count()`,
    // Function: recalculate comments.likes_count
    `CREATE OR REPLACE FUNCTION sync_comment_likes_count()
   RETURNS TRIGGER AS $$
   BEGIN
     IF TG_OP = 'INSERT' THEN
       UPDATE comments SET likes_count = likes_count + 1 WHERE id = NEW.comment_id;
     ELSIF TG_OP = 'DELETE' THEN
       UPDATE comments SET likes_count = GREATEST(likes_count - 1, 0) WHERE id = OLD.comment_id;
     END IF;
     RETURN NULL;
   END;
   $$ LANGUAGE plpgsql`,
    `DROP TRIGGER IF EXISTS trg_comment_likes_count ON comment_likes`,
    `CREATE TRIGGER trg_comment_likes_count
   AFTER INSERT OR DELETE ON comment_likes
   FOR EACH ROW EXECUTE FUNCTION sync_comment_likes_count()`,
    // Function: recalculate resources.likes_count and dislikes_count
    `CREATE OR REPLACE FUNCTION sync_resource_reaction_counts()
   RETURNS TRIGGER AS $$
   DECLARE
     rid UUID;
   BEGIN
     rid := COALESCE(NEW.resource_id, OLD.resource_id);
     UPDATE resources SET
       likes_count    = (SELECT COUNT(*) FROM resource_reactions WHERE resource_id = rid AND reaction = 'like'),
       dislikes_count = (SELECT COUNT(*) FROM resource_reactions WHERE resource_id = rid AND reaction = 'dislike')
     WHERE id = rid;
     RETURN NULL;
   END;
   $$ LANGUAGE plpgsql`,
    `DROP TRIGGER IF EXISTS trg_resource_reaction_counts ON resource_reactions`,
    `CREATE TRIGGER trg_resource_reaction_counts
   AFTER INSERT OR UPDATE OR DELETE ON resource_reactions
   FOR EACH ROW EXECUTE FUNCTION sync_resource_reaction_counts()`,
    // ─── updated_at triggers for new tables ──────────────────────────────────
    `DROP TRIGGER IF EXISTS update_comments_updated_at ON comments`,
    `CREATE TRIGGER update_comments_updated_at
   BEFORE UPDATE ON comments
   FOR EACH ROW EXECUTE FUNCTION update_updated_at_column()`,
    `DROP TRIGGER IF EXISTS update_resources_updated_at ON resources`,
    `CREATE TRIGGER update_resources_updated_at
   BEFORE UPDATE ON resources
   FOR EACH ROW EXECUTE FUNCTION update_updated_at_column()`,
    // ─── Reposted from link ───────────────────────────────────────────
    // Allows a post to refer to an original post it was reposted from.
    // CASCADE DELETE: if the original is deleted, the repost is too.
    `ALTER TABLE posts ADD COLUMN IF NOT EXISTS reposted_from_id UUID REFERENCES posts(id) ON DELETE CASCADE`,
    `CREATE INDEX IF NOT EXISTS idx_posts_reposted_from ON posts(reposted_from_id)`,
    // Function: recalculate original post's reposts_count based on independent repost rows
    `CREATE OR REPLACE FUNCTION sync_independent_reposts_count()
   RETURNS TRIGGER AS $$
   BEGIN
     IF TG_OP = 'INSERT' AND NEW.reposted_from_id IS NOT NULL THEN
       UPDATE posts SET reposts_count = reposts_count + 1 WHERE id = NEW.reposted_from_id;
     ELSIF TG_OP = 'DELETE' AND OLD.reposted_from_id IS NOT NULL THEN
       UPDATE posts SET reposts_count = GREATEST(reposts_count - 1, 0) WHERE id = OLD.reposted_from_id;
     END IF;
     RETURN NULL;
   END;
   $$ LANGUAGE plpgsql`,
    `DROP TRIGGER IF EXISTS trg_independent_reposts_count ON posts`,
    `CREATE TRIGGER trg_independent_reposts_count
   AFTER INSERT OR DELETE ON posts
   FOR EACH ROW EXECUTE FUNCTION sync_independent_reposts_count()`,
    // ─── FINAL CLEANUP & SYNC ──────────────────────────────────────────
    // Per user request: delete all old repost records and reset counts
    `DELETE FROM post_reposts`,
    `UPDATE posts SET reposts_count = 0`,
    // Re-sync counts from TRUE independent reposts (if any exist)
    `UPDATE posts p SET reposts_count = (SELECT COUNT(*) FROM posts WHERE reposted_from_id = p.id)`,
    `DROP TABLE IF EXISTS post_reposts`,
    // ─── Real-Time Chat & "Double-Blind" Schemas ──────────────────────
    // Device Tokens for FCM
    `CREATE TABLE IF NOT EXISTS device_tokens (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    fcm_token   TEXT UNIQUE NOT NULL,
    device_name VARCHAR(255),
    last_used   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
    `CREATE INDEX IF NOT EXISTS idx_device_tokens_user_id ON device_tokens(user_id)`,
    // Chat Sessions (Student <-> Counsellor mapping)
    `CREATE TABLE IF NOT EXISTS chat_sessions (
    id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    student_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    counsellor_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status         VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived', 'blocked')),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chat_sessions_unique UNIQUE (student_id, counsellor_id)
  )`,
    `CREATE INDEX IF NOT EXISTS idx_chat_sessions_student_id ON chat_sessions(student_id)`,
    `CREATE INDEX IF NOT EXISTS idx_chat_sessions_counsellor_id ON chat_sessions(counsellor_id)`,
    `DROP TRIGGER IF EXISTS update_chat_sessions_updated_at ON chat_sessions`,
    `CREATE TRIGGER update_chat_sessions_updated_at
   BEFORE UPDATE ON chat_sessions
   FOR EACH ROW EXECUTE FUNCTION update_updated_at_column()`,
    // Chat Messages (E2E Encrypted: RSA + AES)
    `CREATE TABLE IF NOT EXISTS chat_messages (
    id                        UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    session_id                UUID NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
    sender_id                 UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    encrypted_blob            TEXT NOT NULL,
    wrapped_aes_key_sender    TEXT NOT NULL,
    wrapped_aes_key_recipient TEXT NOT NULL,
    read_at                   TIMESTAMPTZ,
    created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
    `CREATE INDEX IF NOT EXISTS idx_chat_messages_session_id ON chat_messages(session_id)`,
    `CREATE INDEX IF NOT EXISTS idx_chat_messages_created_at ON chat_messages(created_at)`,
    `ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ`,
    // Chat Reports
    `CREATE TABLE IF NOT EXISTS chat_reports (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    session_id  UUID NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
    reporter_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reason      TEXT NOT NULL,
    status      VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'reviewed', 'resolved')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
    `CREATE INDEX IF NOT EXISTS idx_chat_reports_session_id ON chat_reports(session_id)`,
    // Counsellor Private Notes (E2E Encrypted by Counsellor's Public Key only)
    `CREATE TABLE IF NOT EXISTS counsellor_notes (
    id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    counsellor_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    student_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    encrypted_note TEXT NOT NULL,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT counsellor_notes_unique UNIQUE (counsellor_id, student_id)
  )`,
    `CREATE INDEX IF NOT EXISTS idx_counsellor_notes_counsellor_id ON counsellor_notes(counsellor_id)`,
    `DROP TRIGGER IF EXISTS update_counsellor_notes_updated_at ON counsellor_notes`,
    `CREATE TRIGGER update_counsellor_notes_updated_at
   BEFORE UPDATE ON counsellor_notes
   FOR EACH ROW EXECUTE FUNCTION update_updated_at_column()`,
    // Moderation status/audit columns across all report tables
    `ALTER TABLE post_reports ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'pending'`,
    `ALTER TABLE post_reports ADD COLUMN IF NOT EXISTS admin_note TEXT`,
    `ALTER TABLE post_reports ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES admins(id) ON DELETE SET NULL`,
    `ALTER TABLE post_reports ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ`,
    `ALTER TABLE comment_reports ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'pending'`,
    `ALTER TABLE comment_reports ADD COLUMN IF NOT EXISTS admin_note TEXT`,
    `ALTER TABLE comment_reports ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES admins(id) ON DELETE SET NULL`,
    `ALTER TABLE comment_reports ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ`,
    `ALTER TABLE resource_reports ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'pending'`,
    `ALTER TABLE resource_reports ADD COLUMN IF NOT EXISTS admin_note TEXT`,
    `ALTER TABLE resource_reports ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES admins(id) ON DELETE SET NULL`,
    `ALTER TABLE resource_reports ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ`,
    `ALTER TABLE chat_reports ADD COLUMN IF NOT EXISTS admin_note TEXT`,
    `ALTER TABLE chat_reports ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES admins(id) ON DELETE SET NULL`,
    `ALTER TABLE chat_reports ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ`,
    `ALTER TABLE chat_reports DROP CONSTRAINT IF EXISTS chat_reports_status_check`,
    `ALTER TABLE chat_reports ADD CONSTRAINT chat_reports_status_check CHECK (status IN ('pending', 'reviewed', 'resolved', 'dismissed'))`,
    // Token version counter for immediate access-token revocation across all devices
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0`,
    // Allow counsellor post privacy tiers (following_students, all_students)
    `ALTER TABLE posts DROP CONSTRAINT IF EXISTS posts_privacy_check`,
    `ALTER TABLE posts ADD CONSTRAINT posts_privacy_check
     CHECK (privacy IN ('private', 'following_counsellors', 'all_counsellors', 'following_students', 'all_students', 'public'))`,
    // Contact form submissions
    `CREATE TABLE IF NOT EXISTS contact_messages (
    id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name       VARCHAR(150) NOT NULL,
    email      VARCHAR(255) NOT NULL,
    subject    VARCHAR(255) NOT NULL,
    message    TEXT NOT NULL,
    ip_address VARCHAR(45),
    status     VARCHAR(20) NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'read', 'resolved')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
    // Drop legacy orphaned repost trigger function (post_reposts table was already dropped)
    `DROP FUNCTION IF EXISTS sync_post_reposts_count() CASCADE`,
];
async function runMigrations() {
    logger_1.default.info('Running database migrations...');
    const client = await database_1.pool.connect();
    try {
        await client.query('BEGIN');
        for (const sql of migrations) {
            await client.query(sql);
        }
        await client.query('COMMIT');
        logger_1.default.info('✅ All migrations completed successfully');
    }
    catch (error) {
        await client.query('ROLLBACK');
        logger_1.default.error('❌ Migration failed', { error: error.message });
        console.error("PG ERROR DETAILS:", error);
        throw error;
    }
    finally {
        client.release();
    }
}
// Run directly if called as a script
if (require.main === module) {
    runMigrations()
        .then(() => process.exit(0))
        .catch(() => process.exit(1));
}
//# sourceMappingURL=migrate.js.map
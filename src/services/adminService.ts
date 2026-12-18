import bcrypt from "bcryptjs";
import { pool, query } from "../config/database";
import { AppError } from "../types";
import logger from "../utils/logger";
import { decryptField } from "./counsellorService";
import {
  sendApplicationApproved,
  sendApplicationRejected,
} from "./emailService";

// ═══════════════════════════════════════════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════════════════════════════════════════

export interface AdminRecord {
  id: string;
  username: string;
  email: string;
  full_name: string;
  is_super_admin: boolean;
  is_active: boolean;
  last_login?: Date;
  created_at: Date;
}

// ═══════════════════════════════════════════════════════════════════════════════
// ADMIN ACCOUNT MANAGEMENT
// ═══════════════════════════════════════════════════════════════════════════════

// ─── Seed First Admin (Super Admin) From .env ─────────────────────────────────

export async function seedFirstAdmin(): Promise<void> {
  const username = process.env.ADMIN_USERNAME;
  const password = process.env.ADMIN_PASSWORD;
  const email = process.env.ADMIN_EMAIL;
  const fullName = process.env.ADMIN_FULL_NAME || "VentSafe Admin";

  if (!username || !password || !email) {
    logger.warn(
      "⚠️  ADMIN_USERNAME, ADMIN_PASSWORD, ADMIN_EMAIL not set — skipping admin seed",
    );
    return;
  }

  const existing = await query(`SELECT id FROM admins LIMIT 1`, []);
  if (existing.length > 0) {
    logger.info("Admin already exists — skipping seed");
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  await query(
    `INSERT INTO admins (username, password_hash, email, full_name, is_super_admin)
     VALUES ($1, $2, $3, $4, TRUE)`,
    [username, passwordHash, email, fullName],
  );
  logger.info("✅ First super admin account created", { username, email });
}

// ─── Find Admin By Username ───────────────────────────────────────────────────

export async function findAdminByUsername(username: string): Promise<any> {
  const rows = await query(
    `SELECT * FROM admins WHERE username = $1 AND is_active = TRUE`,
    [username],
  );
  return rows[0] || null;
}

// ─── Find Admin By ID ─────────────────────────────────────────────────────────

export async function findAdminById(id: string): Promise<AdminRecord | null> {
  const rows = (await query(
    `SELECT id, username, email, full_name, is_super_admin, is_active, last_login, created_at
     FROM admins WHERE id = $1`,
    [id],
  )) as AdminRecord[];
  return rows[0] || null;
}

// ─── Update Last Login ────────────────────────────────────────────────────────

export async function updateAdminLastLogin(id: string): Promise<void> {
  await query(`UPDATE admins SET last_login = NOW() WHERE id = $1`, [id]);
}

// ─── Create New Admin (Regular) ───────────────────────────────────────────────

export async function createAdmin(
  payload: {
    username: string;
    password: string;
    email: string;
    fullName: string;
  },
  createdById: string,
): Promise<AdminRecord> {
  const { username, password, email, fullName } = payload;

  const existing = await query(
    `SELECT id FROM admins WHERE username = $1 OR email = $2`,
    [username, email],
  );
  if (existing.length > 0) {
    throw new AppError(
      "Username or email already exists.",
      409,
      "ADMIN_EXISTS",
    );
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const rows = (await query(
    `INSERT INTO admins (username, password_hash, email, full_name, is_super_admin, created_by)
     VALUES ($1, $2, $3, $4, FALSE, $5)
     RETURNING id, username, email, full_name, is_super_admin, is_active, created_at`,
    [username, passwordHash, email, fullName, createdById],
  )) as AdminRecord[];

  logger.info("New admin created", { username, createdBy: createdById });
  return rows[0];
}

// ─── List All Admins ──────────────────────────────────────────────────────────

export async function listAdmins(): Promise<AdminRecord[]> {
  return query(
    `SELECT id, username, email, full_name, is_super_admin, is_active, last_login, created_at
     FROM admins ORDER BY is_super_admin DESC, created_at ASC`,
    [],
  ) as Promise<AdminRecord[]>;
}

// ─── Deactivate Admin ─────────────────────────────────────────────────────────

export async function deactivateAdmin(
  id: string,
  requestingAdminId: string,
): Promise<void> {
  const target = await findAdminById(id);
  if (!target) throw new AppError("Admin not found.", 404, "NOT_FOUND");

  // Cannot deactivate a super admin
  if (target.is_super_admin) {
    throw new AppError(
      "Super admins cannot be deactivated.",
      400,
      "CANNOT_DEACTIVATE_SUPER",
    );
  }

  // Prevent deactivating the last active admin
  const activeCount = (await query(
    `SELECT COUNT(*) as count FROM admins WHERE is_active = TRUE`,
    [],
  )) as { count: string }[];
  if (parseInt(activeCount[0].count) <= 1) {
    throw new AppError(
      "Cannot deactivate the last active admin.",
      400,
      "LAST_ADMIN",
    );
  }

  await query(
    `UPDATE admins SET is_active = FALSE, updated_at = NOW() WHERE id = $1`,
    [id],
  );
  logger.info("Admin deactivated", { id, by: requestingAdminId });
}

// ─── Promote Admin To Super Admin ────────────────────────────────────────────

export async function promoteToSuperAdmin(
  id: string,
  requestingAdminId: string,
): Promise<void> {
  const target = await findAdminById(id);
  if (!target) throw new AppError("Admin not found.", 404, "NOT_FOUND");
  if (target.is_super_admin)
    throw new AppError("Admin is already a super admin.", 400, "ALREADY_SUPER");

  await query(
    `UPDATE admins SET is_super_admin = TRUE, updated_at = NOW() WHERE id = $1`,
    [id],
  );
  logger.info("Admin promoted to super admin", { id, by: requestingAdminId });
}

// ─── Demote Super Admin To Regular Admin ─────────────────────────────────────

export async function demoteFromSuperAdmin(
  id: string,
  requestingAdminId: string,
): Promise<void> {
  if (id === requestingAdminId) {
    throw new AppError("You cannot demote yourself.", 400, "SELF_DEMOTE");
  }

  const target = await findAdminById(id);
  if (!target) throw new AppError("Admin not found.", 404, "NOT_FOUND");
  if (!target.is_super_admin)
    throw new AppError("Admin is not a super admin.", 400, "NOT_SUPER");

  // Must always have at least one super admin
  const superCount = (await query(
    `SELECT COUNT(*) as count FROM admins WHERE is_super_admin = TRUE AND is_active = TRUE`,
    [],
  )) as { count: string }[];
  if (parseInt(superCount[0].count) <= 1) {
    throw new AppError(
      "Cannot demote the last super admin.",
      400,
      "LAST_SUPER_ADMIN",
    );
  }

  await query(
    `UPDATE admins SET is_super_admin = FALSE, updated_at = NOW() WHERE id = $1`,
    [id],
  );
  logger.info("Admin demoted from super admin", { id, by: requestingAdminId });
}

// ─── Get Dashboard Stats ──────────────────────────────────────────────────────

export async function getDashboardStats() {
  const [students, counsellors, pending, approved, rejected] =
    await Promise.all([
      query(
        `SELECT COUNT(*) as count FROM users WHERE role = 'student' AND is_active = TRUE`,
        [],
      ) as Promise<{ count: string }[]>,
      query(
        `SELECT COUNT(*) as count FROM users WHERE role = 'counselor' AND is_active = TRUE`,
        [],
      ) as Promise<{ count: string }[]>,
      query(
        `SELECT COUNT(*) as count FROM counsellor_verifications WHERE status = 'pending'`,
        [],
      ) as Promise<{ count: string }[]>,
      query(
        `SELECT COUNT(*) as count FROM counsellor_verifications WHERE status = 'approved'`,
        [],
      ) as Promise<{ count: string }[]>,
      query(
        `SELECT COUNT(*) as count FROM counsellor_verifications WHERE status = 'rejected'`,
        [],
      ) as Promise<{ count: string }[]>,
    ]);

  return {
    totalStudents: parseInt(students[0].count),
    totalCounsellors: parseInt(counsellors[0].count),
    pendingApplications: parseInt(pending[0].count),
    approvedApplications: parseInt(approved[0].count),
    rejectedApplications: parseInt(rejected[0].count),
  };
}

// ═══════════════════════════════════════════════════════════════════════════════
// COUNSELLOR APPLICATION MANAGEMENT
// ═══════════════════════════════════════════════════════════════════════════════

function decryptRow(row: any) {
  return {
    ...row,
    realName: decryptField(row.real_name_encrypted),
    email: decryptField(row.email_encrypted),
    licenseNumber: row.license_number_encrypted
      ? decryptField(row.license_number_encrypted)
      : null,
    real_name_encrypted: undefined,
    email_encrypted: undefined,
    license_number_encrypted: undefined,
  };
}

export async function getAllApplications(status?: string) {
  const rows = await query(
    `SELECT
       cv.id, cv.tier, cv.status,
       cv.real_name_encrypted, cv.email_encrypted,
       cv.institution, cv.license_number_encrypted,
       cv.specialisations, cv.statement, cv.document_url,
       cv.admin_note, cv.reviewed_at, cv.created_at,
       u.anonymous_name, u.anonymous_id, u.gender,
       a.username AS reviewed_by_username, a.full_name AS reviewed_by_name
     FROM counsellor_verifications cv
     JOIN users u ON u.id = cv.user_id
     LEFT JOIN admins a ON a.id = cv.reviewed_by
     ${status ? "WHERE cv.status = $1" : ""}
     ORDER BY cv.created_at DESC`,
    status ? [status] : [],
  );
  return rows.map(decryptRow);
}

export async function getPendingApplications() {
  return getAllApplications("pending");
}

export async function approveApplication(
  applicationId: string,
  adminId: string,
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      `SELECT cv.*, u.id as user_id, u.anonymous_name
       FROM counsellor_verifications cv
       JOIN users u ON u.id = cv.user_id
       WHERE cv.id = $1`,
      [applicationId],
    );
    if (rows.length === 0)
      throw new AppError("Application not found.", 404, "NOT_FOUND");
    const app = rows[0];
    if (app.status !== "pending")
      throw new AppError("Application is not pending.", 400, "NOT_PENDING");

    await client.query(
      `UPDATE counsellor_verifications
       SET status = 'approved', reviewed_by = $1, reviewed_at = NOW(), updated_at = NOW()
       WHERE id = $2`,
      [adminId, applicationId],
    );
    await client.query(
      `UPDATE users SET role = 'counselor', signup_status = 'complete', updated_at = NOW()
       WHERE id = $1`,
      [app.user_id],
    );
    await client.query("COMMIT");
    logger.info("Application approved", { applicationId, adminId });

    const email = decryptField(app.email_encrypted);
    sendApplicationApproved(email, app.anonymous_name, app.tier).catch(
      (err) => {
        logger.warn("Failed to send approval email", { error: err.message });
      },
    );
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function rejectApplication(
  applicationId: string,
  adminId: string,
  reason?: string,
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      `SELECT cv.*, u.id as user_id, u.anonymous_name
       FROM counsellor_verifications cv
       JOIN users u ON u.id = cv.user_id
       WHERE cv.id = $1`,
      [applicationId],
    );
    if (rows.length === 0)
      throw new AppError("Application not found.", 404, "NOT_FOUND");
    const app = rows[0];
    if (app.status !== "pending")
      throw new AppError("Application is not pending.", 400, "NOT_PENDING");

    await client.query(
      `UPDATE counsellor_verifications
       SET status = 'rejected', reviewed_by = $1, reviewed_at = NOW(),
           admin_note = $2, updated_at = NOW()
       WHERE id = $3`,
      [adminId, reason || null, applicationId],
    );
    await client.query(
      `UPDATE users SET role = 'student', updated_at = NOW() WHERE id = $1`,
      [app.user_id],
    );
    await client.query("COMMIT");
    logger.info("Application rejected", { applicationId, adminId });

    const email = decryptField(app.email_encrypted);
    sendApplicationRejected(email, app.anonymous_name, reason).catch((err) => {
      logger.warn("Failed to send rejection email", { error: err.message });
    });
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// ─── Get Users (with filters) ─────────────────────────────────────────────────

export interface UserRecord {
  id: string;
  anonymous_id: string;
  anonymous_name: string;
  gender: string;
  role: string;
  is_active: boolean;
  is_online: boolean;
  signup_status: string;
  last_seen?: Date;
  created_at: Date;
  // counsellor fields
  tier?: string;
  specialisations?: string[];
  counsellor_status?: string;
}

export async function getUsers(filters: {
  role?: string;
  gender?: string;
  status?: string;
  sort?: string;
  page?: number;
  limit?: number;
}): Promise<{ users: UserRecord[]; total: number }> {
  const {
    role,
    gender,
    status,
    sort = "newest",
    page = 1,
    limit = 20,
  } = filters;
  const offset = (page - 1) * limit;

  const conditions: string[] = [];
  const params: any[] = [];
  let paramCount = 0;

  if (role && role !== "all") {
    paramCount++;
    conditions.push(`u.role = $${paramCount}`);
    params.push(role === "counsellor" ? "counselor" : role);
  } else {
    // Exclude admins from user list
    conditions.push(`u.role != 'admin'`);
  }

  if (gender && gender !== "all") {
    paramCount++;
    conditions.push(`u.gender = $${paramCount}`);
    params.push(gender);
  }

  if (status && status !== "all") {
    paramCount++;
    conditions.push(`u.is_active = $${paramCount}`);
    params.push(status === "active");
  }

  const where =
    conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const orderBy =
    sort === "oldest"
      ? "u.created_at ASC"
      : sort === "last_seen"
        ? "u.last_seen DESC NULLS LAST"
        : "u.created_at DESC";

  // Get total count
  const countRows = (await query(
    `SELECT COUNT(*) as count FROM users u ${where}`,
    params,
  )) as { count: string }[];
  const total = parseInt(countRows[0].count);

  // Get paginated users with counsellor info if applicable
  const rows = (await query(
    `SELECT
       u.id, u.anonymous_id, u.anonymous_name, u.gender,
       u.role, u.is_active, u.is_online, u.signup_status,
       u.last_seen, u.created_at,
       cv.tier, cv.specialisations, cv.status as counsellor_status
     FROM users u
     LEFT JOIN counsellor_verifications cv ON cv.user_id = u.id
     ${where}
     ORDER BY ${orderBy}
     LIMIT $${paramCount + 1} OFFSET $${paramCount + 2}`,
    [...params, limit, offset],
  )) as UserRecord[];

  return { users: rows, total };
}

// ─── Deactivate / Reactivate User ─────────────────────────────────────────────

export async function setUserActiveStatus(
  userId: string,
  isActive: boolean,
  adminId: string,
): Promise<void> {
  const rows = await query(`SELECT id, role FROM users WHERE id = $1`, [
    userId,
  ]);
  if (rows.length === 0)
    throw new AppError("User not found.", 404, "NOT_FOUND");

  await query(
    `UPDATE users SET is_active = $1, updated_at = NOW() WHERE id = $2`,
    [isActive, userId],
  );
  logger.info(`User ${isActive ? "activated" : "deactivated"}`, {
    userId,
    by: adminId,
  });
}

// ─── Security & Auth Audit Logs (auth_logs) ───────────────────────────────────

export interface AuthLogRecord {
  id: string;
  user_id: string | null;
  anonymous_id: string;
  anonymous_name: string | null;
  user_role: string | null;
  action: string;
  ip_address: string | null;
  user_agent: string | null;
  success: boolean;
  failure_reason: string | null;
  created_at: Date;
}

export async function getAuthLogs(filters: {
  action?: string;
  success?: string;
  search?: string;
  page?: number;
  limit?: number;
}): Promise<{
  logs: AuthLogRecord[];
  total: number;
  summary: { totalLogs: number; failedCount: number; last24hCount: number };
}> {
  const {
    action,
    success,
    search,
    page = 1,
    limit = 30,
  } = filters;

  const safeLimit = Math.min(Math.max(limit, 1), 100);
  const safePage = Math.max(page, 1);
  const offset = (safePage - 1) * safeLimit;

  const conditions: string[] = [];
  const params: any[] = [];
  let paramCount = 0;

  if (action && action !== "all") {
    paramCount++;
    conditions.push(`al.action = $${paramCount}`);
    params.push(action);
  }

  if (success === "true" || success === "false") {
    paramCount++;
    conditions.push(`al.success = $${paramCount}`);
    params.push(success === "true");
  }

  if (search && search.trim()) {
    paramCount++;
    conditions.push(
      `(al.anonymous_id ILIKE $${paramCount} OR COALESCE(u.anonymous_name, '') ILIKE $${paramCount} OR COALESCE(al.ip_address, '') ILIKE $${paramCount} OR COALESCE(al.failure_reason, '') ILIKE $${paramCount})`,
    );
    params.push(`%${search.trim()}%`);
  }

  const where =
    conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const countRows = (await query(
    `SELECT COUNT(*) AS count
     FROM auth_logs al
     LEFT JOIN users u ON u.id = al.user_id
     ${where}`,
    params,
  )) as { count: string }[];

  const summaryRows = (await query(
    `SELECT
       COUNT(*)::text AS total_logs,
       COUNT(*) FILTER (WHERE success = FALSE)::text AS failed_count,
       COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '24 hours')::text AS last_24h_count
     FROM auth_logs`,
  )) as { total_logs: string; failed_count: string; last_24h_count: string }[];

  const logs = (await query(
    `SELECT
       al.id,
       al.user_id,
       al.anonymous_id,
       u.anonymous_name,
       u.role AS user_role,
       al.action,
       al.ip_address,
       al.user_agent,
       al.success,
       al.failure_reason,
       al.created_at
     FROM auth_logs al
     LEFT JOIN users u ON u.id = al.user_id
     ${where}
     ORDER BY al.created_at DESC
     LIMIT $${paramCount + 1} OFFSET $${paramCount + 2}`,
    [...params, safeLimit, offset],
  )) as AuthLogRecord[];

  const s = summaryRows[0] ?? {
    total_logs: "0",
    failed_count: "0",
    last_24h_count: "0",
  };

  return {
    logs,
    total: parseInt(countRows[0]?.count ?? "0", 10),
    summary: {
      totalLogs: parseInt(s.total_logs, 10),
      failedCount: parseInt(s.failed_count, 10),
      last24hCount: parseInt(s.last_24h_count, 10),
    },
  };
}

// ─── Unified Moderation Center ────────────────────────────────────────────────

export type ModerationReportType = "post" | "comment" | "resource" | "chat";
export type ModerationStatus = "pending" | "reviewed" | "resolved" | "dismissed";

export interface ModerationReportItem {
  id: string;
  type: ModerationReportType;
  target_id: string;
  reason: string;
  status: ModerationStatus;
  admin_note: string | null;
  created_at: Date;
  reviewed_at: Date | null;
  reviewed_by_name: string | null;
  reporter_id: string;
  reporter_name: string;
  target_author_id: string | null;
  target_author_name: string | null;
  target_author_active: boolean | null;
  content_preview: string | null;
  target_title: string | null;
  category: string | null;
  is_flagged: boolean;
  session_status: string | null;
}

const REPORT_TABLE_MAP: Record<
  ModerationReportType,
  { reportTable: string; targetTable: string; targetFk: string; hasFlagged: boolean }
> = {
  post: { reportTable: "post_reports", targetTable: "posts", targetFk: "post_id", hasFlagged: true },
  comment: { reportTable: "comment_reports", targetTable: "comments", targetFk: "comment_id", hasFlagged: true },
  resource: { reportTable: "resource_reports", targetTable: "resources", targetFk: "resource_id", hasFlagged: false },
  chat: { reportTable: "chat_reports", targetTable: "chat_sessions", targetFk: "session_id", hasFlagged: false },
};

const MODERATION_UNION_SQL = `
  SELECT
    pr.id,
    'post'::text AS type,
    pr.post_id AS target_id,
    pr.reason,
    pr.status,
    pr.admin_note,
    pr.created_at,
    pr.reviewed_at,
    ra.username AS reviewed_by_name,
    pr.reporter_id,
    rep.anonymous_name AS reporter_name,
    p.user_id AS target_author_id,
    auth.anonymous_name AS target_author_name,
    auth.is_active AS target_author_active,
    LEFT(p.content, 280) AS content_preview,
    NULL::text AS target_title,
    p.category,
    p.is_flagged,
    NULL::text AS session_status
  FROM post_reports pr
  JOIN posts p ON p.id = pr.post_id
  JOIN users rep ON rep.id = pr.reporter_id
  JOIN users auth ON auth.id = p.user_id
  LEFT JOIN admins ra ON ra.id = pr.reviewed_by

  UNION ALL

  SELECT
    cr.id,
    'comment'::text AS type,
    cr.comment_id AS target_id,
    cr.reason,
    cr.status,
    cr.admin_note,
    cr.created_at,
    cr.reviewed_at,
    ra.username AS reviewed_by_name,
    cr.reporter_id,
    rep.anonymous_name AS reporter_name,
    c.author_id AS target_author_id,
    auth.anonymous_name AS target_author_name,
    auth.is_active AS target_author_active,
    LEFT(c.content, 280) AS content_preview,
    NULL::text AS target_title,
    NULL::text AS category,
    c.is_flagged,
    NULL::text AS session_status
  FROM comment_reports cr
  JOIN comments c ON c.id = cr.comment_id
  JOIN users rep ON rep.id = cr.reporter_id
  JOIN users auth ON auth.id = c.author_id
  LEFT JOIN admins ra ON ra.id = cr.reviewed_by

  UNION ALL

  SELECT
    rr.id,
    'resource'::text AS type,
    rr.resource_id AS target_id,
    rr.reason,
    rr.status,
    rr.admin_note,
    rr.created_at,
    rr.reviewed_at,
    ra.username AS reviewed_by_name,
    rr.reporter_id,
    rep.anonymous_name AS reporter_name,
    r.author_id AS target_author_id,
    auth.anonymous_name AS target_author_name,
    auth.is_active AS target_author_active,
    LEFT(COALESCE(r.excerpt, r.content), 280) AS content_preview,
    r.title AS target_title,
    r.category,
    FALSE AS is_flagged,
    NULL::text AS session_status
  FROM resource_reports rr
  JOIN resources r ON r.id = rr.resource_id
  JOIN users rep ON rep.id = rr.reporter_id
  JOIN users auth ON auth.id = r.author_id
  LEFT JOIN admins ra ON ra.id = rr.reviewed_by

  UNION ALL

  SELECT
    chr.id,
    'chat'::text AS type,
    chr.session_id AS target_id,
    chr.reason,
    chr.status,
    chr.admin_note,
    chr.created_at,
    chr.reviewed_at,
    ra.username AS reviewed_by_name,
    chr.reporter_id,
    rep.anonymous_name AS reporter_name,
    CASE WHEN cs.student_id = chr.reporter_id THEN cs.counsellor_id ELSE cs.student_id END AS target_author_id,
    other_u.anonymous_name AS target_author_name,
    other_u.is_active AS target_author_active,
    'E2EE encrypted chat session (message contents remain private)'::text AS content_preview,
    NULL::text AS target_title,
    'chat_session'::text AS category,
    FALSE AS is_flagged,
    cs.status AS session_status
  FROM chat_reports chr
  JOIN chat_sessions cs ON cs.id = chr.session_id
  JOIN users rep ON rep.id = chr.reporter_id
  JOIN users other_u ON other_u.id = (CASE WHEN cs.student_id = chr.reporter_id THEN cs.counsellor_id ELSE cs.student_id END)
  LEFT JOIN admins ra ON ra.id = chr.reviewed_by
`;

export async function getModerationQueue(filters: {
  type?: string;
  status?: string;
  search?: string;
  page?: number;
  limit?: number;
}) {
  const { type = "all", status = "all", search = "", page = 1, limit = 25 } = filters;
  const safeLimit = Math.min(Math.max(limit, 1), 100);
  const safePage = Math.max(page, 1);
  const offset = (safePage - 1) * safeLimit;

  const conditions: string[] = [];
  const params: any[] = [];
  let idx = 0;

  if (type && type !== "all") {
    idx++;
    conditions.push(`m.type = $${idx}`);
    params.push(type);
  }
  if (status && status !== "all") {
    idx++;
    conditions.push(`m.status = $${idx}`);
    params.push(status);
  }
  if (search && search.trim()) {
    idx++;
    conditions.push(
      `(m.reason ILIKE $${idx} OR COALESCE(m.content_preview, '') ILIKE $${idx} OR COALESCE(m.target_title, '') ILIKE $${idx} OR COALESCE(m.reporter_name, '') ILIKE $${idx} OR COALESCE(m.target_author_name, '') ILIKE $${idx})`,
    );
    params.push(`%${search.trim()}%`);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const [countRows, summaryRows, reports] = await Promise.all([
    query(`SELECT COUNT(*)::text AS count FROM (${MODERATION_UNION_SQL}) m ${where}`, params) as Promise<
      { count: string }[]
    >,
    query(
      `SELECT
         COUNT(*) FILTER (WHERE status = 'pending')::text AS total_pending,
         COUNT(*) FILTER (WHERE status = 'pending' AND type = 'post')::text AS post_pending,
         COUNT(*) FILTER (WHERE status = 'pending' AND type = 'comment')::text AS comment_pending,
         COUNT(*) FILTER (WHERE status = 'pending' AND type = 'resource')::text AS resource_pending,
         COUNT(*) FILTER (WHERE status = 'pending' AND type = 'chat')::text AS chat_pending,
         COUNT(*) FILTER (WHERE is_flagged = TRUE)::text AS flagged_count
       FROM (${MODERATION_UNION_SQL}) s`,
      [],
    ) as Promise<
      {
        total_pending: string;
        post_pending: string;
        comment_pending: string;
        resource_pending: string;
        chat_pending: string;
        flagged_count: string;
      }[]
    >,
    query(
      `SELECT * FROM (${MODERATION_UNION_SQL}) m
       ${where}
       ORDER BY (CASE WHEN m.status = 'pending' THEN 0 ELSE 1 END), m.created_at DESC
       LIMIT $${idx + 1} OFFSET $${idx + 2}`,
      [...params, safeLimit, offset],
    ) as Promise<ModerationReportItem[]>,
  ]);

  const s = summaryRows[0];
  return {
    reports,
    total: parseInt(countRows[0]?.count ?? "0", 10),
    summary: {
      totalPending: parseInt(s?.total_pending ?? "0", 10),
      postPending: parseInt(s?.post_pending ?? "0", 10),
      commentPending: parseInt(s?.comment_pending ?? "0", 10),
      resourcePending: parseInt(s?.resource_pending ?? "0", 10),
      chatPending: parseInt(s?.chat_pending ?? "0", 10),
      flaggedCount: parseInt(s?.flagged_count ?? "0", 10),
    },
  };
}

export async function moderateReport(params: {
  type: ModerationReportType;
  reportId: string;
  action: "dismiss" | "resolve" | "remove_content" | "block_chat" | "deactivate_user";
  adminId: string;
  isSuperAdmin: boolean;
  adminNote?: string;
}): Promise<{ message: string }> {
  const { type, reportId, action, adminId, isSuperAdmin, adminNote } = params;
  const meta = REPORT_TABLE_MAP[type];
  if (!meta) {
    throw new AppError("Invalid report type.", 400, "INVALID_REPORT_TYPE");
  }

  const rows = (await query(
    `SELECT id, ${meta.targetFk} AS target_id, reporter_id FROM ${meta.reportTable} WHERE id = $1`,
    [reportId],
  )) as { id: string; target_id: string; reporter_id: string }[];

  if (rows.length === 0) {
    throw new AppError("Report not found.", 404, "REPORT_NOT_FOUND");
  }

  const report = rows[0];
  const note = adminNote?.trim() || null;

  if (action === "dismiss") {
    await query(
      `UPDATE ${meta.reportTable}
       SET status = 'dismissed', admin_note = COALESCE($1, admin_note), reviewed_by = $2, reviewed_at = NOW()
       WHERE id = $3`,
      [note, adminId, reportId],
    );
    if (meta.hasFlagged) {
      await query(
        `UPDATE ${meta.targetTable}
         SET is_flagged = EXISTS (
           SELECT 1 FROM ${meta.reportTable} WHERE ${meta.targetFk} = $1 AND status = 'pending'
         )
         WHERE id = $1`,
        [report.target_id],
      );
    }
    return { message: "Report dismissed and flag cleared." };
  }

  if (action === "resolve") {
    await query(
      `UPDATE ${meta.reportTable}
       SET status = 'resolved', admin_note = COALESCE($1, admin_note), reviewed_by = $2, reviewed_at = NOW()
       WHERE id = $3`,
      [note, adminId, reportId],
    );
    return { message: "Report marked as resolved." };
  }

  if (action === "remove_content") {
    if (type === "chat") {
      throw new AppError("Use block_chat for chat reports.", 400, "INVALID_ACTION");
    }
    await query(`DELETE FROM ${meta.targetTable} WHERE id = $1`, [report.target_id]);
    logger.warn("Admin removed reported content", { type, targetId: report.target_id, adminId });
    return { message: `Reported ${type} removed.` };
  }

  if (action === "block_chat") {
    if (type !== "chat") {
      throw new AppError("block_chat only applies to chat reports.", 400, "INVALID_ACTION");
    }
    await query(`UPDATE chat_sessions SET status = 'blocked', updated_at = NOW() WHERE id = $1`, [
      report.target_id,
    ]);
    await query(
      `UPDATE chat_reports
       SET status = 'resolved', admin_note = COALESCE($1, admin_note), reviewed_by = $2, reviewed_at = NOW()
       WHERE session_id = $3 AND status = 'pending'`,
      [note || "Chat session blocked by moderator", adminId, report.target_id],
    );
    logger.warn("Admin blocked reported chat session", { sessionId: report.target_id, adminId });
    return { message: "Chat session blocked and report resolved." };
  }

  if (action === "deactivate_user") {
    if (!isSuperAdmin) {
      throw new AppError("Super admin access required to deactivate users.", 403, "NOT_SUPER_ADMIN");
    }
    let targetUserId: string | null = null;
    if (type === "post") {
      const r = (await query(`SELECT user_id FROM posts WHERE id = $1`, [report.target_id])) as { user_id: string }[];
      targetUserId = r[0]?.user_id ?? null;
    } else if (type === "comment") {
      const r = (await query(`SELECT author_id FROM comments WHERE id = $1`, [report.target_id])) as { author_id: string }[];
      targetUserId = r[0]?.author_id ?? null;
    } else if (type === "resource") {
      const r = (await query(`SELECT author_id FROM resources WHERE id = $1`, [report.target_id])) as { author_id: string }[];
      targetUserId = r[0]?.author_id ?? null;
    } else if (type === "chat") {
      const r = (await query(`SELECT student_id, counsellor_id FROM chat_sessions WHERE id = $1`, [report.target_id])) as {
        student_id: string;
        counsellor_id: string;
      }[];
      if (r[0]) {
        targetUserId = r[0].student_id === report.reporter_id ? r[0].counsellor_id : r[0].student_id;
      }
    }

    if (!targetUserId) {
      throw new AppError("Target user not found.", 404, "USER_NOT_FOUND");
    }

    await setUserActiveStatus(targetUserId, false, adminId);
    await query(
      `UPDATE ${meta.reportTable}
       SET status = 'resolved', admin_note = COALESCE($1, admin_note), reviewed_by = $2, reviewed_at = NOW()
       WHERE id = $3`,
      [note || "Reported user deactivated", adminId, reportId],
    );
    return { message: "Reported user deactivated and report resolved." };
  }

  throw new AppError("Unsupported moderation action.", 400, "INVALID_ACTION");
}

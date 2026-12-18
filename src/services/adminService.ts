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

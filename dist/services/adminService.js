"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.seedFirstAdmin = seedFirstAdmin;
exports.findAdminByUsername = findAdminByUsername;
exports.findAdminById = findAdminById;
exports.updateAdminLastLogin = updateAdminLastLogin;
exports.createAdmin = createAdmin;
exports.listAdmins = listAdmins;
exports.deactivateAdmin = deactivateAdmin;
exports.promoteToSuperAdmin = promoteToSuperAdmin;
exports.demoteFromSuperAdmin = demoteFromSuperAdmin;
exports.getDashboardStats = getDashboardStats;
exports.getAllApplications = getAllApplications;
exports.getPendingApplications = getPendingApplications;
exports.approveApplication = approveApplication;
exports.rejectApplication = rejectApplication;
exports.getUsers = getUsers;
exports.setUserActiveStatus = setUserActiveStatus;
exports.getAuthLogs = getAuthLogs;
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const database_1 = require("../config/database");
const types_1 = require("../types");
const logger_1 = __importDefault(require("../utils/logger"));
const counsellorService_1 = require("./counsellorService");
const emailService_1 = require("./emailService");
// ═══════════════════════════════════════════════════════════════════════════════
// ADMIN ACCOUNT MANAGEMENT
// ═══════════════════════════════════════════════════════════════════════════════
// ─── Seed First Admin (Super Admin) From .env ─────────────────────────────────
async function seedFirstAdmin() {
    const username = process.env.ADMIN_USERNAME;
    const password = process.env.ADMIN_PASSWORD;
    const email = process.env.ADMIN_EMAIL;
    const fullName = process.env.ADMIN_FULL_NAME || "VentSafe Admin";
    if (!username || !password || !email) {
        logger_1.default.warn("⚠️  ADMIN_USERNAME, ADMIN_PASSWORD, ADMIN_EMAIL not set — skipping admin seed");
        return;
    }
    const existing = await (0, database_1.query)(`SELECT id FROM admins LIMIT 1`, []);
    if (existing.length > 0) {
        logger_1.default.info("Admin already exists — skipping seed");
        return;
    }
    const passwordHash = await bcryptjs_1.default.hash(password, 12);
    await (0, database_1.query)(`INSERT INTO admins (username, password_hash, email, full_name, is_super_admin)
     VALUES ($1, $2, $3, $4, TRUE)`, [username, passwordHash, email, fullName]);
    logger_1.default.info("✅ First super admin account created", { username, email });
}
// ─── Find Admin By Username ───────────────────────────────────────────────────
async function findAdminByUsername(username) {
    const rows = await (0, database_1.query)(`SELECT * FROM admins WHERE username = $1 AND is_active = TRUE`, [username]);
    return rows[0] || null;
}
// ─── Find Admin By ID ─────────────────────────────────────────────────────────
async function findAdminById(id) {
    const rows = (await (0, database_1.query)(`SELECT id, username, email, full_name, is_super_admin, is_active, last_login, created_at
     FROM admins WHERE id = $1`, [id]));
    return rows[0] || null;
}
// ─── Update Last Login ────────────────────────────────────────────────────────
async function updateAdminLastLogin(id) {
    await (0, database_1.query)(`UPDATE admins SET last_login = NOW() WHERE id = $1`, [id]);
}
// ─── Create New Admin (Regular) ───────────────────────────────────────────────
async function createAdmin(payload, createdById) {
    const { username, password, email, fullName } = payload;
    const existing = await (0, database_1.query)(`SELECT id FROM admins WHERE username = $1 OR email = $2`, [username, email]);
    if (existing.length > 0) {
        throw new types_1.AppError("Username or email already exists.", 409, "ADMIN_EXISTS");
    }
    const passwordHash = await bcryptjs_1.default.hash(password, 12);
    const rows = (await (0, database_1.query)(`INSERT INTO admins (username, password_hash, email, full_name, is_super_admin, created_by)
     VALUES ($1, $2, $3, $4, FALSE, $5)
     RETURNING id, username, email, full_name, is_super_admin, is_active, created_at`, [username, passwordHash, email, fullName, createdById]));
    logger_1.default.info("New admin created", { username, createdBy: createdById });
    return rows[0];
}
// ─── List All Admins ──────────────────────────────────────────────────────────
async function listAdmins() {
    return (0, database_1.query)(`SELECT id, username, email, full_name, is_super_admin, is_active, last_login, created_at
     FROM admins ORDER BY is_super_admin DESC, created_at ASC`, []);
}
// ─── Deactivate Admin ─────────────────────────────────────────────────────────
async function deactivateAdmin(id, requestingAdminId) {
    const target = await findAdminById(id);
    if (!target)
        throw new types_1.AppError("Admin not found.", 404, "NOT_FOUND");
    // Cannot deactivate a super admin
    if (target.is_super_admin) {
        throw new types_1.AppError("Super admins cannot be deactivated.", 400, "CANNOT_DEACTIVATE_SUPER");
    }
    // Prevent deactivating the last active admin
    const activeCount = (await (0, database_1.query)(`SELECT COUNT(*) as count FROM admins WHERE is_active = TRUE`, []));
    if (parseInt(activeCount[0].count) <= 1) {
        throw new types_1.AppError("Cannot deactivate the last active admin.", 400, "LAST_ADMIN");
    }
    await (0, database_1.query)(`UPDATE admins SET is_active = FALSE, updated_at = NOW() WHERE id = $1`, [id]);
    logger_1.default.info("Admin deactivated", { id, by: requestingAdminId });
}
// ─── Promote Admin To Super Admin ────────────────────────────────────────────
async function promoteToSuperAdmin(id, requestingAdminId) {
    const target = await findAdminById(id);
    if (!target)
        throw new types_1.AppError("Admin not found.", 404, "NOT_FOUND");
    if (target.is_super_admin)
        throw new types_1.AppError("Admin is already a super admin.", 400, "ALREADY_SUPER");
    await (0, database_1.query)(`UPDATE admins SET is_super_admin = TRUE, updated_at = NOW() WHERE id = $1`, [id]);
    logger_1.default.info("Admin promoted to super admin", { id, by: requestingAdminId });
}
// ─── Demote Super Admin To Regular Admin ─────────────────────────────────────
async function demoteFromSuperAdmin(id, requestingAdminId) {
    if (id === requestingAdminId) {
        throw new types_1.AppError("You cannot demote yourself.", 400, "SELF_DEMOTE");
    }
    const target = await findAdminById(id);
    if (!target)
        throw new types_1.AppError("Admin not found.", 404, "NOT_FOUND");
    if (!target.is_super_admin)
        throw new types_1.AppError("Admin is not a super admin.", 400, "NOT_SUPER");
    // Must always have at least one super admin
    const superCount = (await (0, database_1.query)(`SELECT COUNT(*) as count FROM admins WHERE is_super_admin = TRUE AND is_active = TRUE`, []));
    if (parseInt(superCount[0].count) <= 1) {
        throw new types_1.AppError("Cannot demote the last super admin.", 400, "LAST_SUPER_ADMIN");
    }
    await (0, database_1.query)(`UPDATE admins SET is_super_admin = FALSE, updated_at = NOW() WHERE id = $1`, [id]);
    logger_1.default.info("Admin demoted from super admin", { id, by: requestingAdminId });
}
// ─── Get Dashboard Stats ──────────────────────────────────────────────────────
async function getDashboardStats() {
    const [students, counsellors, pending, approved, rejected] = await Promise.all([
        (0, database_1.query)(`SELECT COUNT(*) as count FROM users WHERE role = 'student' AND is_active = TRUE`, []),
        (0, database_1.query)(`SELECT COUNT(*) as count FROM users WHERE role = 'counselor' AND is_active = TRUE`, []),
        (0, database_1.query)(`SELECT COUNT(*) as count FROM counsellor_verifications WHERE status = 'pending'`, []),
        (0, database_1.query)(`SELECT COUNT(*) as count FROM counsellor_verifications WHERE status = 'approved'`, []),
        (0, database_1.query)(`SELECT COUNT(*) as count FROM counsellor_verifications WHERE status = 'rejected'`, []),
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
function decryptRow(row) {
    return {
        ...row,
        realName: (0, counsellorService_1.decryptField)(row.real_name_encrypted),
        email: (0, counsellorService_1.decryptField)(row.email_encrypted),
        licenseNumber: row.license_number_encrypted
            ? (0, counsellorService_1.decryptField)(row.license_number_encrypted)
            : null,
        real_name_encrypted: undefined,
        email_encrypted: undefined,
        license_number_encrypted: undefined,
    };
}
async function getAllApplications(status) {
    const rows = await (0, database_1.query)(`SELECT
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
     ORDER BY cv.created_at DESC`, status ? [status] : []);
    return rows.map(decryptRow);
}
async function getPendingApplications() {
    return getAllApplications("pending");
}
async function approveApplication(applicationId, adminId) {
    const client = await database_1.pool.connect();
    try {
        await client.query("BEGIN");
        const { rows } = await client.query(`SELECT cv.*, u.id as user_id, u.anonymous_name
       FROM counsellor_verifications cv
       JOIN users u ON u.id = cv.user_id
       WHERE cv.id = $1`, [applicationId]);
        if (rows.length === 0)
            throw new types_1.AppError("Application not found.", 404, "NOT_FOUND");
        const app = rows[0];
        if (app.status !== "pending")
            throw new types_1.AppError("Application is not pending.", 400, "NOT_PENDING");
        await client.query(`UPDATE counsellor_verifications
       SET status = 'approved', reviewed_by = $1, reviewed_at = NOW(), updated_at = NOW()
       WHERE id = $2`, [adminId, applicationId]);
        await client.query(`UPDATE users SET role = 'counselor', signup_status = 'complete', updated_at = NOW()
       WHERE id = $1`, [app.user_id]);
        await client.query("COMMIT");
        logger_1.default.info("Application approved", { applicationId, adminId });
        const email = (0, counsellorService_1.decryptField)(app.email_encrypted);
        (0, emailService_1.sendApplicationApproved)(email, app.anonymous_name, app.tier).catch((err) => {
            logger_1.default.warn("Failed to send approval email", { error: err.message });
        });
    }
    catch (error) {
        await client.query("ROLLBACK");
        throw error;
    }
    finally {
        client.release();
    }
}
async function rejectApplication(applicationId, adminId, reason) {
    const client = await database_1.pool.connect();
    try {
        await client.query("BEGIN");
        const { rows } = await client.query(`SELECT cv.*, u.id as user_id, u.anonymous_name
       FROM counsellor_verifications cv
       JOIN users u ON u.id = cv.user_id
       WHERE cv.id = $1`, [applicationId]);
        if (rows.length === 0)
            throw new types_1.AppError("Application not found.", 404, "NOT_FOUND");
        const app = rows[0];
        if (app.status !== "pending")
            throw new types_1.AppError("Application is not pending.", 400, "NOT_PENDING");
        await client.query(`UPDATE counsellor_verifications
       SET status = 'rejected', reviewed_by = $1, reviewed_at = NOW(),
           admin_note = $2, updated_at = NOW()
       WHERE id = $3`, [adminId, reason || null, applicationId]);
        await client.query(`UPDATE users SET role = 'student', updated_at = NOW() WHERE id = $1`, [app.user_id]);
        await client.query("COMMIT");
        logger_1.default.info("Application rejected", { applicationId, adminId });
        const email = (0, counsellorService_1.decryptField)(app.email_encrypted);
        (0, emailService_1.sendApplicationRejected)(email, app.anonymous_name, reason).catch((err) => {
            logger_1.default.warn("Failed to send rejection email", { error: err.message });
        });
    }
    catch (error) {
        await client.query("ROLLBACK");
        throw error;
    }
    finally {
        client.release();
    }
}
async function getUsers(filters) {
    const { role, gender, status, sort = "newest", page = 1, limit = 20, } = filters;
    const offset = (page - 1) * limit;
    const conditions = [];
    const params = [];
    let paramCount = 0;
    if (role && role !== "all") {
        paramCount++;
        conditions.push(`u.role = $${paramCount}`);
        params.push(role === "counsellor" ? "counselor" : role);
    }
    else {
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
    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const orderBy = sort === "oldest"
        ? "u.created_at ASC"
        : sort === "last_seen"
            ? "u.last_seen DESC NULLS LAST"
            : "u.created_at DESC";
    // Get total count
    const countRows = (await (0, database_1.query)(`SELECT COUNT(*) as count FROM users u ${where}`, params));
    const total = parseInt(countRows[0].count);
    // Get paginated users with counsellor info if applicable
    const rows = (await (0, database_1.query)(`SELECT
       u.id, u.anonymous_id, u.anonymous_name, u.gender,
       u.role, u.is_active, u.is_online, u.signup_status,
       u.last_seen, u.created_at,
       cv.tier, cv.specialisations, cv.status as counsellor_status
     FROM users u
     LEFT JOIN counsellor_verifications cv ON cv.user_id = u.id
     ${where}
     ORDER BY ${orderBy}
     LIMIT $${paramCount + 1} OFFSET $${paramCount + 2}`, [...params, limit, offset]));
    return { users: rows, total };
}
// ─── Deactivate / Reactivate User ─────────────────────────────────────────────
async function setUserActiveStatus(userId, isActive, adminId) {
    const rows = await (0, database_1.query)(`SELECT id, role FROM users WHERE id = $1`, [
        userId,
    ]);
    if (rows.length === 0)
        throw new types_1.AppError("User not found.", 404, "NOT_FOUND");
    await (0, database_1.query)(`UPDATE users SET is_active = $1, updated_at = NOW() WHERE id = $2`, [isActive, userId]);
    logger_1.default.info(`User ${isActive ? "activated" : "deactivated"}`, {
        userId,
        by: adminId,
    });
}
async function getAuthLogs(filters) {
    const { action, success, search, page = 1, limit = 30, } = filters;
    const safeLimit = Math.min(Math.max(limit, 1), 100);
    const safePage = Math.max(page, 1);
    const offset = (safePage - 1) * safeLimit;
    const conditions = [];
    const params = [];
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
        conditions.push(`(al.anonymous_id ILIKE $${paramCount} OR COALESCE(u.anonymous_name, '') ILIKE $${paramCount} OR COALESCE(al.ip_address, '') ILIKE $${paramCount} OR COALESCE(al.failure_reason, '') ILIKE $${paramCount})`);
        params.push(`%${search.trim()}%`);
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const countRows = (await (0, database_1.query)(`SELECT COUNT(*) AS count
     FROM auth_logs al
     LEFT JOIN users u ON u.id = al.user_id
     ${where}`, params));
    const summaryRows = (await (0, database_1.query)(`SELECT
       COUNT(*)::text AS total_logs,
       COUNT(*) FILTER (WHERE success = FALSE)::text AS failed_count,
       COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '24 hours')::text AS last_24h_count
     FROM auth_logs`));
    const logs = (await (0, database_1.query)(`SELECT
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
     LIMIT $${paramCount + 1} OFFSET $${paramCount + 2}`, [...params, safeLimit, offset]));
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
//# sourceMappingURL=adminService.js.map
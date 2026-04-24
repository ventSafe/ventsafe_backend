"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.decryptField = void 0;
exports.submitCounsellorApplication = submitCounsellorApplication;
exports.getApplicationStatus = getApplicationStatus;
exports.getPendingApplications = getPendingApplications;
exports.getAllApplications = getAllApplications;
exports.approveApplication = approveApplication;
exports.rejectApplication = rejectApplication;
const crypto_1 = __importDefault(require("crypto"));
const database_1 = require("../config/database");
const types_1 = require("../types");
const logger_1 = __importDefault(require("../utils/logger"));
const emailService_1 = require("./emailService");
// ─── Encryption helpers (AES-256-GCM with server secret) ─────────────────────
const ENCRYPTION_KEY = process.env.ENCRYPTION_SECRET || "ventsafe-default-key-change-in-prod!!";
function encryptField(plaintext) {
    const key = crypto_1.default.scryptSync(ENCRYPTION_KEY, "ventsafe-salt", 32);
    const iv = crypto_1.default.randomBytes(16);
    const cipher = crypto_1.default.createCipheriv("aes-256-gcm", key, iv);
    const encrypted = Buffer.concat([
        cipher.update(plaintext, "utf8"),
        cipher.final(),
    ]);
    const tag = cipher.getAuthTag();
    // Store as: iv(hex):tag(hex):encrypted(hex)
    return `${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}
const decryptField = (encryptedData) => {
    const [ivHex, tagHex, encryptedHex] = encryptedData.split(":");
    const key = crypto_1.default.scryptSync(ENCRYPTION_KEY, "ventsafe-salt", 32);
    const iv = Buffer.from(ivHex, "hex");
    const tag = Buffer.from(tagHex, "hex");
    const encrypted = Buffer.from(encryptedHex, "hex");
    const decipher = crypto_1.default.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
};
exports.decryptField = decryptField;
async function submitCounsellorApplication(payload) {
    const { userId, anonymousName, tier, realName, email, institution, licenseNumber, specialisations, statement, documentUrl, } = payload;
    // Validate required fields per tier
    if (tier === "volunteer" && !institution) {
        throw new types_1.AppError("Institution is required for volunteer counsellors.", 400, "MISSING_INSTITUTION");
    }
    if (tier === "professional" && !licenseNumber) {
        throw new types_1.AppError("License number is required for professional counsellors.", 400, "MISSING_LICENSE");
    }
    // Check if application already exists
    const existing = await (0, database_1.query)(`SELECT id, status FROM counsellor_verifications WHERE user_id = $1`, [userId]);
    if (existing.length > 0) {
        const status = existing[0].status;
        if (status === "pending") {
            throw new types_1.AppError("You already have a pending application.", 409, "ALREADY_PENDING");
        }
        if (status === "approved") {
            throw new types_1.AppError("Your application has already been approved.", 409, "ALREADY_APPROVED");
        }
        // If rejected — allow reapplication by deleting old one
        if (status === "rejected") {
            await (0, database_1.query)(`DELETE FROM counsellor_verifications WHERE user_id = $1`, [
                userId,
            ]);
        }
    }
    // Encrypt sensitive fields
    const realNameEncrypted = encryptField(realName);
    const emailEncrypted = encryptField(email);
    const licenseEncrypted = licenseNumber ? encryptField(licenseNumber) : null;
    // Insert application
    await (0, database_1.query)(`INSERT INTO counsellor_verifications
       (user_id, tier, real_name_encrypted, email_encrypted,
        institution, license_number_encrypted, specialisations,
        statement, document_url, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'pending')`, [
        userId,
        tier,
        realNameEncrypted,
        emailEncrypted,
        institution || null,
        licenseEncrypted,
        specialisations,
        statement,
        documentUrl || null,
    ]);
    // Update user role to counsellor_pending
    await (0, database_1.query)(`UPDATE users SET role = 'counsellor_pending', updated_at = NOW() WHERE id = $1`, [userId]);
    logger_1.default.info("Counsellor application submitted", { userId, tier });
    // Send confirmation email (non-blocking)
    (0, emailService_1.sendApplicationReceived)(email, anonymousName, tier).catch((err) => {
        logger_1.default.warn("Failed to send application received email", {
            error: err.message,
        });
    });
}
// ─── Get Application Status ───────────────────────────────────────────────────
async function getApplicationStatus(userId) {
    const rows = await (0, database_1.query)(`SELECT id, tier, status, admin_note, specialisations, institution,
            reviewed_at, created_at
     FROM counsellor_verifications
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT 1`, [userId]);
    if (rows.length === 0) {
        return null;
    }
    return rows[0];
}
// ─── Admin: Get All Pending Applications ─────────────────────────────────────
async function getPendingApplications() {
    const rows = await (0, database_1.query)(`SELECT
       cv.id,
       cv.tier,
       cv.status,
       cv.real_name_encrypted,
       cv.email_encrypted,
       cv.institution,
       cv.license_number_encrypted,
       cv.specialisations,
       cv.statement,
       cv.document_url,
       cv.created_at,
       u.anonymous_name,
       u.anonymous_id,
       u.gender
     FROM counsellor_verifications cv
     JOIN users u ON u.id = cv.user_id
     WHERE cv.status = 'pending'
     ORDER BY cv.created_at ASC`, []);
    // Decrypt sensitive fields for admin view
    return rows.map((row) => ({
        ...row,
        realName: (0, exports.decryptField)(row.real_name_encrypted),
        email: (0, exports.decryptField)(row.email_encrypted),
        licenseNumber: row.license_number_encrypted
            ? (0, exports.decryptField)(row.license_number_encrypted)
            : null,
        // Remove raw encrypted fields from response
        real_name_encrypted: undefined,
        email_encrypted: undefined,
        license_number_encrypted: undefined,
    }));
}
// ─── Admin: Get All Applications (with filter) ────────────────────────────────
async function getAllApplications(status) {
    const rows = await (0, database_1.query)(`SELECT
       cv.id,
       cv.tier,
       cv.status,
       cv.real_name_encrypted,
       cv.email_encrypted,
       cv.institution,
       cv.license_number_encrypted,
       cv.specialisations,
       cv.statement,
       cv.document_url,
       cv.admin_note,
       cv.reviewed_at,
       cv.created_at,
       u.anonymous_name,
       u.anonymous_id,
       u.gender
     FROM counsellor_verifications cv
     JOIN users u ON u.id = cv.user_id
     ${status ? `WHERE cv.status = $1` : ""}
     ORDER BY cv.created_at DESC`, status ? [status] : []);
    return rows.map((row) => ({
        ...row,
        realName: (0, exports.decryptField)(row.real_name_encrypted),
        email: (0, exports.decryptField)(row.email_encrypted),
        licenseNumber: row.license_number_encrypted
            ? (0, exports.decryptField)(row.license_number_encrypted)
            : null,
        real_name_encrypted: undefined,
        email_encrypted: undefined,
        license_number_encrypted: undefined,
    }));
}
// ─── Admin: Approve Application ───────────────────────────────────────────────
async function approveApplication(applicationId, adminId) {
    const client = await database_1.pool.connect();
    try {
        await client.query("BEGIN");
        // Get application with user details
        const rows = await client.query(`SELECT cv.*, u.id as user_id, u.anonymous_name,
              cv.email_encrypted, cv.tier
       FROM counsellor_verifications cv
       JOIN users u ON u.id = cv.user_id
       WHERE cv.id = $1`, [applicationId]);
        if (rows.rows.length === 0) {
            throw new types_1.AppError("Application not found.", 404, "NOT_FOUND");
        }
        const app = rows.rows[0];
        if (app.status !== "pending") {
            throw new types_1.AppError("Application is not pending.", 400, "NOT_PENDING");
        }
        // Update application status
        await client.query(`UPDATE counsellor_verifications
       SET status = 'approved', reviewed_by = $1, reviewed_at = NOW(), updated_at = NOW()
       WHERE id = $2`, [adminId, applicationId]);
        // Update user role to counsellor
        await client.query(`UPDATE users
       SET role = 'counselor', signup_status = 'complete', updated_at = NOW()
       WHERE id = $1`, [app.user_id]);
        await client.query("COMMIT");
        logger_1.default.info("Counsellor application approved", {
            applicationId,
            userId: app.user_id,
        });
        // Send approval email (non-blocking)
        const email = (0, exports.decryptField)(app.email_encrypted);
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
// ─── Admin: Reject Application ────────────────────────────────────────────────
async function rejectApplication(applicationId, adminId, reason) {
    const client = await database_1.pool.connect();
    try {
        await client.query("BEGIN");
        const rows = await client.query(`SELECT cv.*, u.id as user_id, u.anonymous_name, cv.email_encrypted
       FROM counsellor_verifications cv
       JOIN users u ON u.id = cv.user_id
       WHERE cv.id = $1`, [applicationId]);
        if (rows.rows.length === 0) {
            throw new types_1.AppError("Application not found.", 404, "NOT_FOUND");
        }
        const app = rows.rows[0];
        if (app.status !== "pending") {
            throw new types_1.AppError("Application is not pending.", 400, "NOT_PENDING");
        }
        // Update application status
        await client.query(`UPDATE counsellor_verifications
       SET status = 'rejected', reviewed_by = $1, reviewed_at = NOW(),
           admin_note = $2, updated_at = NOW()
       WHERE id = $3`, [adminId, reason || null, applicationId]);
        // Revert user role back to student
        await client.query(`UPDATE users SET role = 'student', updated_at = NOW() WHERE id = $1`, [app.user_id]);
        await client.query("COMMIT");
        logger_1.default.info("Counsellor application rejected", {
            applicationId,
            userId: app.user_id,
        });
        // Send rejection email (non-blocking)
        const email = (0, exports.decryptField)(app.email_encrypted);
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
//# sourceMappingURL=counsellorService.js.map
import crypto from "crypto";
import { pool, query } from "../config/database";
import { AppError } from "../types";
import logger from "../utils/logger";
import {
  sendApplicationReceived,
  sendApplicationApproved,
  sendApplicationRejected,
} from "./emailService";

// ─── Encryption helpers (AES-256-GCM with server secret) ─────────────────────

const ENCRYPTION_KEY =
  process.env.ENCRYPTION_SECRET || "ventsafe-default-key-change-in-prod!!";

function encryptField(plaintext: string): string {
  const key = crypto.scryptSync(ENCRYPTION_KEY, "ventsafe-salt", 32);
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  // Store as: iv(hex):tag(hex):encrypted(hex)
  return `${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

export const decryptField = (encryptedData: string): string => {
  const [ivHex, tagHex, encryptedHex] = encryptedData.split(":");
  const key = crypto.scryptSync(ENCRYPTION_KEY, "ventsafe-salt", 32);
  const iv = Buffer.from(ivHex, "hex");
  const tag = Buffer.from(tagHex, "hex");
  const encrypted = Buffer.from(encryptedHex, "hex");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString(
    "utf8",
  );
}

// ─── Submit Counsellor Application ───────────────────────────────────────────

export interface CounsellorApplicationPayload {
  userId: string;
  anonymousName: string;
  tier: "volunteer" | "professional";
  realName: string;
  email: string;
  institution?: string; // volunteer only
  licenseNumber?: string; // professional only
  specialisations: string[];
  statement: string;
  documentUrl?: string;
}

export async function submitCounsellorApplication(
  payload: CounsellorApplicationPayload,
): Promise<void> {
  const {
    userId,
    anonymousName,
    tier,
    realName,
    email,
    institution,
    licenseNumber,
    specialisations,
    statement,
    documentUrl,
  } = payload;

  // Validate required fields per tier
  if (tier === "volunteer" && !institution) {
    throw new AppError(
      "Institution is required for volunteer counsellors.",
      400,
      "MISSING_INSTITUTION",
    );
  }
  if (tier === "professional" && !licenseNumber) {
    throw new AppError(
      "License number is required for professional counsellors.",
      400,
      "MISSING_LICENSE",
    );
  }

  // Check if application already exists
  const existing = await query(
    `SELECT id, status FROM counsellor_verifications WHERE user_id = $1`,
    [userId],
  );
  if (existing.length > 0) {
    const status = existing[0].status;
    if (status === "pending") {
      throw new AppError(
        "You already have a pending application.",
        409,
        "ALREADY_PENDING",
      );
    }
    if (status === "approved") {
      throw new AppError(
        "Your application has already been approved.",
        409,
        "ALREADY_APPROVED",
      );
    }
    // If rejected — allow reapplication by deleting old one
    if (status === "rejected") {
      await query(`DELETE FROM counsellor_verifications WHERE user_id = $1`, [
        userId,
      ]);
    }
  }

  // Encrypt sensitive fields
  const realNameEncrypted = encryptField(realName);
  const emailEncrypted = encryptField(email);
  const licenseEncrypted = licenseNumber ? encryptField(licenseNumber) : null;

  // Insert application
  await query(
    `INSERT INTO counsellor_verifications
       (user_id, tier, real_name_encrypted, email_encrypted,
        institution, license_number_encrypted, specialisations,
        statement, document_url, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'pending')`,
    [
      userId,
      tier,
      realNameEncrypted,
      emailEncrypted,
      institution || null,
      licenseEncrypted,
      specialisations,
      statement,
      documentUrl || null,
    ],
  );

  // Update user role to counsellor_pending
  await query(
    `UPDATE users SET role = 'counsellor_pending', updated_at = NOW() WHERE id = $1`,
    [userId],
  );

  logger.info("Counsellor application submitted", { userId, tier });

  // Send confirmation email (non-blocking)
  sendApplicationReceived(email, anonymousName, tier).catch((err) => {
    logger.warn("Failed to send application received email", {
      error: err.message,
    });
  });
}

// ─── Get Application Status ───────────────────────────────────────────────────

export async function getApplicationStatus(userId: string) {
  const rows = await query(
    `SELECT id, tier, status, admin_note, specialisations, institution,
            reviewed_at, created_at
     FROM counsellor_verifications
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT 1`,
    [userId],
  );

  if (rows.length === 0) {
    return null;
  }

  return rows[0];
}

// ─── Admin: Get All Pending Applications ─────────────────────────────────────

export async function getPendingApplications() {
  const rows = await query(
    `SELECT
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
     ORDER BY cv.created_at ASC`,
    [],
  );

  // Decrypt sensitive fields for admin view
  return rows.map((row: any) => ({
    ...row,
    realName: decryptField(row.real_name_encrypted),
    email: decryptField(row.email_encrypted),
    licenseNumber: row.license_number_encrypted
      ? decryptField(row.license_number_encrypted)
      : null,
    // Remove raw encrypted fields from response
    real_name_encrypted: undefined,
    email_encrypted: undefined,
    license_number_encrypted: undefined,
  }));
}

// ─── Admin: Get All Applications (with filter) ────────────────────────────────

export async function getAllApplications(status?: string) {
  const rows = await query(
    `SELECT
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
     ORDER BY cv.created_at DESC`,
    status ? [status] : [],
  );

  return rows.map((row: any) => ({
    ...row,
    realName: decryptField(row.real_name_encrypted),
    email: decryptField(row.email_encrypted),
    licenseNumber: row.license_number_encrypted
      ? decryptField(row.license_number_encrypted)
      : null,
    real_name_encrypted: undefined,
    email_encrypted: undefined,
    license_number_encrypted: undefined,
  }));
}

// ─── Admin: Approve Application ───────────────────────────────────────────────

export async function approveApplication(
  applicationId: string,
  adminId: string,
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // Get application with user details
    const rows = await client.query(
      `SELECT cv.*, u.id as user_id, u.anonymous_name,
              cv.email_encrypted, cv.tier
       FROM counsellor_verifications cv
       JOIN users u ON u.id = cv.user_id
       WHERE cv.id = $1`,
      [applicationId],
    );

    if (rows.rows.length === 0) {
      throw new AppError("Application not found.", 404, "NOT_FOUND");
    }

    const app = rows.rows[0];
    if (app.status !== "pending") {
      throw new AppError("Application is not pending.", 400, "NOT_PENDING");
    }

    // Update application status
    await client.query(
      `UPDATE counsellor_verifications
       SET status = 'approved', reviewed_by = $1, reviewed_at = NOW(), updated_at = NOW()
       WHERE id = $2`,
      [adminId, applicationId],
    );

    // Update user role to counsellor
    await client.query(
      `UPDATE users
       SET role = 'counselor', signup_status = 'complete', updated_at = NOW()
       WHERE id = $1`,
      [app.user_id],
    );

    await client.query("COMMIT");

    logger.info("Counsellor application approved", {
      applicationId,
      userId: app.user_id,
    });

    // Send approval email (non-blocking)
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

// ─── Admin: Reject Application ────────────────────────────────────────────────

export async function rejectApplication(
  applicationId: string,
  adminId: string,
  reason?: string,
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const rows = await client.query(
      `SELECT cv.*, u.id as user_id, u.anonymous_name, cv.email_encrypted
       FROM counsellor_verifications cv
       JOIN users u ON u.id = cv.user_id
       WHERE cv.id = $1`,
      [applicationId],
    );

    if (rows.rows.length === 0) {
      throw new AppError("Application not found.", 404, "NOT_FOUND");
    }

    const app = rows.rows[0];
    if (app.status !== "pending") {
      throw new AppError("Application is not pending.", 400, "NOT_PENDING");
    }

    // Update application status
    await client.query(
      `UPDATE counsellor_verifications
       SET status = 'rejected', reviewed_by = $1, reviewed_at = NOW(),
           admin_note = $2, updated_at = NOW()
       WHERE id = $3`,
      [adminId, reason || null, applicationId],
    );

    // Revert user role back to student
    await client.query(
      `UPDATE users SET role = 'student', updated_at = NOW() WHERE id = $1`,
      [app.user_id],
    );

    await client.query("COMMIT");

    logger.info("Counsellor application rejected", {
      applicationId,
      userId: app.user_id,
    });

    // Send rejection email (non-blocking)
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

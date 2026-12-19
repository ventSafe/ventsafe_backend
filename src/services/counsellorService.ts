import crypto from "crypto";
import { query } from "../config/database";
import { AppError } from "../types";
import logger from "../utils/logger";
import { sendApplicationReceived } from "./emailService";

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

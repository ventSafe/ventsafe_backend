import admin from "firebase-admin";
import fs from "fs";
import path from "path";
import logger from "../utils/logger";
import pool from "../config/database";

export function initFirebase() {
  const serviceAccountPath = path.resolve(process.cwd(), "firebase-service-account.json");

  if (fs.existsSync(serviceAccountPath)) {
    try {
      const serviceAccount = JSON.parse(fs.readFileSync(serviceAccountPath, "utf8"));
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
      });
      logger.info("🔥 Firebase Admin initialized successfully");
    } catch (error) {
      logger.error("🔥 Failed to initialize Firebase Admin", { error });
    }
  } else {
    logger.warn("⚠️ Firebase service account not found. Push notifications will be disabled.");
  }
}

/**
 * Sends a push notification to all stored device tokens of a user.
 */
export async function sendPushNotification(userId: string, title: string, body: string, data?: Record<string, string>) {
  if (!admin.apps.length) return; // Silent return if firebase isn't initialized

  try {
    const tokensResult = await pool.query(
      `SELECT fcm_token FROM device_tokens WHERE user_id = $1`,
      [userId]
    );

    if (tokensResult.rows.length === 0) return;

    const tokens = tokensResult.rows.map((row: any) => row.fcm_token);

    const message = {
      notification: { title, body },
      data: data || {},
      tokens,
    };

    const response = await admin.messaging().sendEachForMulticast(message);
    
    // Cleanup invalid tokens
    if (response.failureCount > 0) {
      const failedTokens: string[] = [];
      response.responses.forEach((resp, idx) => {
        if (!resp.success) {
          failedTokens.push(tokens[idx]);
        }
      });
      
      if (failedTokens.length > 0) {
        await pool.query(
          `DELETE FROM device_tokens WHERE fcm_token = ANY($1)`,
          [failedTokens]
        );
      }
    }
  } catch (error) {
    logger.error("Failed to send push notification", { error, userId });
  }
}

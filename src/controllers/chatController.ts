import { Request, Response } from "express";
import pool from "../config/database";
import logger from "../utils/logger";
import { AuthenticatedRequest as AuthRequest } from "../types/index";

/**
 * Initialize a chat session between a student and a counsellor
 * If it already exists, returns the existing session
 */
export const initializeSession = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { userId, role } = req.user!;
    const { targetUserId } = req.body; // the person they want to chat with

    if (!targetUserId) {
      res.status(400).json({ error: "targetUserId is required" });
      return;
    }

    let studentId = "";
    let counsellorId = "";

    if (role === "student") {
      studentId = userId;
      counsellorId = targetUserId;
      // Should ideally check if targetUserId is a counsellor and if followed etc.
    } else if (role === "counselor") {
      counsellorId = userId;
      studentId = targetUserId;
    } else {
      res.status(403).json({ error: "Admins cannot chat" });
      return;
    }

    // Upsert chat session
    const checkRes = await pool.query(
      `SELECT id, status FROM chat_sessions WHERE student_id = $1 AND counsellor_id = $2`,
      [studentId, counsellorId]
    );

    if (checkRes.rows.length > 0) {
      res.json({ session: checkRes.rows[0] });
      return;
    }

    const insertRes = await pool.query(
      `INSERT INTO chat_sessions (student_id, counsellor_id) VALUES ($1, $2) RETURNING id, status`,
      [studentId, counsellorId]
    );

    res.status(201).json({ session: insertRes.rows[0] });
  } catch (error) {
    logger.error("Failed to initialize session", { error });
    res.status(500).json({ error: "Internal server error" });
  }
};

/**
 * Fetch chat history for a given session
 */
export const getChatHistory = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { sessionId } = req.params;
    const { userId } = req.user!;

    // Verify user is part of the session
    const sessionRes = await pool.query(
      `SELECT * FROM chat_sessions WHERE id = $1 AND (student_id = $2 OR counsellor_id = $3)`,
      [sessionId, userId, userId]
    );

    if (sessionRes.rows.length === 0) {
      res.status(403).json({ error: "Not authorized to view this session" });
      return;
    }

    // Get messages
    const messagesRes = await pool.query(
      `SELECT * FROM chat_messages WHERE session_id = $1 ORDER BY created_at ASC`,
      [sessionId]
    );

    res.json({ messages: messagesRes.rows });
  } catch (error) {
    logger.error("Failed to get chat history", { error });
    res.status(500).json({ error: "Internal server error" });
  }
};

/**
 * Save an encrypted message blob to DB
 */
export const saveMessage = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { userId: senderId } = req.user!;
    const { sessionId, encryptedBlob, wrappedAesKeySender, wrappedAesKeyRecipient } = req.body;

    if (!sessionId || !encryptedBlob || !wrappedAesKeySender || !wrappedAesKeyRecipient) {
      res.status(400).json({ error: "Missing required message fields" });
      return;
    }

    const insertRes = await pool.query(
      `INSERT INTO chat_messages (session_id, sender_id, encrypted_blob, wrapped_aes_key_sender, wrapped_aes_key_recipient)
       VALUES ($1, $2, $3, $4, $5) RETURNING id, created_at`,
      [sessionId, senderId, encryptedBlob, wrappedAesKeySender, wrappedAesKeyRecipient]
    );

    res.status(201).json({ message: insertRes.rows[0] });
  } catch (error) {
    logger.error("Failed to save message", { error });
    res.status(500).json({ error: "Internal server error" });
  }
};

/**
 * Get active sessions for the current user
 */
export const getActiveSessions = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { userId, role } = req.user!;

    const roleFilter = role === "student" ? "student_id" : "counsellor_id";
    const otherRole = role === "student" ? "counsellor_id" : "student_id";

    const sessionsRes = await pool.query(
      `SELECT cs.id, cs.status, cs.updated_at, u.id as other_user_id, u.anonymous_name, u.public_key, u.is_online 
        FROM chat_sessions cs
        JOIN users u ON u.id = cs.${otherRole}
        WHERE cs.${roleFilter} = $1
        ORDER BY cs.updated_at DESC`,
      [userId]
    );

    res.json({ sessions: sessionsRes.rows });
  } catch (error) {
    logger.error("Failed to fetch sessions", { error });
    res.status(500).json({ error: "Internal server error" });
  }
};

/**
 * Register FCM device token
 */
export const registerDeviceToken = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { userId } = req.user!;
    const { fcmToken, deviceName } = req.body;

    if (!fcmToken) {
      res.status(400).json({ error: "fcmToken is required" });
      return;
    }

    // Upsert token
    await pool.query(
      `INSERT INTO device_tokens (user_id, fcm_token, device_name) 
       VALUES ($1, $2, $3)
       ON CONFLICT (fcm_token) DO UPDATE SET user_id = $1, last_used = NOW()`,
      [userId, fcmToken, deviceName || null]
    );

    res.json({ success: true });
  } catch (error) {
    logger.error("Failed to register device token", { error });
    res.status(500).json({ error: "Internal server error" });
  }
};

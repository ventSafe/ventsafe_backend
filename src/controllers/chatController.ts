import { Request, Response } from "express";
import pool from "../config/database";
import logger from "../utils/logger";
import { AuthenticatedRequest as AuthRequest } from "../types/index";
import { io } from "../sockets";
import { isFirebaseConfigured, sendOfflineChatNotification } from "../services/firebase";

/**
 * Initialize a chat session between a student and a counsellor
 * If it already exists, returns the existing session
 */
export const initializeSession = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { userId, role } = req.user!;
    const { targetUserId } = req.body; // the person they want to chat with

    if (!targetUserId || typeof targetUserId !== "string" || !UUID_REGEX.test(targetUserId)) {
      res.status(400).json({ error: "Valid targetUserId is required" });
      return;
    }

    if (targetUserId === userId) {
      res.status(400).json({ error: "Cannot start a chat session with yourself" });
      return;
    }

    if (role !== "student" && role !== "counselor") {
      res.status(403).json({ error: "Admins cannot chat" });
      return;
    }

    const expectedTargetRole = role === "student" ? "counselor" : "student";
    const targetRes = await pool.query<{ id: string; role: string; is_active: boolean }>(
      `SELECT id, role, is_active FROM users WHERE id = $1`,
      [targetUserId]
    );
    const targetUser = targetRes.rows[0];
    if (!targetUser || !targetUser.is_active) {
      res.status(404).json({ error: "Target user not found or inactive" });
      return;
    }
    if (targetUser.role !== expectedTargetRole) {
      res.status(400).json({ error: `Target user must be a ${expectedTargetRole}` });
      return;
    }

    const studentId = role === "student" ? userId : targetUserId;
    const counsellorId = role === "counselor" ? userId : targetUserId;

    // Return existing chat session if already created
    const checkRes = await pool.query<{ id: string; status: string }>(
      `SELECT id, status FROM chat_sessions WHERE student_id = $1 AND counsellor_id = $2`,
      [studentId, counsellorId]
    );

    if (checkRes.rows.length > 0) {
      if (checkRes.rows[0].status === "blocked") {
        res.status(403).json({ error: "This chat session has been blocked" });
        return;
      }
      res.json({ session: checkRes.rows[0] });
      return;
    }

    // Require students to follow a counsellor before initiating a brand-new session
    if (role === "student") {
      const followRes = await pool.query(
        `SELECT 1 FROM follows WHERE follower_id = $1 AND following_id = $2`,
        [studentId, counsellorId]
      );
      if (followRes.rows.length === 0) {
        res.status(403).json({ error: "Please follow this counsellor before starting a chat" });
        return;
      }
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
    const sessionId = req.params.sessionId || req.body.sessionId;
    const { encryptedBlob, wrappedAesKeySender, wrappedAesKeyRecipient } = req.body;

    if (!sessionId || !UUID_REGEX.test(sessionId)) {
      res.status(400).json({ error: "Valid sessionId is required" });
      return;
    }

    if (!encryptedBlob || !wrappedAesKeySender || !wrappedAesKeyRecipient) {
      res.status(400).json({ error: "Missing required message fields" });
      return;
    }

    const sessionRes = await pool.query<{ student_id: string; counsellor_id: string; status: string }>(
      `SELECT student_id, counsellor_id, status FROM chat_sessions WHERE id = $1`,
      [sessionId]
    );
    const sessionRow = sessionRes.rows[0];
    if (!sessionRow) {
      res.status(404).json({ error: "Chat session not found" });
      return;
    }
    if (sessionRow.student_id !== senderId && sessionRow.counsellor_id !== senderId) {
      res.status(403).json({ error: "Not authorized to send messages in this session" });
      return;
    }
    if (sessionRow.status === "blocked" || sessionRow.status === "archived") {
      res.status(403).json({ error: `Cannot send messages in a ${sessionRow.status} session` });
      return;
    }

    const insertRes = await pool.query(
      `INSERT INTO chat_messages (session_id, sender_id, encrypted_blob, wrapped_aes_key_sender, wrapped_aes_key_recipient)
       VALUES ($1, $2, $3, $4, $5) RETURNING id, created_at`,
      [sessionId, senderId, encryptedBlob, wrappedAesKeySender, wrappedAesKeyRecipient]
    );

    await pool.query(`UPDATE chat_sessions SET updated_at = NOW() WHERE id = $1`, [sessionId]);

    const receiverId =
      sessionRow.student_id === senderId ? sessionRow.counsellor_id : sessionRow.student_id;
    if (receiverId && io) {
      const sockets = await io.in(`user:${receiverId}`).fetchSockets();
      if (sockets.length === 0) {
        void sendOfflineChatNotification(sessionId, senderId, receiverId);
      }
    }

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
      `SELECT cs.id,
              cs.status,
              cs.updated_at,
              u.id as other_user_id,
              u.anonymous_name,
              u.public_key,
              (u.is_online AND u.last_seen >= NOW() - INTERVAL '5 minutes') AS is_online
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

/**
 * Unregister FCM device token (when user disables push notifications or logs out)
 */
export const unregisterDeviceToken = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { userId } = req.user!;
    const { fcmToken } = (req.body || {}) as { fcmToken?: string };

    if (fcmToken) {
      await pool.query(
        `DELETE FROM device_tokens WHERE user_id = $1 AND fcm_token = $2`,
        [userId, fcmToken]
      );
    } else {
      await pool.query(`DELETE FROM device_tokens WHERE user_id = $1`, [userId]);
    }

    res.json({ success: true });
  } catch (error) {
    logger.error("Failed to unregister device token", { error });
    res.status(500).json({ error: "Internal server error" });
  }
};

/**
 * Get push notification registration status for the current user
 */
export const getPushNotificationStatus = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { userId } = req.user!;
    const countRes = await pool.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM device_tokens WHERE user_id = $1`,
      [userId]
    );
    res.json({
      firebaseEnabled: isFirebaseConfigured(),
      registeredDevices: parseInt(countRes.rows[0]?.count || "0", 10),
    });
  } catch (error) {
    logger.error("Failed to fetch push notification status", { error });
    res.status(500).json({ error: "Internal server error" });
  }
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Validates that the caller is the counsellor assigned to :sessionId and returns the studentId.
 * Sends the appropriate 4xx error response and returns null if validation fails.
 */
async function resolveCounselorSessionStudent(
  req: AuthRequest,
  res: Response
): Promise<{ counsellorId: string; studentId: string } | null> {
  const { userId, role } = req.user!;
  const { sessionId } = req.params;

  if (role !== "counselor") {
    res.status(403).json({ error: "Only counsellors can access clinical notes" });
    return null;
  }

  if (!UUID_REGEX.test(sessionId)) {
    res.status(400).json({ error: "Invalid sessionId" });
    return null;
  }

  const sessionRes = await pool.query(
    `SELECT student_id, counsellor_id FROM chat_sessions WHERE id = $1`,
    [sessionId]
  );

  if (sessionRes.rows.length === 0) {
    res.status(404).json({ error: "Chat session not found" });
    return null;
  }

  const session = sessionRes.rows[0];
  if (session.counsellor_id !== userId) {
    res.status(403).json({ error: "Not authorized to access notes for this session" });
    return null;
  }

  return { counsellorId: userId, studentId: session.student_id };
}

/**
 * Fetch the encrypted clinical note for a student in a counsellor's session
 */
export const getCounselorNote = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const resolved = await resolveCounselorSessionStudent(req, res);
    if (!resolved) return;

    const noteRes = await pool.query(
      `SELECT id, encrypted_note, created_at, updated_at
       FROM counsellor_notes
       WHERE counsellor_id = $1 AND student_id = $2`,
      [resolved.counsellorId, resolved.studentId]
    );

    res.json({ note: noteRes.rows[0] || null });
  } catch (error) {
    logger.error("Failed to fetch counsellor note", { error });
    res.status(500).json({ error: "Internal server error" });
  }
};

/**
 * Upsert an encrypted clinical note for a student in a counsellor's session
 */
export const saveCounselorNote = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { encryptedNote } = req.body;
    if (typeof encryptedNote !== "string" || !encryptedNote.trim()) {
      res.status(400).json({ error: "encryptedNote is required" });
      return;
    }

    const resolved = await resolveCounselorSessionStudent(req, res);
    if (!resolved) return;

    const upsertRes = await pool.query(
      `INSERT INTO counsellor_notes (counsellor_id, student_id, encrypted_note)
       VALUES ($1, $2, $3)
       ON CONFLICT (counsellor_id, student_id)
       DO UPDATE SET encrypted_note = EXCLUDED.encrypted_note, updated_at = NOW()
       RETURNING id, encrypted_note, created_at, updated_at`,
      [resolved.counsellorId, resolved.studentId, encryptedNote]
    );

    res.json({ note: upsertRes.rows[0] });
  } catch (error) {
    logger.error("Failed to save counsellor note", { error });
    res.status(500).json({ error: "Internal server error" });
  }
};

/**
 * List all saved encrypted clinical notes for the logged-in counsellor
 */
export const listCounselorNotes = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { userId, role } = req.user!;

    if (role !== "counselor") {
      res.status(403).json({ error: "Only counsellors can access clinical notes" });
      return;
    }

    const notesRes = await pool.query(
      `SELECT cn.id,
              cn.student_id,
              cn.encrypted_note,
              cn.created_at,
              cn.updated_at,
              u.anonymous_name AS student_name,
              (u.is_online AND u.last_seen >= NOW() - INTERVAL '5 minutes') AS student_online,
              cs.id AS session_id,
              cs.status AS session_status
       FROM counsellor_notes cn
       JOIN users u ON u.id = cn.student_id
       LEFT JOIN chat_sessions cs
         ON cs.counsellor_id = cn.counsellor_id AND cs.student_id = cn.student_id
       WHERE cn.counsellor_id = $1
       ORDER BY cn.updated_at DESC`,
      [userId]
    );

    res.json({ notes: notesRes.rows });
  } catch (error) {
    logger.error("Failed to list counsellor notes", { error });
    res.status(500).json({ error: "Internal server error" });
  }
};

/**
 * Validates :sessionId and checks that the caller is either the student or counsellor in that session.
 * Sends 4xx response and returns null on failure.
 */
async function resolveSessionParticipant(
  req: AuthRequest,
  res: Response
): Promise<{ userId: string; sessionId: string; studentId: string; counsellorId: string; otherUserId: string; status: string } | null> {
  const { userId } = req.user!;
  const { sessionId } = req.params;

  if (!UUID_REGEX.test(sessionId)) {
    res.status(400).json({ error: "Invalid sessionId" });
    return null;
  }

  const sessionRes = await pool.query(
    `SELECT id, student_id, counsellor_id, status FROM chat_sessions WHERE id = $1`,
    [sessionId]
  );

  if (sessionRes.rows.length === 0) {
    res.status(404).json({ error: "Chat session not found" });
    return null;
  }

  const session = sessionRes.rows[0];
  if (session.student_id !== userId && session.counsellor_id !== userId) {
    res.status(403).json({ error: "Not authorized for this session" });
    return null;
  }

  return {
    userId,
    sessionId,
    studentId: session.student_id,
    counsellorId: session.counsellor_id,
    otherUserId: session.student_id === userId ? session.counsellor_id : session.student_id,
    status: session.status,
  };
}

/**
 * Update a chat session status (active <-> archived)
 */
export const updateSessionStatus = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { status } = req.body;
    if (status !== "active" && status !== "archived") {
      res.status(400).json({ error: "status must be 'active' or 'archived'" });
      return;
    }

    const resolved = await resolveSessionParticipant(req, res);
    if (!resolved) return;

    const updatedRes = await pool.query(
      `UPDATE chat_sessions SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING id, status, updated_at`,
      [status, resolved.sessionId]
    );

    if (io) {
      io.to(`user:${resolved.otherUserId}`).emit("session_status_updated", {
        session_id: resolved.sessionId,
        status,
      });
    }

    res.json({ session: updatedRes.rows[0] });
  } catch (error) {
    logger.error("Failed to update session status", { error });
    res.status(500).json({ error: "Internal server error" });
  }
};

/**
 * Mark all unread incoming messages in a session as read and notify the sender
 */
export const markSessionMessagesRead = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const resolved = await resolveSessionParticipant(req, res);
    if (!resolved) return;

    const readAt = new Date().toISOString();
    const updateRes = await pool.query(
      `UPDATE chat_messages
       SET read_at = COALESCE(read_at, $1::timestamptz),
           delivered_at = COALESCE(delivered_at, $1::timestamptz)
       WHERE session_id = $2
         AND sender_id != $3
         AND read_at IS NULL
       RETURNING id`,
      [readAt, resolved.sessionId, resolved.userId]
    );

    if (updateRes.rows.length > 0 && io) {
      io.to(`user:${resolved.otherUserId}`).emit("messages_read", {
        session_id: resolved.sessionId,
        readerId: resolved.userId,
        read_at: readAt,
      });
    }

    res.json({ updatedCount: updateRes.rows.length, read_at: readAt });
  } catch (error) {
    logger.error("Failed to mark messages read", { error });
    res.status(500).json({ error: "Internal server error" });
  }
};

/**
 * Report a chat session for harassment, abuse, or safety concerns (chat_reports)
 */
export const reportChatSession = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { reason } = req.body;
    if (typeof reason !== "string" || reason.trim().length < 5) {
      res.status(400).json({ error: "Please provide a reason (at least 5 characters)." });
      return;
    }

    const resolved = await resolveSessionParticipant(req, res);
    if (!resolved) return;

    const trimmedReason = reason.trim().slice(0, 1000);

    // Avoid duplicate pending reports from the same participant on the same session
    const existingPending = await pool.query(
      `SELECT id FROM chat_reports
       WHERE session_id = $1 AND reporter_id = $2 AND status = 'pending'
       LIMIT 1`,
      [resolved.sessionId, resolved.userId]
    );

    let report;
    if (existingPending.rows.length > 0) {
      const updated = await pool.query(
        `UPDATE chat_reports SET reason = $1 WHERE id = $2 RETURNING id, session_id, reason, status, created_at`,
        [trimmedReason, existingPending.rows[0].id]
      );
      report = updated.rows[0];
    } else {
      const inserted = await pool.query(
        `INSERT INTO chat_reports (session_id, reporter_id, reason)
         VALUES ($1, $2, $3)
         RETURNING id, session_id, reason, status, created_at`,
        [resolved.sessionId, resolved.userId, trimmedReason]
      );
      report = inserted.rows[0];
    }

    logger.warn("Chat session reported", {
      sessionId: resolved.sessionId,
      reporterId: resolved.userId,
      reportId: report.id,
    });

    res.status(201).json({ success: true, report });
  } catch (error) {
    logger.error("Failed to report chat session", { error });
    res.status(500).json({ error: "Internal server error" });
  }
};

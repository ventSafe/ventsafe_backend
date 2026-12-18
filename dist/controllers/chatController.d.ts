import { Response } from "express";
import { AuthenticatedRequest as AuthRequest } from "../types/index";
/**
 * Initialize a chat session between a student and a counsellor
 * If it already exists, returns the existing session
 */
export declare const initializeSession: (req: AuthRequest, res: Response) => Promise<void>;
/**
 * Fetch chat history for a given session
 */
export declare const getChatHistory: (req: AuthRequest, res: Response) => Promise<void>;
/**
 * Save an encrypted message blob to DB
 */
export declare const saveMessage: (req: AuthRequest, res: Response) => Promise<void>;
/**
 * Get active sessions for the current user
 */
export declare const getActiveSessions: (req: AuthRequest, res: Response) => Promise<void>;
/**
 * Register FCM device token
 */
export declare const registerDeviceToken: (req: AuthRequest, res: Response) => Promise<void>;
/**
 * Unregister FCM device token (when user disables push notifications or logs out)
 */
export declare const unregisterDeviceToken: (req: AuthRequest, res: Response) => Promise<void>;
/**
 * Get push notification registration status for the current user
 */
export declare const getPushNotificationStatus: (req: AuthRequest, res: Response) => Promise<void>;
/**
 * Fetch the encrypted clinical note for a student in a counsellor's session
 */
export declare const getCounselorNote: (req: AuthRequest, res: Response) => Promise<void>;
/**
 * Upsert an encrypted clinical note for a student in a counsellor's session
 */
export declare const saveCounselorNote: (req: AuthRequest, res: Response) => Promise<void>;
/**
 * List all saved encrypted clinical notes for the logged-in counsellor
 */
export declare const listCounselorNotes: (req: AuthRequest, res: Response) => Promise<void>;
/**
 * Update a chat session status (active <-> archived)
 */
export declare const updateSessionStatus: (req: AuthRequest, res: Response) => Promise<void>;
/**
 * Mark all unread incoming messages in a session as read and notify the sender
 */
export declare const markSessionMessagesRead: (req: AuthRequest, res: Response) => Promise<void>;
/**
 * Report a chat session for harassment, abuse, or safety concerns (chat_reports)
 */
export declare const reportChatSession: (req: AuthRequest, res: Response) => Promise<void>;
//# sourceMappingURL=chatController.d.ts.map
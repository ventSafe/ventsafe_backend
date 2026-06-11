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
//# sourceMappingURL=chatController.d.ts.map
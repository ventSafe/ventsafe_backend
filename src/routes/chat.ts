import { Router } from "express";
import { authenticate } from "../middleware/auth";
import { 
  initializeSession, 
  getChatHistory, 
  saveMessage, 
  getActiveSessions, 
  registerDeviceToken,
  getCounselorNote,
  saveCounselorNote,
  listCounselorNotes,
  updateSessionStatus,
  markSessionMessagesRead,
  reportChatSession
} from "../controllers/chatController";

const router = Router();

// Ensure all chat routes are authenticated
router.use(authenticate);

// Session endpoints
router.post("/sessions", initializeSession);
router.get("/sessions", getActiveSessions);
router.patch("/sessions/:sessionId/status", updateSessionStatus);
router.post("/sessions/:sessionId/report", reportChatSession);

// Message endpoints
router.get("/sessions/:sessionId/messages", getChatHistory);
router.post("/sessions/:sessionId/messages", saveMessage);
router.post("/sessions/:sessionId/read", markSessionMessagesRead);

// Counsellor private notes endpoints
router.get("/notes", listCounselorNotes);
router.get("/sessions/:sessionId/notes", getCounselorNote);
router.post("/sessions/:sessionId/notes", saveCounselorNote);

// FCM token endpoint
router.post("/device-token", registerDeviceToken);

export default router;

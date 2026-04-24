import { Router } from "express";
import { authenticate } from "../middleware/auth";
import { 
  initializeSession, 
  getChatHistory, 
  saveMessage, 
  getActiveSessions, 
  registerDeviceToken 
} from "../controllers/chatController";

const router = Router();

// Ensure all chat routes are authenticated
router.use(authenticate);

// Session endpoints
router.post("/sessions", initializeSession);
router.get("/sessions", getActiveSessions);

// Message endpoints
router.get("/sessions/:sessionId/messages", getChatHistory);
router.post("/sessions/:sessionId/messages", saveMessage);

// FCM token endpoint
router.post("/device-token", registerDeviceToken);

export default router;

"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const auth_1 = require("../middleware/auth");
const chatController_1 = require("../controllers/chatController");
const router = (0, express_1.Router)();
// Ensure all chat routes are authenticated
router.use(auth_1.authenticate);
// Session endpoints
router.post("/sessions", chatController_1.initializeSession);
router.get("/sessions", chatController_1.getActiveSessions);
router.patch("/sessions/:sessionId/status", chatController_1.updateSessionStatus);
router.post("/sessions/:sessionId/report", chatController_1.reportChatSession);
// Message endpoints
router.get("/sessions/:sessionId/messages", chatController_1.getChatHistory);
router.post("/sessions/:sessionId/messages", chatController_1.saveMessage);
router.post("/sessions/:sessionId/read", chatController_1.markSessionMessagesRead);
// Counsellor private notes endpoints
router.get("/notes", chatController_1.listCounselorNotes);
router.get("/sessions/:sessionId/notes", chatController_1.getCounselorNote);
router.post("/sessions/:sessionId/notes", chatController_1.saveCounselorNote);
// FCM token endpoints
router.post("/device-token", chatController_1.registerDeviceToken);
router.delete("/device-token", chatController_1.unregisterDeviceToken);
router.get("/device-token/status", chatController_1.getPushNotificationStatus);
exports.default = router;
//# sourceMappingURL=chat.js.map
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
// Message endpoints
router.get("/sessions/:sessionId/messages", chatController_1.getChatHistory);
router.post("/sessions/:sessionId/messages", chatController_1.saveMessage);
// FCM token endpoint
router.post("/device-token", chatController_1.registerDeviceToken);
exports.default = router;
//# sourceMappingURL=chat.js.map
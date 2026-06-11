"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const auth_1 = require("../middleware/auth");
const counsellorControllers_1 = require("../controllers/counsellorControllers");
const postController_1 = require("../controllers/postController");
const counsellorsRouter = (0, express_1.Router)();
counsellorsRouter.use(auth_1.authenticate);
counsellorsRouter.post("/apply", auth_1.authenticate, counsellorControllers_1.applyAsCounsellor);
counsellorsRouter.get("/status", auth_1.authenticate, counsellorControllers_1.getMyApplicationStatus);
// GET  /api/counsellors/online      → list online counsellors with follow status
// GET  /api/counsellors/following   → counsellors the current student follows
// GET  /api/counsellors/followers   → follower insights for a counsellor
// POST /api/counsellors/:id/follow  → follow or unfollow a counsellor (students only)
counsellorsRouter.get("/online", postController_1.getOnlineCounsellorsHandler);
counsellorsRouter.get("/following", postController_1.getFollowingHandler);
counsellorsRouter.get("/followers", postController_1.getFollowerInsightsHandler);
counsellorsRouter.get("/followers/list", postController_1.getFollowerListHandler);
counsellorsRouter.post("/:id/follow", postController_1.followCounsellorHandler);
counsellorsRouter.get("/students", postController_1.getActiveStudentsHandler);
exports.default = counsellorsRouter;
//# sourceMappingURL=counsellor.js.map
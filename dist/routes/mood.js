"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const auth_1 = require("../middleware/auth");
const moodController_1 = require("../controllers/moodController");
const moodRouter = (0, express_1.Router)();
moodRouter.use(auth_1.authenticate);
moodRouter.post("/", moodController_1.saveMoodHandler); // POST /api/mood
moodRouter.get("/latest", moodController_1.getLatestMoodHandler); // GET  /api/mood/latest
moodRouter.get("/history", moodController_1.getMoodHistoryHandler); // GET  /api/mood/history
moodRouter.get('/students', moodController_1.getStudentMoodsHandler); // GET /api/mood/students — counsellors only
exports.default = moodRouter;
//# sourceMappingURL=mood.js.map
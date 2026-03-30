import { Router as MoodRouter } from "express";
import { authenticate as moodAuth } from "../middleware/auth";
import {
  saveMoodHandler,
  getLatestMoodHandler,
  getMoodHistoryHandler,
} from "../controllers/moodController";

const moodRouter = MoodRouter();

moodRouter.use(moodAuth);

moodRouter.post("/", saveMoodHandler); // POST /api/mood
moodRouter.get("/latest", getLatestMoodHandler); // GET  /api/mood/latest
moodRouter.get("/history", getMoodHistoryHandler); // GET  /api/mood/history

export default moodRouter;

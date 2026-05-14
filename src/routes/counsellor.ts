import { Router as CounsellorRouter } from "express";
import {
  authenticate,
  authenticate as counsellorAuth,
} from "../middleware/auth";
import {
  applyAsCounsellor,
  getMyApplicationStatus,
} from "../controllers/counsellorControllers";
import {
  getOnlineCounsellorsHandler,
  followCounsellorHandler,
  getActiveStudentsHandler,
  getFollowingHandler,
  getFollowerInsightsHandler,
  getFollowerListHandler,
} from "../controllers/postController";

const counsellorsRouter = CounsellorRouter();
counsellorsRouter.use(counsellorAuth);

counsellorsRouter.post("/apply", authenticate, applyAsCounsellor);
counsellorsRouter.get("/status", authenticate, getMyApplicationStatus);

// GET  /api/counsellors/online      → list online counsellors with follow status
// GET  /api/counsellors/following   → counsellors the current student follows
// GET  /api/counsellors/followers   → follower insights for a counsellor
// POST /api/counsellors/:id/follow  → follow or unfollow a counsellor (students only)
counsellorsRouter.get("/online", getOnlineCounsellorsHandler);
counsellorsRouter.get("/following", getFollowingHandler);
counsellorsRouter.get("/followers", getFollowerInsightsHandler);
counsellorsRouter.get("/followers/list", getFollowerListHandler);
counsellorsRouter.post("/:id/follow", followCounsellorHandler);
counsellorsRouter.get("/students", getActiveStudentsHandler);

export default counsellorsRouter;


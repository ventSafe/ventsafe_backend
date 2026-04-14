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
} from "../controllers/postController";


const counsellorsRouter = CounsellorRouter();

counsellorsRouter.use(counsellorAuth);

counsellorsRouter.post("/apply", authenticate, applyAsCounsellor);
counsellorsRouter.get("/status", authenticate, getMyApplicationStatus);


// GET  /api/counsellors/online   → list online counsellors with follow status
// POST /api/counsellors/:id/follow → follow or unfollow a counsellor (students only)
counsellorsRouter.get('/online', getOnlineCounsellorsHandler);
counsellorsRouter.post('/:id/follow', followCounsellorHandler);
counsellorsRouter.get('/students', getActiveStudentsHandler);  // GET /api/counsellors/students → counsellors only, returns active students
export default counsellorsRouter;

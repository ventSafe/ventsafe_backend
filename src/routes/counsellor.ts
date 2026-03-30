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
} from "../controllers/postController";


const counsellorsRouter = CounsellorRouter();

counsellorsRouter.use(counsellorAuth);

counsellorsRouter.post("/apply", authenticate, applyAsCounsellor);
counsellorsRouter.get("/status", authenticate, getMyApplicationStatus);


// GET  /api/counsellors/online   → list online counsellors with follow status
// POST /api/counsellors/:id/follow → follow or unfollow a counsellor (students only)
counsellorsRouter.get('/online', getOnlineCounsellorsHandler);
counsellorsRouter.post('/:id/follow', followCounsellorHandler);
 
export default counsellorsRouter;

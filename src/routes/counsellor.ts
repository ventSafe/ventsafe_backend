import { Router } from "express";
import { authenticate } from "../middleware/auth";
import { applyAsCounsellor, getMyApplicationStatus } from "../controllers/counsellorControllers";

const router = Router();

router.post("/apply", authenticate, applyAsCounsellor);
router.get("/status", authenticate, getMyApplicationStatus);

export default router;

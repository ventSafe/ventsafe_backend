import { Router } from "express";
import rateLimit from "express-rate-limit";
import { submitContactMessage } from "../controllers/contactController";

const contactRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: "Too many contact requests. Please try again in 15 minutes.",
    statusCode: 429,
  },
});

const router = Router();

router.post("/", contactRateLimiter, submitContactMessage);

export default router;

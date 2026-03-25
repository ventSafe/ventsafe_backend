import { Router } from "express";
import {
  signup,
  login,
  verifyKeys,
  deleteAccount,
  pinConfirmed,
  refreshToken,
  logout,
  logoutAll,
  getMe,
  updateAnonymousName,
} from "../controllers/authController";
import { authenticate } from "../middleware/auth";
import { authRateLimiter, keyGenRateLimiter } from "../middleware/rateLimit";

const router = Router();

/**
 * @route  POST /api/auth/signup
 * @desc   Create a new anonymous account & generate RSA key pair
 * @access Public
 */
router.post("/signup", keyGenRateLimiter, authRateLimiter, signup);

/**
 * @route  POST /api/auth/login
 * @desc   Login with public + private key pair
 * @access Public
 */
router.post("/login", authRateLimiter, login);

/**
 * @route  POST /api/auth/refresh
 * @desc   Refresh access token using refresh token
 * @access Public (requires valid refresh token)
 */
router.post("/refresh", refreshToken);

/**
 * @route  POST /api/auth/logout
 * @desc   Logout current session
 * @access Private
 */
router.post("/logout", authenticate, logout);

/**
 * @route  POST /api/auth/logout/all
 * @desc   Logout all devices
 * @access Private
 */
router.post("/verify-keys", authRateLimiter, verifyKeys);
router.delete("/account", authenticate, deleteAccount);
router.post("/pin-confirmed", authenticate, pinConfirmed); // Signup step 3 — PIN saved on client // Forgot PIN — verify keys without starting session
router.post("/logout/all", authenticate, logoutAll);

/**
 * @route  GET /api/auth/me
 * @desc   Get current authenticated user
 * @access Private
 */
router.get("/me", authenticate, getMe);
router.post("/update-name", authenticate, updateAnonymousName);

export default router;

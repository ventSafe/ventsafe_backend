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
  getSessions,
  revokeSession,
  getMe,
  checkAccount,
  heartbeat,
  checkAssociatedAccount,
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
router.get("/sessions", authenticate, getSessions);
router.delete("/sessions/:sessionId", authenticate, revokeSession);

/**
 * @route  GET /api/auth/me
 * @desc   Get current authenticated user
 * @access Private
 */
router.get("/me", authenticate, getMe);

/**
 * @route  POST /api/auth/check-account
 * @desc   Check if a public key exists in the DB — returns { exists, role }
 * @access Public (no token needed; safe — only a boolean is returned)
 */
router.post("/check-account", checkAccount);

/**
 * @route  POST /api/auth/check-associated
 * @desc   Check if an account with specific name and role exists
 * @access Public (safe — returns boolean)
 */
router.post("/check-associated", authenticate, checkAssociatedAccount);

router.put("/heartbeat", authenticate, heartbeat);
router.put("/anonymous-name", authenticate, updateAnonymousName);

export default router;

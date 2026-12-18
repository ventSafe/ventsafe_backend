"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const authController_1 = require("../controllers/authController");
const auth_1 = require("../middleware/auth");
const rateLimit_1 = require("../middleware/rateLimit");
const router = (0, express_1.Router)();
/**
 * @route  POST /api/auth/signup
 * @desc   Create a new anonymous account & generate RSA key pair
 * @access Public
 */
router.post("/signup", rateLimit_1.keyGenRateLimiter, rateLimit_1.authRateLimiter, authController_1.signup);
/**
 * @route  POST /api/auth/login
 * @desc   Login with public + private key pair
 * @access Public
 */
router.post("/login", rateLimit_1.authRateLimiter, authController_1.login);
/**
 * @route  POST /api/auth/refresh
 * @desc   Refresh access token using refresh token
 * @access Public (requires valid refresh token)
 */
router.post("/refresh", authController_1.refreshToken);
/**
 * @route  POST /api/auth/logout
 * @desc   Logout current session
 * @access Private
 */
router.post("/logout", auth_1.authenticate, authController_1.logout);
/**
 * @route  POST /api/auth/logout/all
 * @desc   Logout all devices
 * @access Private
 */
router.post("/verify-keys", rateLimit_1.authRateLimiter, authController_1.verifyKeys);
router.delete("/account", auth_1.authenticate, authController_1.deleteAccount);
router.post("/pin-confirmed", auth_1.authenticate, authController_1.pinConfirmed); // Signup step 3 — PIN saved on client // Forgot PIN — verify keys without starting session
router.post("/logout/all", auth_1.authenticate, authController_1.logoutAll);
router.get("/sessions", auth_1.authenticate, authController_1.getSessions);
router.delete("/sessions/:sessionId", auth_1.authenticate, authController_1.revokeSession);
/**
 * @route  GET /api/auth/me
 * @desc   Get current authenticated user
 * @access Private
 */
router.get("/me", auth_1.authenticate, authController_1.getMe);
/**
 * @route  POST /api/auth/check-account
 * @desc   Check if a public key exists in the DB — returns { exists, role }
 * @access Public (no token needed; safe — only a boolean is returned)
 */
router.post("/check-account", authController_1.checkAccount);
/**
 * @route  POST /api/auth/check-associated
 * @desc   Check if an account with specific name and role exists
 * @access Public (safe — returns boolean)
 */
router.post("/check-associated", auth_1.authenticate, authController_1.checkAssociatedAccount);
router.put("/heartbeat", auth_1.authenticate, authController_1.heartbeat);
router.put("/anonymous-name", auth_1.authenticate, authController_1.updateAnonymousName);
exports.default = router;
//# sourceMappingURL=auth.js.map
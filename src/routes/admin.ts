import { Router, Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import {
  adminLogin,
  adminLogout,
  getAdminMe,
  getDashboard,
  listAdminsHandler,
  createAdminHandler,
  deactivateAdminHandler,
  promoteAdminHandler,
  demoteAdminHandler,
  listApplications,
  listPendingApplications,
  approveApplicationHandler,
  rejectApplicationHandler,
  listUsersHandler,
  deactivateUserHandler,
  activateUserHandler,
  listAuthLogsHandler,
  listModerationHandler,
  moderateReportHandler,
} from "../controllers/adminController";

const router = Router();

// ─── Admin Auth Middleware ────────────────────────────────────────────────────
// Reads JWT from httpOnly cookie — never from Authorization header
// This is XSS-proof: JavaScript cannot read httpOnly cookies

function adminAuthenticate(req: Request, res: Response, next: NextFunction) {
  const token = req.cookies?.["admin-token"];

  if (!token) {
    return res.status(401).json({
      success: false,
      message: "Not authenticated. Please log in.",
      code: "ADMIN_NOT_AUTHENTICATED",
    });
  }

  try {
    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET || "ventsafe-secret",
    ) as any;

    if (decoded.role !== "admin") {
      return res.status(403).json({
        success: false,
        message: "Admin access only.",
        code: "NOT_ADMIN",
      });
    }

    (req as any).admin = decoded;
    next();
  } catch (err: any) {
    // Distinguish between expired and invalid tokens
    const isExpired = err?.name === "TokenExpiredError";
    return res.status(401).json({
      success: false,
      message: isExpired
        ? "Session expired. Please log in again."
        : "Invalid session.",
      code: isExpired ? "ADMIN_TOKEN_EXPIRED" : "ADMIN_TOKEN_INVALID",
    });
  }
}

// ─── Super Admin Only Middleware ──────────────────────────────────────────────

function superAdminOnly(req: Request, res: Response, next: NextFunction) {
  const admin = (req as any).admin;
  if (!admin?.isSuperAdmin) {
    return res.status(403).json({
      success: false,
      message: "Super admin access required.",
      code: "NOT_SUPER_ADMIN",
    });
  }
  next();
}

// ─── Auth ─────────────────────────────────────────────────────────────────────
router.post("/login", adminLogin);
router.post("/logout", adminAuthenticate, adminLogout);
router.get("/me", adminAuthenticate, getAdminMe);

// ─── Dashboard ────────────────────────────────────────────────────────────────
router.get("/dashboard", adminAuthenticate, getDashboard);

// ─── Admin Management (Super Admin only) ─────────────────────────────────────
router.get("/admins", adminAuthenticate, superAdminOnly, listAdminsHandler);
router.post("/admins", adminAuthenticate, superAdminOnly, createAdminHandler);
router.delete(
  "/admins/:id",
  adminAuthenticate,
  superAdminOnly,
  deactivateAdminHandler,
);
router.patch(
  "/admins/:id/promote",
  adminAuthenticate,
  superAdminOnly,
  promoteAdminHandler,
);
router.patch(
  "/admins/:id/demote",
  adminAuthenticate,
  superAdminOnly,
  demoteAdminHandler,
);

// ─── Counsellor Applications ──────────────────────────────────────────────────
router.get("/applications", adminAuthenticate, listApplications);
router.get("/applications/pending", adminAuthenticate, listPendingApplications);
router.post(
  "/applications/:id/approve",
  adminAuthenticate,
  approveApplicationHandler,
);
router.post(
  "/applications/:id/reject",
  adminAuthenticate,
  rejectApplicationHandler,
);

// ─── Users ────────────────────────────────────────────────────────────────────
router.get("/users", adminAuthenticate, listUsersHandler);
router.patch(
  "/users/:id/deactivate",
  adminAuthenticate,
  superAdminOnly,
  deactivateUserHandler,
);
router.patch(
  "/users/:id/activate",
  adminAuthenticate,
  superAdminOnly,
  activateUserHandler,
);

// ─── Security & Auth Audit Logs ───────────────────────────────────────────────
router.get("/logs", adminAuthenticate, listAuthLogsHandler);

// ─── Moderation Center ────────────────────────────────────────────────────────
router.get("/moderation", adminAuthenticate, listModerationHandler);
router.post(
  "/moderation/:type/:id/action",
  adminAuthenticate,
  moderateReportHandler,
);

export default router;

"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const adminController_1 = require("../controllers/adminController");
const router = (0, express_1.Router)();
// ─── Admin Auth Middleware ────────────────────────────────────────────────────
// Reads JWT from httpOnly cookie — never from Authorization header
// This is XSS-proof: JavaScript cannot read httpOnly cookies
function adminAuthenticate(req, res, next) {
    const token = req.cookies?.["admin-token"];
    if (!token) {
        return res.status(401).json({
            success: false,
            message: "Not authenticated. Please log in.",
            code: "ADMIN_NOT_AUTHENTICATED",
        });
    }
    try {
        const decoded = jsonwebtoken_1.default.verify(token, process.env.JWT_SECRET || "ventsafe-secret");
        if (decoded.role !== "admin") {
            return res.status(403).json({
                success: false,
                message: "Admin access only.",
                code: "NOT_ADMIN",
            });
        }
        req.admin = decoded;
        next();
    }
    catch (err) {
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
function superAdminOnly(req, res, next) {
    const admin = req.admin;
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
router.post("/login", adminController_1.adminLogin);
router.post("/logout", adminAuthenticate, adminController_1.adminLogout);
router.get("/me", adminAuthenticate, adminController_1.getAdminMe);
// ─── Dashboard ────────────────────────────────────────────────────────────────
router.get("/dashboard", adminAuthenticate, adminController_1.getDashboard);
// ─── Admin Management (Super Admin only) ─────────────────────────────────────
router.get("/admins", adminAuthenticate, superAdminOnly, adminController_1.listAdminsHandler);
router.post("/admins", adminAuthenticate, superAdminOnly, adminController_1.createAdminHandler);
router.delete("/admins/:id", adminAuthenticate, superAdminOnly, adminController_1.deactivateAdminHandler);
router.patch("/admins/:id/promote", adminAuthenticate, superAdminOnly, adminController_1.promoteAdminHandler);
router.patch("/admins/:id/demote", adminAuthenticate, superAdminOnly, adminController_1.demoteAdminHandler);
// ─── Counsellor Applications ──────────────────────────────────────────────────
router.get("/applications", adminAuthenticate, adminController_1.listApplications);
router.get("/applications/pending", adminAuthenticate, adminController_1.listPendingApplications);
router.post("/applications/:id/approve", adminAuthenticate, adminController_1.approveApplicationHandler);
router.post("/applications/:id/reject", adminAuthenticate, adminController_1.rejectApplicationHandler);
// ─── Users ────────────────────────────────────────────────────────────────────
router.get("/users", adminAuthenticate, adminController_1.listUsersHandler);
router.patch("/users/:id/deactivate", adminAuthenticate, superAdminOnly, adminController_1.deactivateUserHandler);
router.patch("/users/:id/activate", adminAuthenticate, superAdminOnly, adminController_1.activateUserHandler);
// ─── Security & Auth Audit Logs ───────────────────────────────────────────────
router.get("/logs", adminAuthenticate, adminController_1.listAuthLogsHandler);
// ─── Moderation Center ────────────────────────────────────────────────────────
router.get("/moderation", adminAuthenticate, adminController_1.listModerationHandler);
router.post("/moderation/:type/:id/action", adminAuthenticate, adminController_1.moderateReportHandler);
exports.default = router;
//# sourceMappingURL=admin.js.map
"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.adminLogin = adminLogin;
exports.getAdminMe = getAdminMe;
exports.getDashboard = getDashboard;
exports.listAdminsHandler = listAdminsHandler;
exports.createAdminHandler = createAdminHandler;
exports.deactivateAdminHandler = deactivateAdminHandler;
exports.promoteAdminHandler = promoteAdminHandler;
exports.demoteAdminHandler = demoteAdminHandler;
exports.listApplications = listApplications;
exports.listPendingApplications = listPendingApplications;
exports.approveApplicationHandler = approveApplicationHandler;
exports.rejectApplicationHandler = rejectApplicationHandler;
exports.listUsersHandler = listUsersHandler;
exports.deactivateUserHandler = deactivateUserHandler;
exports.activateUserHandler = activateUserHandler;
exports.listAuthLogsHandler = listAuthLogsHandler;
exports.listModerationHandler = listModerationHandler;
exports.moderateReportHandler = moderateReportHandler;
exports.adminLogout = adminLogout;
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const types_1 = require("../types");
const adminService_1 = require("../services/adminService");
const logger_1 = __importDefault(require("../utils/logger"));
// ─── Helper ───────────────────────────────────────────────────────────────────
function sendSuccess(res, data, message = "Success", statusCode = 200) {
    return res
        .status(statusCode)
        .json({ success: true, data, message, statusCode });
}
function getAdmin(req) {
    return req.admin;
}
// ═══════════════════════════════════════════════════════════════════════════════
// AUTH
// ═══════════════════════════════════════════════════════════════════════════════
// ─── POST /api/admin/login ────────────────────────────────────────────────────
async function adminLogin(req, res, next) {
    try {
        const { username, password } = req.body;
        if (!username || !password) {
            throw new types_1.AppError("Username and password are required.", 400, "MISSING_CREDENTIALS");
        }
        await new Promise((r) => setTimeout(r, 300)); // brute force delay
        const admin = await (0, adminService_1.findAdminByUsername)(username);
        if (!admin)
            throw new types_1.AppError("Invalid credentials.", 401, "INVALID_CREDENTIALS");
        const passwordMatch = await bcryptjs_1.default.compare(password, admin.password_hash);
        if (!passwordMatch)
            throw new types_1.AppError("Invalid credentials.", 401, "INVALID_CREDENTIALS");
        await (0, adminService_1.updateAdminLastLogin)(admin.id);
        const token = jsonwebtoken_1.default.sign({
            adminId: admin.id,
            role: "admin",
            username: admin.username,
            isSuperAdmin: admin.is_super_admin,
        }, process.env.JWT_SECRET || "ventsafe-secret", { expiresIn: "8h" });
        // Set token as httpOnly cookie — never exposed to JavaScript
        // When frontend & backend are on different domains (e.g. Vercel + Render),
        // we MUST use sameSite: "none" + secure: true for the cookie to be sent cross-origin.
        // path: "/" so the browser sends it on all requests to this backend.
        const isProduction = process.env.NODE_ENV === "production";
        res.cookie("admin-token", token, {
            httpOnly: true,
            secure: true, // Must be true for sameSite: "none"
            sameSite: isProduction ? "none" : "lax", // "none" for cross-origin in prod
            maxAge: 8 * 60 * 60 * 1000,
            path: "/",
        });
        logger_1.default.info("Admin logged in", {
            username: admin.username,
            isSuperAdmin: admin.is_super_admin,
        });
        // Return admin profile only — token is in httpOnly cookie, not in response body
        return sendSuccess(res, {
            admin: {
                id: admin.id,
                username: admin.username,
                email: admin.email,
                fullName: admin.full_name,
                isSuperAdmin: admin.is_super_admin,
            },
        }, "Login successful.");
    }
    catch (error) {
        next(error);
    }
}
// ─── GET /api/admin/me ────────────────────────────────────────────────────────
async function getAdminMe(req, res, next) {
    try {
        const { adminId } = getAdmin(req);
        const admin = await (0, adminService_1.findAdminById)(adminId);
        if (!admin)
            throw new types_1.AppError("Admin not found.", 404, "NOT_FOUND");
        return sendSuccess(res, admin, "Admin profile retrieved.");
    }
    catch (error) {
        next(error);
    }
}
// ─── GET /api/admin/dashboard ─────────────────────────────────────────────────
async function getDashboard(req, res, next) {
    try {
        const stats = await (0, adminService_1.getDashboardStats)();
        return sendSuccess(res, stats, "Dashboard stats retrieved.");
    }
    catch (error) {
        next(error);
    }
}
// ═══════════════════════════════════════════════════════════════════════════════
// ADMIN MANAGEMENT (Super Admin only)
// ═══════════════════════════════════════════════════════════════════════════════
// ─── GET /api/admin/admins ────────────────────────────────────────────────────
async function listAdminsHandler(req, res, next) {
    try {
        const admins = await (0, adminService_1.listAdmins)();
        return sendSuccess(res, { admins, total: admins.length }, "Admins retrieved.");
    }
    catch (error) {
        next(error);
    }
}
// ─── POST /api/admin/admins ───────────────────────────────────────────────────
async function createAdminHandler(req, res, next) {
    try {
        const { username, password, email, fullName } = req.body;
        const { adminId } = getAdmin(req);
        if (!username || !password || !email || !fullName) {
            throw new types_1.AppError("All fields are required.", 400, "MISSING_FIELDS");
        }
        if (password.length < 8) {
            throw new types_1.AppError("Password must be at least 8 characters.", 400, "WEAK_PASSWORD");
        }
        const admin = await (0, adminService_1.createAdmin)({ username, password, email, fullName }, adminId);
        return sendSuccess(res, admin, "Admin created successfully.", 201);
    }
    catch (error) {
        next(error);
    }
}
// ─── DELETE /api/admin/admins/:id ─────────────────────────────────────────────
async function deactivateAdminHandler(req, res, next) {
    try {
        const { id } = req.params;
        const { adminId } = getAdmin(req);
        if (id === adminId) {
            throw new types_1.AppError("You cannot deactivate your own account.", 400, "SELF_DEACTIVATE");
        }
        await (0, adminService_1.deactivateAdmin)(id, adminId);
        return sendSuccess(res, { id }, "Admin deactivated.");
    }
    catch (error) {
        next(error);
    }
}
// ─── PATCH /api/admin/admins/:id/promote ─────────────────────────────────────
async function promoteAdminHandler(req, res, next) {
    try {
        const { id } = req.params;
        const { adminId } = getAdmin(req);
        await (0, adminService_1.promoteToSuperAdmin)(id, adminId);
        return sendSuccess(res, { id }, "Admin promoted to super admin.");
    }
    catch (error) {
        next(error);
    }
}
// ─── PATCH /api/admin/admins/:id/demote ──────────────────────────────────────
async function demoteAdminHandler(req, res, next) {
    try {
        const { id } = req.params;
        const { adminId } = getAdmin(req);
        await (0, adminService_1.demoteFromSuperAdmin)(id, adminId);
        return sendSuccess(res, { id }, "Admin demoted to regular admin.");
    }
    catch (error) {
        next(error);
    }
}
// ═══════════════════════════════════════════════════════════════════════════════
// COUNSELLOR APPLICATION MANAGEMENT
// ═══════════════════════════════════════════════════════════════════════════════
async function listApplications(req, res, next) {
    try {
        const { status } = req.query;
        const applications = await (0, adminService_1.getAllApplications)(status);
        return sendSuccess(res, { applications, total: applications.length }, "Applications retrieved.");
    }
    catch (error) {
        next(error);
    }
}
async function listPendingApplications(req, res, next) {
    try {
        const applications = await (0, adminService_1.getPendingApplications)();
        return sendSuccess(res, { applications, total: applications.length }, "Pending applications retrieved.");
    }
    catch (error) {
        next(error);
    }
}
async function approveApplicationHandler(req, res, next) {
    try {
        const { id } = req.params;
        const { adminId } = getAdmin(req);
        await (0, adminService_1.approveApplication)(id, adminId);
        return sendSuccess(res, { applicationId: id }, "Application approved. Counsellor notified by email.");
    }
    catch (error) {
        next(error);
    }
}
async function rejectApplicationHandler(req, res, next) {
    try {
        const { id } = req.params;
        const { reason } = req.body;
        const { adminId } = getAdmin(req);
        await (0, adminService_1.rejectApplication)(id, adminId, reason);
        return sendSuccess(res, { applicationId: id }, "Application rejected. Counsellor notified by email.");
    }
    catch (error) {
        next(error);
    }
}
// ─── GET /api/admin/users ────────────────────────────────────────────────────
async function listUsersHandler(req, res, next) {
    try {
        const { role, gender, status, sort, page, limit } = req.query;
        const result = await (0, adminService_1.getUsers)({
            role: role,
            gender: gender,
            status: status,
            sort: sort,
            page: page ? parseInt(page) : 1,
            limit: limit ? parseInt(limit) : 20,
        });
        return sendSuccess(res, result, "Users retrieved.");
    }
    catch (error) {
        next(error);
    }
}
// ─── PATCH /api/admin/users/:id/deactivate ───────────────────────────────────
async function deactivateUserHandler(req, res, next) {
    try {
        const { id } = req.params;
        const { adminId } = getAdmin(req);
        await (0, adminService_1.setUserActiveStatus)(id, false, adminId);
        return sendSuccess(res, { id }, "User deactivated.");
    }
    catch (error) {
        next(error);
    }
}
// ─── PATCH /api/admin/users/:id/activate ─────────────────────────────────────
async function activateUserHandler(req, res, next) {
    try {
        const { id } = req.params;
        const { adminId } = getAdmin(req);
        await (0, adminService_1.setUserActiveStatus)(id, true, adminId);
        return sendSuccess(res, { id }, "User activated.");
    }
    catch (error) {
        next(error);
    }
}
// ─── GET /api/admin/logs ──────────────────────────────────────────────────────
async function listAuthLogsHandler(req, res, next) {
    try {
        const { action, success, search, page, limit } = req.query;
        const result = await (0, adminService_1.getAuthLogs)({
            action: action,
            success: success,
            search: search,
            page: page ? parseInt(page, 10) : 1,
            limit: limit ? parseInt(limit, 10) : 30,
        });
        return sendSuccess(res, result);
    }
    catch (error) {
        next(error);
    }
}
// ─── GET /api/admin/moderation ────────────────────────────────────────────────
async function listModerationHandler(req, res, next) {
    try {
        const { type, status, search, page, limit } = req.query;
        const result = await (0, adminService_1.getModerationQueue)({
            type: type,
            status: status,
            search: search,
            page: page ? parseInt(page, 10) : 1,
            limit: limit ? parseInt(limit, 10) : 25,
        });
        return sendSuccess(res, result);
    }
    catch (error) {
        next(error);
    }
}
// ─── POST /api/admin/moderation/:type/:id/action ──────────────────────────────
async function moderateReportHandler(req, res, next) {
    try {
        const { type, id } = req.params;
        const { action, adminNote } = req.body;
        const { adminId, isSuperAdmin } = getAdmin(req);
        const result = await (0, adminService_1.moderateReport)({
            type: type,
            reportId: id,
            action,
            adminId,
            isSuperAdmin,
            adminNote,
        });
        return sendSuccess(res, null, result.message);
    }
    catch (error) {
        next(error);
    }
}
// ─── POST /api/admin/logout ───────────────────────────────────────────────────
async function adminLogout(req, res, next) {
    try {
        const isProduction = process.env.NODE_ENV === "production";
        res.clearCookie("admin-token", {
            httpOnly: true,
            secure: true,
            sameSite: isProduction ? "none" : "lax",
            path: "/",
        });
        logger_1.default.info("Admin logged out", { adminId: getAdmin(req)?.adminId });
        return sendSuccess(res, null, "Logged out successfully.");
    }
    catch (error) {
        next(error);
    }
}
//# sourceMappingURL=adminController.js.map
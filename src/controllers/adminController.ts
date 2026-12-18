import { Request, Response, NextFunction } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { AppError } from "../types";
import {
  findAdminByUsername,
  findAdminById,
  updateAdminLastLogin,
  createAdmin,
  listAdmins,
  deactivateAdmin,
  promoteToSuperAdmin,
  demoteFromSuperAdmin,
  getDashboardStats,
  getPendingApplications,
  getAllApplications,
  approveApplication,
  rejectApplication,
  getUsers,
  setUserActiveStatus,
  getAuthLogs,
  getModerationQueue,
  moderateReport,
  type ModerationReportType,
} from "../services/adminService";
import logger from "../utils/logger";

// ─── Helper ───────────────────────────────────────────────────────────────────

function sendSuccess(
  res: Response,
  data: any,
  message = "Success",
  statusCode = 200,
) {
  return res
    .status(statusCode)
    .json({ success: true, data, message, statusCode });
}

function getAdmin(req: Request) {
  return (req as any).admin as {
    adminId: string;
    username: string;
    isSuperAdmin: boolean;
    role: string;
  };
}

// ═══════════════════════════════════════════════════════════════════════════════
// AUTH
// ═══════════════════════════════════════════════════════════════════════════════

// ─── POST /api/admin/login ────────────────────────────────────────────────────

export async function adminLogin(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      throw new AppError(
        "Username and password are required.",
        400,
        "MISSING_CREDENTIALS",
      );
    }

    await new Promise((r) => setTimeout(r, 300)); // brute force delay

    const admin = await findAdminByUsername(username);
    if (!admin)
      throw new AppError("Invalid credentials.", 401, "INVALID_CREDENTIALS");

    const passwordMatch = await bcrypt.compare(password, admin.password_hash);
    if (!passwordMatch)
      throw new AppError("Invalid credentials.", 401, "INVALID_CREDENTIALS");

    await updateAdminLastLogin(admin.id);

    const token = jwt.sign(
      {
        adminId: admin.id,
        role: "admin",
        username: admin.username,
        isSuperAdmin: admin.is_super_admin,
      },
      process.env.JWT_SECRET || "ventsafe-secret",
      { expiresIn: "8h" },
    );

    // Set token as httpOnly cookie — never exposed to JavaScript
    // When frontend & backend are on different domains (e.g. Vercel + Render),
    // we MUST use sameSite: "none" + secure: true for the cookie to be sent cross-origin.
    // path: "/" so the browser sends it on all requests to this backend.
    const isProduction = process.env.NODE_ENV === "production";
    res.cookie("admin-token", token, {
      httpOnly: true,
      secure: true,             // Must be true for sameSite: "none"
      sameSite: isProduction ? "none" : "lax",  // "none" for cross-origin in prod
      maxAge: 8 * 60 * 60 * 1000,
      path: "/",
    });

    logger.info("Admin logged in", {
      username: admin.username,
      isSuperAdmin: admin.is_super_admin,
    });

    // Return admin profile only — token is in httpOnly cookie, not in response body
    return sendSuccess(
      res,
      {
        admin: {
          id: admin.id,
          username: admin.username,
          email: admin.email,
          fullName: admin.full_name,
          isSuperAdmin: admin.is_super_admin,
        },
      },
      "Login successful.",
    );
  } catch (error) {
    next(error);
  }
}

// ─── GET /api/admin/me ────────────────────────────────────────────────────────

export async function getAdminMe(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { adminId } = getAdmin(req);
    const admin = await findAdminById(adminId);
    if (!admin) throw new AppError("Admin not found.", 404, "NOT_FOUND");
    return sendSuccess(res, admin, "Admin profile retrieved.");
  } catch (error) {
    next(error);
  }
}

// ─── GET /api/admin/dashboard ─────────────────────────────────────────────────

export async function getDashboard(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const stats = await getDashboardStats();
    return sendSuccess(res, stats, "Dashboard stats retrieved.");
  } catch (error) {
    next(error);
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// ADMIN MANAGEMENT (Super Admin only)
// ═══════════════════════════════════════════════════════════════════════════════

// ─── GET /api/admin/admins ────────────────────────────────────────────────────

export async function listAdminsHandler(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const admins = await listAdmins();
    return sendSuccess(
      res,
      { admins, total: admins.length },
      "Admins retrieved.",
    );
  } catch (error) {
    next(error);
  }
}

// ─── POST /api/admin/admins ───────────────────────────────────────────────────

export async function createAdminHandler(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { username, password, email, fullName } = req.body;
    const { adminId } = getAdmin(req);

    if (!username || !password || !email || !fullName) {
      throw new AppError("All fields are required.", 400, "MISSING_FIELDS");
    }
    if (password.length < 8) {
      throw new AppError(
        "Password must be at least 8 characters.",
        400,
        "WEAK_PASSWORD",
      );
    }

    const admin = await createAdmin(
      { username, password, email, fullName },
      adminId,
    );
    return sendSuccess(res, admin, "Admin created successfully.", 201);
  } catch (error) {
    next(error);
  }
}

// ─── DELETE /api/admin/admins/:id ─────────────────────────────────────────────

export async function deactivateAdminHandler(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { id } = req.params;
    const { adminId } = getAdmin(req);

    if (id === adminId) {
      throw new AppError(
        "You cannot deactivate your own account.",
        400,
        "SELF_DEACTIVATE",
      );
    }

    await deactivateAdmin(id, adminId);
    return sendSuccess(res, { id }, "Admin deactivated.");
  } catch (error) {
    next(error);
  }
}

// ─── PATCH /api/admin/admins/:id/promote ─────────────────────────────────────

export async function promoteAdminHandler(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { id } = req.params;
    const { adminId } = getAdmin(req);
    await promoteToSuperAdmin(id, adminId);
    return sendSuccess(res, { id }, "Admin promoted to super admin.");
  } catch (error) {
    next(error);
  }
}

// ─── PATCH /api/admin/admins/:id/demote ──────────────────────────────────────

export async function demoteAdminHandler(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { id } = req.params;
    const { adminId } = getAdmin(req);
    await demoteFromSuperAdmin(id, adminId);
    return sendSuccess(res, { id }, "Admin demoted to regular admin.");
  } catch (error) {
    next(error);
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// COUNSELLOR APPLICATION MANAGEMENT
// ═══════════════════════════════════════════════════════════════════════════════

export async function listApplications(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { status } = req.query;
    const applications = await getAllApplications(status as string | undefined);
    return sendSuccess(
      res,
      { applications, total: applications.length },
      "Applications retrieved.",
    );
  } catch (error) {
    next(error);
  }
}

export async function listPendingApplications(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const applications = await getPendingApplications();
    return sendSuccess(
      res,
      { applications, total: applications.length },
      "Pending applications retrieved.",
    );
  } catch (error) {
    next(error);
  }
}

export async function approveApplicationHandler(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { id } = req.params;
    const { adminId } = getAdmin(req);
    await approveApplication(id, adminId);
    return sendSuccess(
      res,
      { applicationId: id },
      "Application approved. Counsellor notified by email.",
    );
  } catch (error) {
    next(error);
  }
}

export async function rejectApplicationHandler(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { id } = req.params;
    const { reason } = req.body;
    const { adminId } = getAdmin(req);
    await rejectApplication(id, adminId, reason);
    return sendSuccess(
      res,
      { applicationId: id },
      "Application rejected. Counsellor notified by email.",
    );
  } catch (error) {
    next(error);
  }
}

// ─── GET /api/admin/users ────────────────────────────────────────────────────

export async function listUsersHandler(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { role, gender, status, sort, page, limit } = req.query;
    const result = await getUsers({
      role: role as string,
      gender: gender as string,
      status: status as string,
      sort: sort as string,
      page: page ? parseInt(page as string) : 1,
      limit: limit ? parseInt(limit as string) : 20,
    });
    return sendSuccess(res, result, "Users retrieved.");
  } catch (error) {
    next(error);
  }
}

// ─── PATCH /api/admin/users/:id/deactivate ───────────────────────────────────

export async function deactivateUserHandler(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { id } = req.params;
    const { adminId } = getAdmin(req);
    await setUserActiveStatus(id, false, adminId);
    return sendSuccess(res, { id }, "User deactivated.");
  } catch (error) {
    next(error);
  }
}

// ─── PATCH /api/admin/users/:id/activate ─────────────────────────────────────

export async function activateUserHandler(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { id } = req.params;
    const { adminId } = getAdmin(req);
    await setUserActiveStatus(id, true, adminId);
    return sendSuccess(res, { id }, "User activated.");
  } catch (error) {
    next(error);
  }
}

// ─── GET /api/admin/logs ──────────────────────────────────────────────────────

export async function listAuthLogsHandler(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { action, success, search, page, limit } = req.query;
    const result = await getAuthLogs({
      action: action as string,
      success: success as string,
      search: search as string,
      page: page ? parseInt(page as string, 10) : 1,
      limit: limit ? parseInt(limit as string, 10) : 30,
    });
    return sendSuccess(res, result);
  } catch (error) {
    next(error);
  }
}

// ─── GET /api/admin/moderation ────────────────────────────────────────────────

export async function listModerationHandler(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { type, status, search, page, limit } = req.query;
    const result = await getModerationQueue({
      type: type as string,
      status: status as string,
      search: search as string,
      page: page ? parseInt(page as string, 10) : 1,
      limit: limit ? parseInt(limit as string, 10) : 25,
    });
    return sendSuccess(res, result);
  } catch (error) {
    next(error);
  }
}

// ─── POST /api/admin/moderation/:type/:id/action ──────────────────────────────

export async function moderateReportHandler(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { type, id } = req.params;
    const { action, adminNote } = req.body;
    const { adminId, isSuperAdmin } = getAdmin(req);

    const result = await moderateReport({
      type: type as ModerationReportType,
      reportId: id,
      action,
      adminId,
      isSuperAdmin,
      adminNote,
    });
    return sendSuccess(res, null, result.message);
  } catch (error) {
    next(error);
  }
}

// ─── POST /api/admin/logout ───────────────────────────────────────────────────

export async function adminLogout(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const isProduction = process.env.NODE_ENV === "production";
    res.clearCookie("admin-token", {
      httpOnly: true,
      secure: true,
      sameSite: isProduction ? "none" : "lax",
      path: "/",
    });
    logger.info("Admin logged out", { adminId: getAdmin(req)?.adminId });
    return sendSuccess(res, null, "Logged out successfully.");
  } catch (error) {
    next(error);
  }
}

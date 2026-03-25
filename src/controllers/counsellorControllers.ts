import { Request, Response, NextFunction } from "express";
import { AppError } from "../types";
import {
  submitCounsellorApplication,
  getApplicationStatus,
} from "../services/counsellorService";
import { findUserById } from "../services/userRepository";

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

// ─── POST /api/counsellor/apply ───────────────────────────────────────────────

export async function applyAsCounsellor(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    if (!req.user?.userId) {
      throw new AppError("Not authenticated.", 401, "UNAUTHENTICATED");
    }

    const user = await findUserById(req.user.userId);
    if (!user) {
      throw new AppError("User not found.", 404, "USER_NOT_FOUND");
    }

    // Already an approved counsellor — no need to reapply
    if (user.role === "counselor") {
      throw new AppError(
        "Your account is already an approved counsellor.",
        409,
        "ALREADY_COUNSELOR",
      );
    }

    const {
      tier,
      realName,
      email,
      institution,
      licenseNumber,
      specialisations,
      statement,
      documentUrl,
    } = req.body;

    if (!tier || !["volunteer", "professional"].includes(tier)) {
      throw new AppError(
        "Tier must be volunteer or professional.",
        400,
        "INVALID_TIER",
      );
    }
    if (!realName || realName.trim().length < 2) {
      throw new AppError("Real name is required.", 400, "MISSING_REAL_NAME");
    }
    if (!email || !email.includes("@")) {
      throw new AppError("A valid email is required.", 400, "INVALID_EMAIL");
    }
    if (!statement || statement.trim().length < 50) {
      throw new AppError(
        "Statement must be at least 50 characters.",
        400,
        "STATEMENT_TOO_SHORT",
      );
    }
    if (
      !specialisations ||
      !Array.isArray(specialisations) ||
      specialisations.length === 0
    ) {
      throw new AppError(
        "At least one specialisation is required.",
        400,
        "MISSING_SPECIALISATIONS",
      );
    }

    await submitCounsellorApplication({
      userId: req.user.userId,
      anonymousName: user.anonymous_name || "Counsellor",
      tier,
      realName: realName.trim(),
      email: email.trim().toLowerCase(),
      institution: institution?.trim(),
      licenseNumber: licenseNumber?.trim(),
      specialisations,
      statement: statement.trim(),
      documentUrl,
    });

    return sendSuccess(
      res,
      { status: "pending" },
      "Your application has been submitted and is under review. You will receive an email shortly.",
      201,
    );
  } catch (error) {
    next(error);
  }
}

// ─── GET /api/counsellor/status ───────────────────────────────────────────────

export async function getMyApplicationStatus(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    if (!req.user?.userId) {
      throw new AppError("Not authenticated.", 401, "UNAUTHENTICATED");
    }

    const application = await getApplicationStatus(req.user.userId);

    if (!application) {
      return sendSuccess(res, { status: "none" }, "No application found.");
    }

    return sendSuccess(res, application, "Application status retrieved.");
  } catch (error) {
    next(error);
  }
}

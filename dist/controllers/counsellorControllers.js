"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.applyAsCounsellor = applyAsCounsellor;
exports.getMyApplicationStatus = getMyApplicationStatus;
const types_1 = require("../types");
const counsellorService_1 = require("../services/counsellorService");
const userRepository_1 = require("../services/userRepository");
// ─── Helper ───────────────────────────────────────────────────────────────────
function sendSuccess(res, data, message = "Success", statusCode = 200) {
    return res
        .status(statusCode)
        .json({ success: true, data, message, statusCode });
}
// ─── POST /api/counsellor/apply ───────────────────────────────────────────────
async function applyAsCounsellor(req, res, next) {
    try {
        if (!req.user?.userId) {
            throw new types_1.AppError("Not authenticated.", 401, "UNAUTHENTICATED");
        }
        const user = await (0, userRepository_1.findUserById)(req.user.userId);
        if (!user) {
            throw new types_1.AppError("User not found.", 404, "USER_NOT_FOUND");
        }
        // Already an approved counsellor — no need to reapply
        if (user.role === "counselor") {
            throw new types_1.AppError("Your account is already an approved counsellor.", 409, "ALREADY_COUNSELOR");
        }
        const { tier, realName, email, institution, licenseNumber, specialisations, statement, documentUrl, } = req.body;
        if (!tier || !["volunteer", "professional"].includes(tier)) {
            throw new types_1.AppError("Tier must be volunteer or professional.", 400, "INVALID_TIER");
        }
        if (!realName || realName.trim().length < 2) {
            throw new types_1.AppError("Real name is required.", 400, "MISSING_REAL_NAME");
        }
        if (!email || !email.includes("@")) {
            throw new types_1.AppError("A valid email is required.", 400, "INVALID_EMAIL");
        }
        if (!statement || statement.trim().length < 50) {
            throw new types_1.AppError("Statement must be at least 50 characters.", 400, "STATEMENT_TOO_SHORT");
        }
        if (!specialisations ||
            !Array.isArray(specialisations) ||
            specialisations.length === 0) {
            throw new types_1.AppError("At least one specialisation is required.", 400, "MISSING_SPECIALISATIONS");
        }
        await (0, counsellorService_1.submitCounsellorApplication)({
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
        return sendSuccess(res, { status: "pending" }, "Your application has been submitted and is under review. You will receive an email shortly.", 201);
    }
    catch (error) {
        next(error);
    }
}
// ─── GET /api/counsellor/status ───────────────────────────────────────────────
async function getMyApplicationStatus(req, res, next) {
    try {
        if (!req.user?.userId) {
            throw new types_1.AppError("Not authenticated.", 401, "UNAUTHENTICATED");
        }
        const application = await (0, counsellorService_1.getApplicationStatus)(req.user.userId);
        if (!application) {
            return sendSuccess(res, { status: "none" }, "No application found.");
        }
        return sendSuccess(res, application, "Application status retrieved.");
    }
    catch (error) {
        next(error);
    }
}
//# sourceMappingURL=counsellorControllers.js.map
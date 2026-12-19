"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getResourcesHandler = getResourcesHandler;
exports.getResourceHandler = getResourceHandler;
exports.createResourceHandler = createResourceHandler;
exports.updateResourceHandler = updateResourceHandler;
exports.deleteResourceHandler = deleteResourceHandler;
exports.pinResourceHandler = pinResourceHandler;
exports.reactToResourceHandler = reactToResourceHandler;
exports.reportResourceHandler = reportResourceHandler;
exports.getResourceViewsHandler = getResourceViewsHandler;
const types_1 = require("../types");
const resourceService_1 = require("../services/resourceService");
function sendSuccess(res, data, message = "Success", statusCode = 200) {
    return res
        .status(statusCode)
        .json({ success: true, data, message, statusCode });
}
function requireUser(req) {
    if (!req.user?.userId)
        throw new types_1.AppError("Not authenticated.", 401, "UNAUTHENTICATED");
    return req.user;
}
// ─── GET /api/resources ───────────────────────────────────────────────────────
async function getResourcesHandler(req, res, next) {
    try {
        const user = requireUser(req);
        const result = await (0, resourceService_1.getResources)(user.userId, {
            category: req.query.category,
            search: req.query.search,
            page: req.query.page ? parseInt(req.query.page, 10) : 1,
            limit: req.query.limit ? parseInt(req.query.limit, 10) : 20,
        });
        sendSuccess(res, result);
    }
    catch (err) {
        next(err);
    }
}
// ─── GET /api/resources/:id ───────────────────────────────────────────────────
async function getResourceHandler(req, res, next) {
    try {
        const user = requireUser(req);
        const resource = await (0, resourceService_1.getResourceById)(req.params.id, user.userId);
        if (!resource)
            throw new types_1.AppError("Resource not found.", 404, "NOT_FOUND");
        sendSuccess(res, resource);
    }
    catch (err) {
        next(err);
    }
}
// ─── POST /api/resources — counsellor only ────────────────────────────────────
async function createResourceHandler(req, res, next) {
    try {
        const user = requireUser(req);
        if (user.role !== "counselor") {
            throw new types_1.AppError("Only counsellors can create resources.", 403, "FORBIDDEN");
        }
        const { title, content, excerpt, category, is_published } = req.body;
        if (!title || !content || !category) {
            throw new types_1.AppError("Title, content and category are required.", 400, "MISSING_FIELDS");
        }
        const resource = await (0, resourceService_1.createResource)(user.userId, {
            title,
            content,
            excerpt,
            category,
            is_published,
        });
        sendSuccess(res, resource, "Resource created.", 201);
    }
    catch (err) {
        next(err);
    }
}
// ─── PATCH /api/resources/:id — own counsellor only ──────────────────────────
async function updateResourceHandler(req, res, next) {
    try {
        const user = requireUser(req);
        if (user.role !== "counselor") {
            throw new types_1.AppError("Only counsellors can edit resources.", 403, "FORBIDDEN");
        }
        const resource = await (0, resourceService_1.updateResource)(req.params.id, user.userId, req.body);
        sendSuccess(res, resource, "Resource updated.");
    }
    catch (err) {
        next(err);
    }
}
// ─── DELETE /api/resources/:id — own counsellor only ─────────────────────────
async function deleteResourceHandler(req, res, next) {
    try {
        const user = requireUser(req);
        if (user.role !== "counselor") {
            throw new types_1.AppError("Only counsellors can delete resources.", 403, "FORBIDDEN");
        }
        await (0, resourceService_1.deleteResource)(req.params.id, user.userId);
        sendSuccess(res, null, "Resource deleted.");
    }
    catch (err) {
        next(err);
    }
}
// ─── PATCH /api/resources/:id/pin — own counsellor only ──────────────────────
async function pinResourceHandler(req, res, next) {
    try {
        const user = requireUser(req);
        if (user.role !== "counselor") {
            throw new types_1.AppError("Only counsellors can pin resources.", 403, "FORBIDDEN");
        }
        const result = await (0, resourceService_1.togglePinResource)(req.params.id, user.userId);
        sendSuccess(res, result, result.is_pinned ? "Resource pinned." : "Resource unpinned.");
    }
    catch (err) {
        next(err);
    }
}
// ─── POST /api/resources/:id/react — student + counsellor ────────────────────
async function reactToResourceHandler(req, res, next) {
    try {
        const user = requireUser(req);
        const { reaction } = req.body;
        if (!["like", "dislike"].includes(reaction)) {
            throw new types_1.AppError('Reaction must be "like" or "dislike".', 400, "INVALID_REACTION");
        }
        const result = await (0, resourceService_1.reactToResource)(req.params.id, user.userId, reaction);
        sendSuccess(res, result);
    }
    catch (err) {
        next(err);
    }
}
// ─── POST /api/resources/:id/report — student + counsellor ───────────────────
async function reportResourceHandler(req, res, next) {
    try {
        const user = requireUser(req);
        const { reason } = req.body;
        if (!reason)
            throw new types_1.AppError("Reason is required.", 400, "MISSING_REASON");
        await (0, resourceService_1.reportResource)(req.params.id, user.userId, reason);
        sendSuccess(res, null, "Resource reported.");
    }
    catch (err) {
        next(err);
    }
}
// ─── GET /api/resources/:id/views — own counsellor only ──────────────────────
async function getResourceViewsHandler(req, res, next) {
    try {
        const user = requireUser(req);
        if (user.role !== "counselor") {
            throw new types_1.AppError("Only counsellors can see resource views.", 403, "FORBIDDEN");
        }
        const result = await (0, resourceService_1.getResourceViewers)(req.params.id, user.userId);
        sendSuccess(res, result);
    }
    catch (err) {
        next(err);
    }
}
//# sourceMappingURL=resourceController.js.map
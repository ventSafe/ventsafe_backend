import { Request, Response, NextFunction } from "express";
import { AppError } from "../types";
import type { ResourceCategory } from "../types";
import {
  createResource,
  getResources,
  getResourceById,
  updateResource,
  deleteResource,
  togglePinResource,
  reactToResource,
  reportResource,
  getResourceViewers,
} from "../services/resourceService";

function sendSuccess<T>(
  res: Response,
  data: T,
  message = "Success",
  statusCode = 200,
) {
  return res
    .status(statusCode)
    .json({ success: true, data, message, statusCode });
}

function requireUser(req: Request) {
  if (!req.user?.userId)
    throw new AppError("Not authenticated.", 401, "UNAUTHENTICATED");
  return req.user;
}

// ─── GET /api/resources ───────────────────────────────────────────────────────

export async function getResourcesHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const result = await getResources(user.userId, {
      category: req.query.category as ResourceCategory | undefined,
      search: req.query.search as string | undefined,
      page: req.query.page ? parseInt(req.query.page as string, 10) : 1,
      limit: req.query.limit ? parseInt(req.query.limit as string, 10) : 20,
    });
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
}

// ─── GET /api/resources/:id ───────────────────────────────────────────────────

export async function getResourceHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const resource = await getResourceById(req.params.id, user.userId);
    if (!resource) throw new AppError("Resource not found.", 404, "NOT_FOUND");
    sendSuccess(res, resource);
  } catch (err) {
    next(err);
  }
}

// ─── POST /api/resources — counsellor only ────────────────────────────────────

export async function createResourceHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    if (user.role !== "counselor") {
      throw new AppError(
        "Only counsellors can create resources.",
        403,
        "FORBIDDEN",
      );
    }
    const { title, content, excerpt, category, is_published } = req.body as {
      title: string;
      content: string;
      excerpt?: string;
      category: ResourceCategory;
      is_published?: boolean;
    };
    if (!title || !content || !category) {
      throw new AppError(
        "Title, content and category are required.",
        400,
        "MISSING_FIELDS",
      );
    }
    const resource = await createResource(user.userId, {
      title,
      content,
      excerpt,
      category,
      is_published,
    });
    sendSuccess(res, resource, "Resource created.", 201);
  } catch (err) {
    next(err);
  }
}

// ─── PATCH /api/resources/:id — own counsellor only ──────────────────────────

export async function updateResourceHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    if (user.role !== "counselor") {
      throw new AppError(
        "Only counsellors can edit resources.",
        403,
        "FORBIDDEN",
      );
    }
    const resource = await updateResource(req.params.id, user.userId, req.body);
    sendSuccess(res, resource, "Resource updated.");
  } catch (err) {
    next(err);
  }
}

// ─── DELETE /api/resources/:id — own counsellor only ─────────────────────────

export async function deleteResourceHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    if (user.role !== "counselor") {
      throw new AppError(
        "Only counsellors can delete resources.",
        403,
        "FORBIDDEN",
      );
    }
    await deleteResource(req.params.id, user.userId);
    sendSuccess(res, null, "Resource deleted.");
  } catch (err) {
    next(err);
  }
}

// ─── PATCH /api/resources/:id/pin — own counsellor only ──────────────────────

export async function pinResourceHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    if (user.role !== "counselor") {
      throw new AppError(
        "Only counsellors can pin resources.",
        403,
        "FORBIDDEN",
      );
    }
    const result = await togglePinResource(req.params.id, user.userId);
    sendSuccess(
      res,
      result,
      result.is_pinned ? "Resource pinned." : "Resource unpinned.",
    );
  } catch (err) {
    next(err);
  }
}

// ─── POST /api/resources/:id/react — student + counsellor ────────────────────

export async function reactToResourceHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const { reaction } = req.body as { reaction: "like" | "dislike" };
    if (!["like", "dislike"].includes(reaction)) {
      throw new AppError(
        'Reaction must be "like" or "dislike".',
        400,
        "INVALID_REACTION",
      );
    }
    const result = await reactToResource(req.params.id, user.userId, reaction);
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
}

// ─── POST /api/resources/:id/report — student + counsellor ───────────────────

export async function reportResourceHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const { reason } = req.body as { reason: string };
    if (!reason)
      throw new AppError("Reason is required.", 400, "MISSING_REASON");
    await reportResource(req.params.id, user.userId, reason);
    sendSuccess(res, null, "Resource reported.");
  } catch (err) {
    next(err);
  }
}

// ─── GET /api/resources/:id/views — own counsellor only ──────────────────────

export async function getResourceViewsHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    if (user.role !== "counselor") {
      throw new AppError(
        "Only counsellors can see resource views.",
        403,
        "FORBIDDEN",
      );
    }
    const result = await getResourceViewers(req.params.id, user.userId);
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
}

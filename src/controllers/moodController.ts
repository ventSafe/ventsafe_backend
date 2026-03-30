// ─── src/controllers/moodController.ts ───────────────────────────────────────
import { Request, Response, NextFunction } from "express";
import { AppError } from "../types";
import type { CreateMoodPayload } from "../types";
import {
  saveMoodEntry,
  getLatestMood,
  getMoodHistory,
} from "../services/moodService";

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

export async function saveMoodHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const { mood, intensity_score, notes } = req.body as CreateMoodPayload;
    if (!mood) throw new AppError("Mood is required.", 400, "MISSING_MOOD");
    if (intensity_score === undefined)
      throw new AppError(
        "Intensity score is required.",
        400,
        "MISSING_INTENSITY",
      );
    const entry = await saveMoodEntry(user.userId, {
      mood,
      intensity_score,
      notes,
    });
    sendSuccess(res, entry, "Mood saved.", 201);
  } catch (err) {
    next(err);
  }
}

export async function getLatestMoodHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const entry = await getLatestMood(user.userId);
    sendSuccess(res, { mood: entry });
  } catch (err) {
    next(err);
  }
}

export async function getMoodHistoryHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const days = req.query.days ? parseInt(req.query.days as string, 10) : 14;
    const history = await getMoodHistory(user.userId, days);
    sendSuccess(res, { history, total: history.length });
  } catch (err) {
    next(err);
  }
}

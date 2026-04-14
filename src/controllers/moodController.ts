// ─── src/controllers/moodController.ts ───────────────────────────────────────
import { Request, Response, NextFunction } from "express";
import { AppError } from "../types";
import type { CreateMoodPayload } from "../types";
import {
  saveMoodEntry,
  getLatestMood,
  getMoodHistory,
} from "../services/moodService";
import { query } from '../config/database';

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



export async function getStudentMoodsHandler(
  req: Request, res: Response, next: NextFunction,
): Promise<void> {
  try {
    if (!req.user?.userId) {
      throw new AppError('Not authenticated.', 401, 'UNAUTHENTICATED');
    }
    if (req.user.role !== 'counselor') {
      throw new AppError('Only counsellors can view student moods.', 403, 'FORBIDDEN');
    }

    // Return the most recent mood entry per student (not per entry)
    // Shows: anonymous name + mood + when
    // Does NOT reveal user IDs, post content, or any identifying info
    const rows = await query<{
      anonymous_name: string;
      mood: string;
      intensity_score: number;
      created_at: Date;
    }>(
      `SELECT DISTINCT ON (me.user_id)
         u.anonymous_name,
         me.mood,
         me.intensity_score,
         me.created_at
       FROM mood_entries me
       JOIN users u ON u.id = me.user_id
       WHERE u.role = 'student'
         AND u.is_active = TRUE
         AND me.created_at >= NOW() - INTERVAL '24 hours'
       ORDER BY me.user_id, me.created_at DESC
       LIMIT 20`,
      [],
    );

    const moods = rows.map((r) => ({
      anonymousName: r.anonymous_name,
      mood: r.mood,
      intensityScore: r.intensity_score,
      createdAt: new Date(r.created_at).toISOString(),
    }));

    res.status(200).json({ success: true, data: { moods, total: moods.length } });
  } catch (err) {
    next(err);
  }
}

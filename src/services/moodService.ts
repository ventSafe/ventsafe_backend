import { query, queryOne } from '../config/database';
import { AppError } from '../types';
import type { CreateMoodPayload, MoodEntryView, MoodValue } from '../types';

const VALID_MOODS: MoodValue[] = ['very-bad', 'bad', 'neutral', 'good', 'very-good'];

export async function saveMoodEntry(
  userId: string,
  payload: CreateMoodPayload,
): Promise<MoodEntryView> {
  const { mood, intensity_score, notes } = payload;

  if (!VALID_MOODS.includes(mood)) {
    throw new AppError('Invalid mood value.', 400, 'INVALID_MOOD');
  }
  if (intensity_score < 0 || intensity_score > 10) {
    throw new AppError('Intensity score must be between 0 and 10.', 400, 'INVALID_INTENSITY');
  }

  const rows = await query<MoodEntryView>(
    `INSERT INTO mood_entries (user_id, mood, intensity_score, notes)
     VALUES ($1, $2, $3, $4)
     RETURNING id, mood, intensity_score, notes, created_at`,
    [userId, mood, intensity_score, notes ?? null],
  );

  return { ...rows[0], created_at: new Date(rows[0].created_at).toISOString() };
}

export async function getLatestMood(userId: string): Promise<MoodEntryView | null> {
  const row = await queryOne<MoodEntryView>(
    `SELECT id, mood, intensity_score, notes, created_at
     FROM mood_entries
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT 1`,
    [userId],
  );
  if (!row) return null;
  return { ...row, created_at: new Date(row.created_at).toISOString() };
}

export async function getMoodHistory(
  userId: string,
  days = 14,
): Promise<MoodEntryView[]> {
  const safeDays = Math.min(Math.max(Number.isFinite(days) ? Math.trunc(days) : 14, 1), 365);
  const rows = await query<MoodEntryView>(
    `SELECT id, mood, intensity_score, notes, created_at
     FROM mood_entries
     WHERE user_id = $1
       AND created_at >= NOW() - make_interval(days => $2)
     ORDER BY created_at ASC`,
    [userId, safeDays],
  );
  return rows.map((r) => ({ ...r, created_at: new Date(r.created_at).toISOString() }));
}
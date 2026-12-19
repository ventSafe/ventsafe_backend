"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.saveMoodEntry = saveMoodEntry;
exports.getLatestMood = getLatestMood;
exports.getMoodHistory = getMoodHistory;
const database_1 = require("../config/database");
const types_1 = require("../types");
const VALID_MOODS = ['very-bad', 'bad', 'neutral', 'good', 'very-good'];
async function saveMoodEntry(userId, payload) {
    const { mood, intensity_score, notes } = payload;
    if (!VALID_MOODS.includes(mood)) {
        throw new types_1.AppError('Invalid mood value.', 400, 'INVALID_MOOD');
    }
    if (intensity_score < 0 || intensity_score > 10) {
        throw new types_1.AppError('Intensity score must be between 0 and 10.', 400, 'INVALID_INTENSITY');
    }
    const rows = await (0, database_1.query)(`INSERT INTO mood_entries (user_id, mood, intensity_score, notes)
     VALUES ($1, $2, $3, $4)
     RETURNING id, mood, intensity_score, notes, created_at`, [userId, mood, intensity_score, notes ?? null]);
    return { ...rows[0], created_at: new Date(rows[0].created_at).toISOString() };
}
async function getLatestMood(userId) {
    const row = await (0, database_1.queryOne)(`SELECT id, mood, intensity_score, notes, created_at
     FROM mood_entries
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT 1`, [userId]);
    if (!row)
        return null;
    return { ...row, created_at: new Date(row.created_at).toISOString() };
}
async function getMoodHistory(userId, days = 14) {
    const safeDays = Math.min(Math.max(Number.isFinite(days) ? Math.trunc(days) : 14, 1), 365);
    const rows = await (0, database_1.query)(`SELECT id, mood, intensity_score, notes, created_at
     FROM mood_entries
     WHERE user_id = $1
       AND created_at >= NOW() - make_interval(days => $2)
     ORDER BY created_at ASC`, [userId, safeDays]);
    return rows.map((r) => ({ ...r, created_at: new Date(r.created_at).toISOString() }));
}
//# sourceMappingURL=moodService.js.map
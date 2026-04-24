"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.saveMoodHandler = saveMoodHandler;
exports.getLatestMoodHandler = getLatestMoodHandler;
exports.getMoodHistoryHandler = getMoodHistoryHandler;
exports.getStudentMoodsHandler = getStudentMoodsHandler;
const types_1 = require("../types");
const moodService_1 = require("../services/moodService");
const database_1 = require("../config/database");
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
async function saveMoodHandler(req, res, next) {
    try {
        const user = requireUser(req);
        const { mood, intensity_score, notes } = req.body;
        if (!mood)
            throw new types_1.AppError("Mood is required.", 400, "MISSING_MOOD");
        if (intensity_score === undefined)
            throw new types_1.AppError("Intensity score is required.", 400, "MISSING_INTENSITY");
        const entry = await (0, moodService_1.saveMoodEntry)(user.userId, {
            mood,
            intensity_score,
            notes,
        });
        sendSuccess(res, entry, "Mood saved.", 201);
    }
    catch (err) {
        next(err);
    }
}
async function getLatestMoodHandler(req, res, next) {
    try {
        const user = requireUser(req);
        const entry = await (0, moodService_1.getLatestMood)(user.userId);
        sendSuccess(res, { mood: entry });
    }
    catch (err) {
        next(err);
    }
}
async function getMoodHistoryHandler(req, res, next) {
    try {
        const user = requireUser(req);
        const days = req.query.days ? parseInt(req.query.days, 10) : 14;
        const history = await (0, moodService_1.getMoodHistory)(user.userId, days);
        sendSuccess(res, { history, total: history.length });
    }
    catch (err) {
        next(err);
    }
}
async function getStudentMoodsHandler(req, res, next) {
    try {
        if (!req.user?.userId) {
            throw new types_1.AppError('Not authenticated.', 401, 'UNAUTHENTICATED');
        }
        if (req.user.role !== 'counselor') {
            throw new types_1.AppError('Only counsellors can view student moods.', 403, 'FORBIDDEN');
        }
        // Return the most recent mood entry per student (not per entry)
        // Shows: anonymous name + mood + when
        // Does NOT reveal user IDs, post content, or any identifying info
        const rows = await (0, database_1.query)(`SELECT DISTINCT ON (me.user_id)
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
       LIMIT 20`, []);
        const moods = rows.map((r) => ({
            anonymousName: r.anonymous_name,
            mood: r.mood,
            intensityScore: r.intensity_score,
            createdAt: new Date(r.created_at).toISOString(),
        }));
        res.status(200).json({ success: true, data: { moods, total: moods.length } });
    }
    catch (err) {
        next(err);
    }
}
//# sourceMappingURL=moodController.js.map
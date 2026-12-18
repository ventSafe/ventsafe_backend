"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createPostHandler = createPostHandler;
exports.getFeedHandler = getFeedHandler;
exports.getPostByIdHandler = getPostByIdHandler;
exports.reactToPostHandler = reactToPostHandler;
exports.repostHandler = repostHandler;
exports.reportPostHandler = reportPostHandler;
exports.deletePostHandler = deletePostHandler;
exports.getCommentsHandler = getCommentsHandler;
exports.createCommentHandler = createCommentHandler;
exports.likeCommentHandler = likeCommentHandler;
exports.reportCommentHandler = reportCommentHandler;
exports.getOnlineCounsellorsHandler = getOnlineCounsellorsHandler;
exports.followCounsellorHandler = followCounsellorHandler;
exports.getActiveStudentsHandler = getActiveStudentsHandler;
exports.editPostHandler = editPostHandler;
exports.editCommentHandler = editCommentHandler;
exports.deleteCommentHandler = deleteCommentHandler;
exports.getPostLikersHandler = getPostLikersHandler;
exports.getPostRepostersHandler = getPostRepostersHandler;
exports.getFollowingHandler = getFollowingHandler;
exports.getFollowerInsightsHandler = getFollowerInsightsHandler;
exports.getFollowerListHandler = getFollowerListHandler;
const types_1 = require("../types");
const postService_1 = require("../services/postService");
const logger_1 = __importDefault(require("../utils/logger"));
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
// ─── POST /api/posts ──────────────────────────────────────────────────────────
async function createPostHandler(req, res, next) {
    try {
        const user = requireUser(req);
        const post = await (0, postService_1.createPost)(user.userId, req.body);
        sendSuccess(res, post, "Post created.", 201);
    }
    catch (err) {
        next(err);
    }
}
// ─── GET /api/posts ───────────────────────────────────────────────────────────
async function getFeedHandler(req, res, next) {
    try {
        const user = requireUser(req);
        const params = {
            page: req.query.page ? parseInt(req.query.page, 10) : 1,
            limit: req.query.limit ? parseInt(req.query.limit, 10) : 20,
            category: req.query.category,
            author_id: req.query.author_id,
        };
        const result = await (0, postService_1.getFeed)(user.userId, user.role, params);
        sendSuccess(res, result);
    }
    catch (err) {
        next(err);
    }
}
// ─── GET /api/posts/:id ───────────────────────────────────────────────────────
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function getPostByIdHandler(req, res, next) {
    try {
        const user = requireUser(req);
        if (!UUID_REGEX.test(req.params.id)) {
            throw new types_1.AppError("Invalid post ID.", 400, "INVALID_POST_ID");
        }
        const post = await (0, postService_1.getPostById)(req.params.id, user.userId, user.role);
        sendSuccess(res, { post });
    }
    catch (err) {
        next(err);
    }
}
// ─── POST /api/posts/:id/react ────────────────────────────────────────────────
// Body: { reaction: 'like' | 'dislike' }
// - 'like'    → like the post (if already liked = unlike / toggle off)
// - 'dislike' → dislike the post (if already disliked = undislike / toggle off)
// Like and dislike are mutually exclusive: liking removes an existing dislike.
async function reactToPostHandler(req, res, next) {
    try {
        const user = requireUser(req);
        const { reaction } = req.body;
        if (!["like", "dislike"].includes(reaction)) {
            throw new types_1.AppError('Reaction must be "like" or "dislike".', 400, "INVALID_REACTION");
        }
        const result = await (0, postService_1.reactToPost)(req.params.id, user.userId, reaction);
        sendSuccess(res, result);
    }
    catch (err) {
        next(err);
    }
}
// ─── POST /api/posts/:id/repost ───────────────────────────────────────────────
// Toggle: first call = repost, second call = un-repost.
async function repostHandler(req, res, next) {
    try {
        const user = requireUser(req);
        const result = await (0, postService_1.toggleRepost)(req.params.id, user.userId);
        sendSuccess(res, result, result.reposted ? "Reposted." : "Repost removed.");
    }
    catch (err) {
        next(err);
    }
}
// ─── POST /api/posts/:id/report ───────────────────────────────────────────────
async function reportPostHandler(req, res, next) {
    try {
        const user = requireUser(req);
        const { reason } = req.body;
        if (!reason)
            throw new types_1.AppError("Reason is required.", 400, "MISSING_REASON");
        await (0, postService_1.reportPost)(req.params.id, user.userId, reason);
        sendSuccess(res, null, "Post reported.");
    }
    catch (err) {
        next(err);
    }
}
// ─── DELETE /api/posts/:id ────────────────────────────────────────────────────
async function deletePostHandler(req, res, next) {
    try {
        const user = requireUser(req);
        await (0, postService_1.deletePost)(req.params.id, user.userId);
        sendSuccess(res, null, "Post deleted.");
    }
    catch (err) {
        next(err);
    }
}
// ─── GET /api/posts/:id/comments ─────────────────────────────────────────────
async function getCommentsHandler(req, res, next) {
    try {
        const user = requireUser(req);
        const comments = await (0, postService_1.getComments)(req.params.id, user.userId);
        sendSuccess(res, { comments, total: comments.length });
    }
    catch (err) {
        next(err);
    }
}
// ─── POST /api/posts/:id/comments ────────────────────────────────────────────
async function createCommentHandler(req, res, next) {
    try {
        const user = requireUser(req);
        const { content, parentId } = req.body;
        if (!content)
            throw new types_1.AppError("Content is required.", 400, "MISSING_CONTENT");
        const comment = await (0, postService_1.createComment)(user.userId, user.role, {
            postId: req.params.id,
            content,
            parentId,
        });
        sendSuccess(res, comment, "Comment added.", 201);
    }
    catch (err) {
        next(err);
    }
}
// ─── POST /api/posts/:postId/comments/:commentId/like ────────────────────────
async function likeCommentHandler(req, res, next) {
    try {
        const user = requireUser(req);
        const result = await (0, postService_1.toggleCommentLike)(req.params.commentId, user.userId);
        sendSuccess(res, result, result.liked ? "Comment liked." : "Like removed.");
    }
    catch (err) {
        next(err);
    }
}
// ─── POST /api/posts/:postId/comments/:commentId/report ──────────────────────
async function reportCommentHandler(req, res, next) {
    try {
        const user = requireUser(req);
        const { reason } = req.body;
        if (!reason)
            throw new types_1.AppError("Reason is required.", 400, "MISSING_REASON");
        await (0, postService_1.reportComment)(req.params.commentId, user.userId, reason);
        sendSuccess(res, null, "Comment reported.");
    }
    catch (err) {
        next(err);
    }
}
// ─── GET /api/counsellors/online ─────────────────────────────────────────────
async function getOnlineCounsellorsHandler(req, res, next) {
    try {
        const user = requireUser(req);
        const counsellors = await (0, postService_1.getOnlineCounsellors)(user.userId);
        sendSuccess(res, { counsellors });
    }
    catch (err) {
        next(err);
    }
}
// ─── POST /api/counsellors/:id/follow ────────────────────────────────────────
// Students follow counsellors. The "Follow / Following" button on the
// counsellor strip in vent-space calls this endpoint.
// Note: per the design screenshots, the button in the top-right of a post card
// that says "Vent" is a TYPE badge (identifies the post as a vent), NOT a
// follow button. The follow button is only on the counsellor avatar strip.
async function followCounsellorHandler(req, res, next) {
    try {
        const user = requireUser(req);
        const result = await (0, postService_1.toggleFollow)(user.userId, req.params.id, user.role);
        sendSuccess(res, result, result.following ? "Now following." : "Unfollowed.");
    }
    catch (err) {
        next(err);
    }
}
async function getActiveStudentsHandler(req, res, next) {
    try {
        if (!req.user?.userId)
            throw new types_1.AppError("Not authenticated.", 401, "UNAUTHENTICATED");
        if (req.user.role !== "counselor") {
            throw new types_1.AppError("Only counsellors can view active students.", 403, "FORBIDDEN");
        }
        const { getActiveStudents } = await Promise.resolve().then(() => __importStar(require("../services/postService")));
        const students = await getActiveStudents(10);
        res.status(200).json({ success: true, data: { students } });
    }
    catch (err) {
        next(err);
    }
}
async function editPostHandler(req, res, next) {
    try {
        const user = requireUser(req);
        const { content } = req.body;
        if (!content)
            throw new types_1.AppError("Content is required.", 400, "MISSING_CONTENT");
        const updated = await (0, postService_1.editPost)(req.params.id, user.userId, content);
        sendSuccess(res, updated, "Post updated.");
    }
    catch (err) {
        next(err);
    }
}
async function editCommentHandler(req, res, next) {
    try {
        const user = requireUser(req);
        const { content } = req.body;
        if (!content)
            throw new types_1.AppError("Content is required.", 400, "MISSING_CONTENT");
        const updated = await (0, postService_1.editComment)(req.params.commentId, user.userId, content);
        sendSuccess(res, updated, "Comment updated.");
    }
    catch (err) {
        next(err);
    }
}
async function deleteCommentHandler(req, res, next) {
    try {
        const user = requireUser(req);
        await (0, postService_1.deleteComment)(req.params.commentId, user.userId);
        sendSuccess(res, null, "Comment deleted.");
    }
    catch (err) {
        next(err);
    }
}
async function getPostLikersHandler(req, res, next) {
    try {
        const user = requireUser(req);
        const likers = await (0, postService_1.getPostLikers)(req.params.id, user.userId);
        sendSuccess(res, { likers });
    }
    catch (err) {
        next(err);
    }
}
async function getPostRepostersHandler(req, res, next) {
    try {
        const user = requireUser(req);
        const reposters = await (0, postService_1.getPostReposters)(req.params.id, user.userId);
        sendSuccess(res, { reposters });
    }
    catch (err) {
        next(err);
    }
}
// ─── GET /api/counsellors/following ──────────────────────────────────────────
// Returns counsellors the logged-in student follows, with tier badge & public key
async function getFollowingHandler(req, res, next) {
    try {
        const user = requireUser(req);
        const { query } = await Promise.resolve().then(() => __importStar(require("../config/database")));
        const rows = await query(`SELECT u.id, u.anonymous_name, cv.tier, u.public_key,
              (u.is_online AND u.last_seen >= NOW() - INTERVAL '5 minutes') AS is_online
       FROM follows f
       JOIN users u ON u.id = f.following_id
       LEFT JOIN counsellor_verifications cv ON cv.user_id = u.id AND cv.status = 'approved'
       WHERE f.follower_id = $1 AND u.role = 'counselor' AND u.is_active = TRUE
       ORDER BY u.anonymous_name ASC`, [user.userId]);
        sendSuccess(res, { counsellors: rows });
    }
    catch (err) {
        next(err);
    }
}
// ─── GET /api/counsellors/followers ──────────────────────────────────────────
// Returns follower insights for the logged-in counsellor
async function getFollowerInsightsHandler(req, res, next) {
    try {
        const user = requireUser(req);
        const { query: dbQuery } = await Promise.resolve().then(() => __importStar(require("../config/database")));
        const rows = await dbQuery(`SELECT
         COUNT(*)::text AS total_followers,
         SUM(CASE WHEN u.is_online AND u.last_seen >= NOW() - INTERVAL '5 minutes' THEN 1 ELSE 0 END)::text AS online_followers
       FROM follows f
       JOIN users u ON u.id = f.follower_id
       WHERE f.following_id = $1`, [user.userId]);
        sendSuccess(res, {
            total_followers: parseInt(rows[0]?.total_followers ?? "0", 10),
            online_followers: parseInt(rows[0]?.online_followers ?? "0", 10),
        });
    }
    catch (err) {
        next(err);
    }
}
// ─── GET /api/counsellors/followers/list ─────────────────────────────────────
// Returns the actual list of followers for the counsellor sidebar
async function getFollowerListHandler(req, res, next) {
    try {
        const user = requireUser(req);
        const { query: dbQuery } = await Promise.resolve().then(() => __importStar(require("../config/database")));
        const rows = await dbQuery(`SELECT u.id, u.anonymous_name, u.public_key,
              (u.is_online AND u.last_seen >= NOW() - INTERVAL '5 minutes') AS is_online
       FROM follows f
       JOIN users u ON u.id = f.follower_id
       WHERE f.following_id = $1 AND u.is_active = TRUE
       ORDER BY u.anonymous_name ASC`, [user.userId]);
        sendSuccess(res, { followers: rows });
    }
    catch (err) {
        next(err);
    }
}
logger_1.default.info("Post controller loaded");
//# sourceMappingURL=postController.js.map
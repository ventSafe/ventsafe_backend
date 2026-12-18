import { Request, Response, NextFunction } from "express";
import { AppError } from "../types";
import type { PostCategory, FeedQueryParams } from "../types";
import {
  createPost,
  getFeed,
  getPostById,
  reactToPost,
  toggleRepost,
  reportPost,
  deletePost,
  getComments,
  createComment,
  toggleCommentLike,
  reportComment,
  getOnlineCounsellors,
  toggleFollow,
  editPost,
  editComment,
  deleteComment,
  getPostLikers,
  getPostReposters,
} from "../services/postService";
import logger from "../utils/logger";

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

// ─── POST /api/posts ──────────────────────────────────────────────────────────

export async function createPostHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const post = await createPost(user.userId, req.body);
    sendSuccess(res, post, "Post created.", 201);
  } catch (err) {
    next(err);
  }
}

// ─── GET /api/posts ───────────────────────────────────────────────────────────

export async function getFeedHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const params: FeedQueryParams = {
      page: req.query.page ? parseInt(req.query.page as string, 10) : 1,
      limit: req.query.limit ? parseInt(req.query.limit as string, 10) : 20,
      category: req.query.category as PostCategory | undefined,
      author_id: req.query.author_id as string | undefined,
    };
    const result = await getFeed(user.userId, user.role, params);
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
}

// ─── GET /api/posts/:id ───────────────────────────────────────────────────────

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getPostByIdHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    if (!UUID_REGEX.test(req.params.id)) {
      throw new AppError("Invalid post ID.", 400, "INVALID_POST_ID");
    }
    const post = await getPostById(req.params.id, user.userId, user.role);
    sendSuccess(res, { post });
  } catch (err) {
    next(err);
  }
}

// ─── POST /api/posts/:id/react ────────────────────────────────────────────────
// Body: { reaction: 'like' | 'dislike' }
// - 'like'    → like the post (if already liked = unlike / toggle off)
// - 'dislike' → dislike the post (if already disliked = undislike / toggle off)
// Like and dislike are mutually exclusive: liking removes an existing dislike.

export async function reactToPostHandler(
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
    const result = await reactToPost(req.params.id, user.userId, reaction);
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
}

// ─── POST /api/posts/:id/repost ───────────────────────────────────────────────
// Toggle: first call = repost, second call = un-repost.

export async function repostHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const result = await toggleRepost(req.params.id, user.userId);
    sendSuccess(res, result, result.reposted ? "Reposted." : "Repost removed.");
  } catch (err) {
    next(err);
  }
}

// ─── POST /api/posts/:id/report ───────────────────────────────────────────────

export async function reportPostHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const { reason } = req.body as { reason: string };
    if (!reason)
      throw new AppError("Reason is required.", 400, "MISSING_REASON");
    await reportPost(req.params.id, user.userId, reason);
    sendSuccess(res, null, "Post reported.");
  } catch (err) {
    next(err);
  }
}

// ─── DELETE /api/posts/:id ────────────────────────────────────────────────────

export async function deletePostHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    await deletePost(req.params.id, user.userId);
    sendSuccess(res, null, "Post deleted.");
  } catch (err) {
    next(err);
  }
}

// ─── GET /api/posts/:id/comments ─────────────────────────────────────────────

export async function getCommentsHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const comments = await getComments(req.params.id, user.userId);
    sendSuccess(res, { comments, total: comments.length });
  } catch (err) {
    next(err);
  }
}

// ─── POST /api/posts/:id/comments ────────────────────────────────────────────

export async function createCommentHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const { content, parentId } = req.body as {
      content: string;
      parentId: string | undefined;
    };
    if (!content)
      throw new AppError("Content is required.", 400, "MISSING_CONTENT");
    const comment = await createComment(user.userId, user.role, {
      postId: req.params.id,
      content,
      parentId,
    });
    sendSuccess(res, comment, "Comment added.", 201);
  } catch (err) {
    next(err);
  }
}

// ─── POST /api/posts/:postId/comments/:commentId/like ────────────────────────

export async function likeCommentHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const result = await toggleCommentLike(req.params.commentId, user.userId);
    sendSuccess(res, result, result.liked ? "Comment liked." : "Like removed.");
  } catch (err) {
    next(err);
  }
}

// ─── POST /api/posts/:postId/comments/:commentId/report ──────────────────────

export async function reportCommentHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const { reason } = req.body as { reason: string };
    if (!reason)
      throw new AppError("Reason is required.", 400, "MISSING_REASON");
    await reportComment(req.params.commentId, user.userId, reason);
    sendSuccess(res, null, "Comment reported.");
  } catch (err) {
    next(err);
  }
}

// ─── GET /api/counsellors/online ─────────────────────────────────────────────

export async function getOnlineCounsellorsHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const counsellors = await getOnlineCounsellors(user.userId);
    sendSuccess(res, { counsellors });
  } catch (err) {
    next(err);
  }
}

// ─── POST /api/counsellors/:id/follow ────────────────────────────────────────
// Students follow counsellors. The "Follow / Following" button on the
// counsellor strip in vent-space calls this endpoint.
// Note: per the design screenshots, the button in the top-right of a post card
// that says "Vent" is a TYPE badge (identifies the post as a vent), NOT a
// follow button. The follow button is only on the counsellor avatar strip.

export async function followCounsellorHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const result = await toggleFollow(user.userId, req.params.id, user.role);
    sendSuccess(
      res,
      result,
      result.following ? "Now following." : "Unfollowed.",
    );
  } catch (err) {
    next(err);
  }
}

export async function getActiveStudentsHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user?.userId)
      throw new AppError("Not authenticated.", 401, "UNAUTHENTICATED");
    if (req.user.role !== "counselor") {
      throw new AppError(
        "Only counsellors can view active students.",
        403,
        "FORBIDDEN",
      );
    }
    const { getActiveStudents } = await import("../services/postService");
    const students = await getActiveStudents(10);
    res.status(200).json({ success: true, data: { students } });
  } catch (err) {
    next(err);
  }
}

export async function editPostHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const { content } = req.body;
    if (!content)
      throw new AppError("Content is required.", 400, "MISSING_CONTENT");
    const updated = await editPost(req.params.id, user.userId, content);
    sendSuccess(res, updated, "Post updated.");
  } catch (err) {
    next(err);
  }
}

export async function editCommentHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const { content } = req.body;
    if (!content)
      throw new AppError("Content is required.", 400, "MISSING_CONTENT");
    const updated = await editComment(
      req.params.commentId,
      user.userId,
      content,
    );
    sendSuccess(res, updated, "Comment updated.");
  } catch (err) {
    next(err);
  }
}

export async function deleteCommentHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    await deleteComment(req.params.commentId, user.userId);
    sendSuccess(res, null, "Comment deleted.");
  } catch (err) {
    next(err);
  }
}

export async function getPostLikersHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const likers = await getPostLikers(req.params.id, user.userId);
    sendSuccess(res, { likers });
  } catch (err) {
    next(err);
  }
}

export async function getPostRepostersHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const reposters = await getPostReposters(req.params.id, user.userId);
    sendSuccess(res, { reposters });
  } catch (err) {
    next(err);
  }
}

// ─── GET /api/counsellors/following ──────────────────────────────────────────
// Returns counsellors the logged-in student follows, with tier badge & public key

export async function getFollowingHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const { query } = await import("../config/database");
    const rows = await query<{
      id: string;
      anonymous_name: string;
      tier: string | null;
      public_key: string;
      is_online: boolean;
    }>(
      `SELECT u.id, u.anonymous_name, cv.tier, u.public_key,
              (u.is_online AND u.last_seen >= NOW() - INTERVAL '5 minutes') AS is_online
       FROM follows f
       JOIN users u ON u.id = f.following_id
       LEFT JOIN counsellor_verifications cv ON cv.user_id = u.id AND cv.status = 'approved'
       WHERE f.follower_id = $1 AND u.role = 'counselor' AND u.is_active = TRUE
       ORDER BY u.anonymous_name ASC`,
      [user.userId],
    );
    sendSuccess(res, { counsellors: rows });
  } catch (err) {
    next(err);
  }
}

// ─── GET /api/counsellors/followers ──────────────────────────────────────────
// Returns follower insights for the logged-in counsellor

export async function getFollowerInsightsHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const { query: dbQuery } = await import("../config/database");
    const rows = await dbQuery<{
      total_followers: string;
      online_followers: string;
    }>(
      `SELECT
         COUNT(*)::text AS total_followers,
         SUM(CASE WHEN u.is_online AND u.last_seen >= NOW() - INTERVAL '5 minutes' THEN 1 ELSE 0 END)::text AS online_followers
       FROM follows f
       JOIN users u ON u.id = f.follower_id
       WHERE f.following_id = $1`,
      [user.userId],
    );
    sendSuccess(res, {
      total_followers: parseInt(rows[0]?.total_followers ?? "0", 10),
      online_followers: parseInt(rows[0]?.online_followers ?? "0", 10),
    });
  } catch (err) {
    next(err);
  }
}

// ─── GET /api/counsellors/followers/list ─────────────────────────────────────
// Returns the actual list of followers for the counsellor sidebar

export async function getFollowerListHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = requireUser(req);
    const { query: dbQuery } = await import("../config/database");
    const rows = await dbQuery<{
      id: string;
      anonymous_name: string;
      is_online: boolean;
      public_key: string;
    }>(
      `SELECT u.id, u.anonymous_name, u.public_key,
              (u.is_online AND u.last_seen >= NOW() - INTERVAL '5 minutes') AS is_online
       FROM follows f
       JOIN users u ON u.id = f.follower_id
       WHERE f.following_id = $1 AND u.is_active = TRUE
       ORDER BY u.anonymous_name ASC`,
      [user.userId],
    );
    sendSuccess(res, { followers: rows });
  } catch (err) {
    next(err);
  }
}

logger.info("Post controller loaded");

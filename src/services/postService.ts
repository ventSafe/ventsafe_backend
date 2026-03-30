import { query, queryOne } from "../config/database";
import { AppError } from "../types";
import type {
  Post,
  PostView,
  CreatePostPayload,
  PostPrivacy,
  PostCategory,
  CommentView,
  CreateCommentPayload,
  FeedQueryParams,
  CounsellorPublicProfile,
} from "../types";
import logger from "../utils/logger";

// ─── Types ────────────────────────────────────────────────────────────────────

export type PostReaction = "like" | "dislike" | null;

export interface PostReactionResult {
  reaction: PostReaction; // what the viewer's reaction is NOW (null = removed)
  likes_count: number;
  dislikes_count: number;
}

export interface RepostResult {
  reposted: boolean;
  reposts_count: number;
}

export interface CommentLikeResult {
  liked: boolean;
  likes_count: number;
}

// ─── Privacy filter helper ────────────────────────────────────────────────────
// Returns a SQL WHERE fragment that correctly filters posts by privacy level
// for the given viewer.
//
// Privacy rules (from flow diagram):
//   'public'                → everyone sees it
//   'all_counsellors'       → only counsellors + the author
//   'following_counsellors' → only counsellors that the AUTHOR is following + the author
//   'private'               → only the author
function buildPrivacyFilter(viewerUserId: string, viewerRole: string): string {
  const safeId = viewerUserId.replace(/[^a-zA-Z0-9-]/g, ""); // prevent injection

  if (viewerRole === "counselor") {
    // Counsellors can see:
    //   - public posts
    //   - all_counsellors posts
    //   - following_counsellors posts where the author follows this counsellor
    //   - their own posts (any privacy)
    return `(
      p.privacy = 'public'
      OR p.privacy = 'all_counsellors'
      OR p.user_id = '${safeId}'
      OR (
        p.privacy = 'following_counsellors'
        AND EXISTS (
          SELECT 1 FROM follows f
          WHERE f.follower_id = p.user_id
            AND f.following_id = '${safeId}'
        )
      )
    )`;
  }

  // Students see: public posts + their own posts
  return `(p.privacy = 'public' OR p.user_id = '${safeId}')`;
}

// ─── Create Post ──────────────────────────────────────────────────────────────

export async function createPost(
  userId: string,
  payload: CreatePostPayload,
): Promise<Post> {
  const { content, category, privacy, intensity_level = 0 } = payload;

  if (!content || content.trim().length < 1) {
    throw new AppError("Post content cannot be empty.", 400, "EMPTY_CONTENT");
  }

  const validCategories: PostCategory[] = [
    "general",
    "academic_pressure",
    "financial_stress",
    "relationships",
    "family_issues",
    "health_concerns",
    "career_anxiety",
    "loneliness",
  ];
  if (!validCategories.includes(category)) {
    throw new AppError("Invalid category.", 400, "INVALID_CATEGORY");
  }

  const validPrivacy: PostPrivacy[] = [
    "private",
    "following_counsellors",
    "all_counsellors",
    "public",
  ];
  if (!validPrivacy.includes(privacy)) {
    throw new AppError("Invalid privacy setting.", 400, "INVALID_PRIVACY");
  }

  const rows = await query<Post>(
    `INSERT INTO posts (user_id, content, category, privacy, intensity_level, is_anonymous)
     VALUES ($1, $2, $3, $4, $5, TRUE)
     RETURNING *`,
    [userId, content.trim(), category, privacy, intensity_level],
  );

  logger.info("Post created", { userId, category, privacy });
  return rows[0];
}

// ─── Delete Post ──────────────────────────────────────────────────────────────

export async function deletePost(
  postId: string,
  userId: string,
): Promise<void> {
  const post = await queryOne<{ user_id: string }>(
    `SELECT user_id FROM posts WHERE id = $1`,
    [postId],
  );
  if (!post) throw new AppError("Post not found.", 404, "POST_NOT_FOUND");
  if (post.user_id !== userId) {
    throw new AppError("You can only delete your own posts.", 403, "FORBIDDEN");
  }
  // Cascade deletes post_likes, post_dislikes, post_reposts, comments, post_reports
  await query(`DELETE FROM posts WHERE id = $1`, [postId]);
}

// ─── Get Feed ─────────────────────────────────────────────────────────────────

export async function getFeed(
  viewerUserId: string,
  viewerRole: string,
  params: FeedQueryParams,
): Promise<{ posts: PostView[]; total: number; hasMore: boolean }> {
  const { page = 1, limit = 20, category } = params;
  const offset = (page - 1) * limit;

  const privacyFilter = buildPrivacyFilter(viewerUserId, viewerRole);
  const categoryFilter = category ? `AND p.category = '${category}'` : "";

  // Count total unique posts (not counting repost appearances separately)
  const countRows = await query<{ count: string }>(
    `SELECT COUNT(*) AS count FROM posts p
     WHERE ${privacyFilter} ${categoryFilter}`,
    [],
  );
  const total = parseInt(countRows[0].count, 10);

  // Feed = direct posts UNION repost appearances, sorted newest first
  const rows = await query<PostView & { sort_time: string }>(
    `SELECT
       p.id,
       p.content,
       p.category,
       p.privacy,
       p.intensity_level,
       p.ai_risk_level,
       p.ai_mood,
       p.comments_count,
       p.likes_count,
       p.dislikes_count,
       p.reposts_count,
       p.is_flagged,
       p.created_at,
       p.user_id            AS author_id,
       u.anonymous_name     AS author_name,
       u.role               AS author_role,
       cv.tier              AS author_tier,
       EXISTS (
         SELECT 1 FROM post_likes pl
         WHERE pl.post_id = p.id AND pl.user_id = $1
       )                    AS viewer_has_liked,
       EXISTS (
         SELECT 1 FROM post_dislikes pd
         WHERE pd.post_id = p.id AND pd.user_id = $1
       )                    AS viewer_has_disliked,
       EXISTS (
         SELECT 1 FROM post_reposts pr
         WHERE pr.post_id = p.id AND pr.user_id = $1
       )                    AS viewer_has_reposted,
       NULL::text           AS reposted_by_name,
       NULL::uuid           AS reposted_by_id,
       NULL::timestamptz    AS reposted_at,
       p.created_at         AS sort_time
     FROM posts p
     JOIN users u ON u.id = p.user_id
     LEFT JOIN counsellor_verifications cv
       ON cv.user_id = p.user_id AND cv.status = 'approved'
     WHERE ${privacyFilter} ${categoryFilter}

     UNION ALL

     -- Repost appearances: show the original post again but attributed to the reposter
     SELECT
       p.id,
       p.content,
       p.category,
       p.privacy,
       p.intensity_level,
       p.ai_risk_level,
       p.ai_mood,
       p.comments_count,
       p.likes_count,
       p.dislikes_count,
       p.reposts_count,
       p.is_flagged,
       p.created_at,
       p.user_id            AS author_id,
       u.anonymous_name     AS author_name,
       u.role               AS author_role,
       cv.tier              AS author_tier,
       EXISTS (
         SELECT 1 FROM post_likes pl
         WHERE pl.post_id = p.id AND pl.user_id = $1
       )                    AS viewer_has_liked,
       EXISTS (
         SELECT 1 FROM post_dislikes pd2
         WHERE pd2.post_id = p.id AND pd2.user_id = $1
       )                    AS viewer_has_disliked,
       EXISTS (
         SELECT 1 FROM post_reposts pr2
         WHERE pr2.post_id = p.id AND pr2.user_id = $1
       )                    AS viewer_has_reposted,
       ru.anonymous_name    AS reposted_by_name,
       repost.user_id       AS reposted_by_id,
       repost.created_at    AS reposted_at,
       repost.created_at    AS sort_time
     FROM post_reposts repost
     JOIN posts p ON p.id = repost.post_id
     JOIN users u ON u.id = p.user_id
     JOIN users ru ON ru.id = repost.user_id
     LEFT JOIN counsellor_verifications cv
       ON cv.user_id = p.user_id AND cv.status = 'approved'
     WHERE ${privacyFilter} ${categoryFilter}
       AND repost.user_id != p.user_id  -- Don't show self-reposts twice

     ORDER BY sort_time DESC
     LIMIT $2 OFFSET $3`,
    [viewerUserId, limit, offset],
  );

  const posts: PostView[] = rows.map((r) => ({
    id: r.id,
    content: r.content,
    category: r.category,
    privacy: r.privacy,
    intensity_level: r.intensity_level,
    ai_risk_level: r.ai_risk_level,
    ai_mood: r.ai_mood,
    comments_count: r.comments_count,
    likes_count: r.likes_count,
    dislikes_count: r.dislikes_count,
    reposts_count: r.reposts_count,
    is_flagged: r.is_flagged,
    created_at: new Date(r.created_at).toISOString(),
    author_id: r.author_id,
    author_name: r.author_name,
    author_role: r.author_role,
    author_tier: r.author_tier,
    viewer_has_liked: Boolean(r.viewer_has_liked),
    viewer_has_disliked: Boolean(r.viewer_has_disliked),
    viewer_has_reposted: Boolean(r.viewer_has_reposted),
    ...(r.reposted_by_name
      ? {
          reposted_by_name: r.reposted_by_name,
          reposted_by_id: r.reposted_by_id ?? undefined,
          reposted_at: r.reposted_at
            ? new Date(r.reposted_at).toISOString()
            : undefined,
        }
      : {}),
  }));

  return { posts, total, hasMore: offset + posts.length < total };
}

// ─── React to Post (like / unlike / dislike / undislike) ──────────────────────
//
// Rules:
//   - Like and dislike are MUTUALLY EXCLUSIVE:
//     if you like a post you already disliked, the dislike is removed first.
//   - Calling like on a post you already liked = UNLIKE (toggle off).
//   - Calling dislike on a post you already disliked = UNDISLIKE (toggle off).
//   - DB triggers keep likes_count and dislikes_count accurate automatically.

export async function reactToPost(
  postId: string,
  userId: string,
  reaction: "like" | "dislike",
): Promise<PostReactionResult> {
  // Check current state
  const [likeRow, dislikeRow] = await Promise.all([
    queryOne(`SELECT id FROM post_likes WHERE post_id = $1 AND user_id = $2`, [
      postId,
      userId,
    ]),
    queryOne(
      `SELECT id FROM post_dislikes WHERE post_id = $1 AND user_id = $2`,
      [postId, userId],
    ),
  ]);

  const currentlyLiked = !!likeRow;
  const currentlyDisliked = !!dislikeRow;

  if (reaction === "like") {
    if (currentlyLiked) {
      // Toggle off — unlike
      await query(
        `DELETE FROM post_likes WHERE post_id = $1 AND user_id = $2`,
        [postId, userId],
      );
      // Trigger decrements likes_count automatically
    } else {
      // Remove dislike first if present
      if (currentlyDisliked) {
        await query(
          `DELETE FROM post_dislikes WHERE post_id = $1 AND user_id = $2`,
          [postId, userId],
        );
      }
      // Add like
      await query(
        `INSERT INTO post_likes (post_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [postId, userId],
      );
      // Trigger increments likes_count automatically
    }
  } else {
    // reaction === 'dislike'
    if (currentlyDisliked) {
      // Toggle off — undislike
      await query(
        `DELETE FROM post_dislikes WHERE post_id = $1 AND user_id = $2`,
        [postId, userId],
      );
    } else {
      // Remove like first if present
      if (currentlyLiked) {
        await query(
          `DELETE FROM post_likes WHERE post_id = $1 AND user_id = $2`,
          [postId, userId],
        );
      }
      // Add dislike
      await query(
        `INSERT INTO post_dislikes (post_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [postId, userId],
      );
    }
  }

  // Fetch fresh counts (triggers already updated them)
  const updated = await queryOne<{
    likes_count: number;
    dislikes_count: number;
  }>(`SELECT likes_count, dislikes_count FROM posts WHERE id = $1`, [postId]);

  // Determine final reaction state
  let finalReaction: PostReaction = null;
  if (reaction === "like" && !currentlyLiked) finalReaction = "like";
  if (reaction === "dislike" && !currentlyDisliked) finalReaction = "dislike";

  return {
    reaction: finalReaction,
    likes_count: updated?.likes_count ?? 0,
    dislikes_count: updated?.dislikes_count ?? 0,
  };
}

// ─── Repost / Un-repost ───────────────────────────────────────────────────────

export async function toggleRepost(
  postId: string,
  userId: string,
): Promise<RepostResult> {
  const post = await queryOne<{ id: string }>(
    `SELECT id FROM posts WHERE id = $1`,
    [postId],
  );
  if (!post) throw new AppError("Post not found.", 404, "POST_NOT_FOUND");

  const existing = await queryOne(
    `SELECT id FROM post_reposts WHERE post_id = $1 AND user_id = $2`,
    [postId, userId],
  );

  if (existing) {
    await query(
      `DELETE FROM post_reposts WHERE post_id = $1 AND user_id = $2`,
      [postId, userId],
    );
    // Trigger decrements reposts_count
  } else {
    await query(
      `INSERT INTO post_reposts (post_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [postId, userId],
    );
    // Trigger increments reposts_count
  }

  const updated = await queryOne<{ reposts_count: number }>(
    `SELECT reposts_count FROM posts WHERE id = $1`,
    [postId],
  );

  return { reposted: !existing, reposts_count: updated?.reposts_count ?? 0 };
}

// ─── Report Post ──────────────────────────────────────────────────────────────

export async function reportPost(
  postId: string,
  reporterId: string,
  reason: string,
): Promise<void> {
  if (!reason || reason.trim().length < 5) {
    throw new AppError(
      "Please provide a reason (at least 5 characters).",
      400,
      "REASON_TOO_SHORT",
    );
  }
  await query(
    `INSERT INTO post_reports (post_id, reporter_id, reason)
     VALUES ($1, $2, $3)
     ON CONFLICT (post_id, reporter_id) DO UPDATE SET reason = EXCLUDED.reason`,
    [postId, reporterId, reason.trim()],
  );
  // Flag the post if it has 3+ reports
  await query(
    `UPDATE posts SET is_flagged = TRUE
     WHERE id = $1
       AND (SELECT COUNT(*) FROM post_reports WHERE post_id = $1) >= 3`,
    [postId],
  );
  logger.info("Post reported", { postId, reporterId });
}

// ─── Comments ─────────────────────────────────────────────────────────────────

export async function getComments(
  postId: string,
  viewerUserId: string,
): Promise<CommentView[]> {
  const rows = await query<CommentView & { viewer_has_liked: boolean }>(
    `SELECT
       c.id,
       c.post_id,
       c.content,
       c.likes_count,
       c.created_at,
       c.author_id,
       u.anonymous_name AS author_name,
       u.role           AS author_role,
       cv.tier          AS author_tier,
       EXISTS (
         SELECT 1 FROM comment_likes cl
         WHERE cl.comment_id = c.id AND cl.user_id = $2
       )                AS viewer_has_liked
     FROM comments c
     JOIN users u ON u.id = c.author_id
     LEFT JOIN counsellor_verifications cv
       ON cv.user_id = c.author_id AND cv.status = 'approved'
     WHERE c.post_id = $1
     ORDER BY c.created_at ASC`,
    [postId, viewerUserId],
  );

  return rows.map((r) => ({
    ...r,
    created_at: new Date(r.created_at).toISOString(),
    viewer_has_liked: Boolean(r.viewer_has_liked),
  }));
}

// Permission check: can this user comment on this post?
// Rules from flow diagram:
//   - Owner of the post → always yes
//   - Counsellor → can comment on any post
//   - Student → can only comment on counsellor posts (NOT other student posts)
async function assertCanComment(
  postId: string,
  commenterId: string,
  commenterRole: string,
): Promise<void> {
  const post = await queryOne<{ user_id: string }>(
    `SELECT user_id FROM posts WHERE id = $1`,
    [postId],
  );
  if (!post) throw new AppError("Post not found.", 404, "POST_NOT_FOUND");

  if (post.user_id === commenterId) return; // Own post — always allowed

  if (commenterRole === "student") {
    const postAuthor = await queryOne<{ role: string }>(
      `SELECT role FROM users WHERE id = $1`,
      [post.user_id],
    );
    if (postAuthor?.role === "student") {
      throw new AppError(
        "Students can only reply to counsellor posts, not other student posts.",
        403,
        "STUDENT_CANNOT_REPLY_TO_STUDENT",
      );
    }
  }
}

export async function createComment(
  userId: string,
  userRole: string,
  payload: CreateCommentPayload,
): Promise<CommentView> {
  const { postId, content } = payload;

  if (!content || content.trim().length < 1) {
    throw new AppError("Comment cannot be empty.", 400, "EMPTY_COMMENT");
  }
  if (content.length > 2000) {
    throw new AppError("Comment exceeds 2,000 characters.", 400, "TOO_LONG");
  }

  await assertCanComment(postId, userId, userRole);

  const rows = await query<{ id: string }>(
    `INSERT INTO comments (post_id, author_id, content) VALUES ($1, $2, $3) RETURNING id`,
    [postId, userId, content.trim()],
  );
  // Trigger increments posts.comments_count automatically

  const commentId = rows[0].id;
  const comment = await queryOne<CommentView & { viewer_has_liked: boolean }>(
    `SELECT
       c.id, c.post_id, c.content, c.likes_count, c.created_at,
       c.author_id,
       u.anonymous_name AS author_name,
       u.role           AS author_role,
       cv.tier          AS author_tier,
       FALSE            AS viewer_has_liked
     FROM comments c
     JOIN users u ON u.id = c.author_id
     LEFT JOIN counsellor_verifications cv
       ON cv.user_id = c.author_id AND cv.status = 'approved'
     WHERE c.id = $1`,
    [commentId],
  );

  if (!comment)
    throw new AppError("Comment not found after insert.", 500, "INTERNAL");
  return {
    ...comment,
    created_at: new Date(comment.created_at).toISOString(),
    viewer_has_liked: false,
  };
}

export async function toggleCommentLike(
  commentId: string,
  userId: string,
): Promise<CommentLikeResult> {
  const existing = await queryOne(
    `SELECT id FROM comment_likes WHERE comment_id = $1 AND user_id = $2`,
    [commentId, userId],
  );

  if (existing) {
    await query(
      `DELETE FROM comment_likes WHERE comment_id = $1 AND user_id = $2`,
      [commentId, userId],
    );
    // Trigger decrements likes_count
  } else {
    await query(
      `INSERT INTO comment_likes (comment_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [commentId, userId],
    );
    // Trigger increments likes_count
  }

  const updated = await queryOne<{ likes_count: number }>(
    `SELECT likes_count FROM comments WHERE id = $1`,
    [commentId],
  );
  return { liked: !existing, likes_count: updated?.likes_count ?? 0 };
}

export async function reportComment(
  commentId: string,
  reporterId: string,
  reason: string,
): Promise<void> {
  if (!reason || reason.trim().length < 5) {
    throw new AppError(
      "Please provide a reason (at least 5 characters).",
      400,
      "REASON_TOO_SHORT",
    );
  }
  await query(
    `INSERT INTO comment_reports (comment_id, reporter_id, reason)
     VALUES ($1, $2, $3)
     ON CONFLICT (comment_id, reporter_id) DO UPDATE SET reason = EXCLUDED.reason`,
    [commentId, reporterId, reason.trim()],
  );
}

// ─── Online Counsellors ───────────────────────────────────────────────────────

export async function getOnlineCounsellors(
  viewerUserId: string,
  limit = 10,
): Promise<CounsellorPublicProfile[]> {
  const rows = await query<
    CounsellorPublicProfile & { follower_count: string; is_following: boolean }
  >(
    `SELECT
       u.id,
       u.anonymous_name,
       cv.tier,
       cv.specialisations,
       u.is_online,
       EXISTS (
         SELECT 1 FROM follows f
         WHERE f.follower_id = $1 AND f.following_id = u.id
       )                                                       AS is_following,
       (SELECT COUNT(*) FROM follows f2 WHERE f2.following_id = u.id)::text
                                                               AS follower_count
     FROM users u
     JOIN counsellor_verifications cv ON cv.user_id = u.id
     WHERE u.role = 'counselor'
       AND u.is_active = TRUE
       AND u.is_online = TRUE
       AND cv.status = 'approved'
     ORDER BY u.last_seen DESC
     LIMIT $2`,
    [viewerUserId, limit],
  );

  return rows.map((r) => ({
    id: r.id,
    anonymous_name: r.anonymous_name,
    tier: r.tier,
    specialisations: r.specialisations ?? [],
    is_online: r.is_online,
    is_following: Boolean(r.is_following),
    follower_count: parseInt(r.follower_count, 10),
  }));
}

// ─── Follow / Unfollow ────────────────────────────────────────────────────────
// Only students can follow counsellors (enforced here).
// The "Vent" button on the counsellor strip in the design = follow/unfollow.

export async function toggleFollow(
  followerId: string,
  followingId: string,
  followerRole: string,
): Promise<{ following: boolean }> {
  if (followerRole !== "student") {
    throw new AppError(
      "Only students can follow counsellors.",
      403,
      "FORBIDDEN",
    );
  }

  const target = await queryOne<{ role: string }>(
    `SELECT role FROM users WHERE id = $1 AND is_active = TRUE`,
    [followingId],
  );
  if (!target) throw new AppError("User not found.", 404, "NOT_FOUND");
  if (target.role !== "counselor") {
    throw new AppError("You can only follow counsellors.", 403, "FORBIDDEN");
  }

  const existing = await queryOne(
    `SELECT id FROM follows WHERE follower_id = $1 AND following_id = $2`,
    [followerId, followingId],
  );

  if (existing) {
    await query(
      `DELETE FROM follows WHERE follower_id = $1 AND following_id = $2`,
      [followerId, followingId],
    );
    return { following: false };
  } else {
    await query(
      `INSERT INTO follows (follower_id, following_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [followerId, followingId],
    );
    return { following: true };
  }
}

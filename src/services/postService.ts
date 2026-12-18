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
  repost_id?: string;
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

  // Students see: public posts, all_students posts, following_students from followed counsellors, and their own posts
  return `(
    p.privacy = 'public'
    OR p.privacy = 'all_students'
    OR p.user_id = '${safeId}'
    OR (
      p.privacy = 'following_students'
      AND EXISTS (
        SELECT 1 FROM follows f
        WHERE f.follower_id = '${safeId}'
          AND f.following_id = p.user_id
      )
    )
  )`;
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
    "anxiety",
    "depression",
    "grief_and_loss",
    "trauma",
    "substance_use",
    "self_harm",
    "crisis_support",
    "counsellor_tip",
  ];
  if (!validCategories.includes(category)) {
    throw new AppError("Invalid category.", 400, "INVALID_CATEGORY");
  }

  const validPrivacy: PostPrivacy[] = [
    "private",
    "following_counsellors",
    "all_counsellors",
    "following_students",
    "all_students",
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

// ─── Shared Post Select + Mapper ──────────────────────────────────────────────

type RawPostRow = PostView & {
  sort_time: string;
  original_author_id?: string;
  original_author_name?: string;
};

const POST_VIEW_SELECT = `
  SELECT
    p.id,
    COALESCE(origin.content, p.content) AS content,
    COALESCE(origin.category, p.category) AS category,
    COALESCE(origin.privacy, p.privacy) AS privacy,
    COALESCE(origin.intensity_level, p.intensity_level) AS intensity_level,
    COALESCE(origin.ai_risk_level, p.ai_risk_level) AS ai_risk_level,
    COALESCE(origin.ai_mood, p.ai_mood) AS ai_mood,
    p.comments_count,
    p.likes_count,
    p.dislikes_count,
    p.reposts_count,
    p.is_flagged,
    p.created_at,
    COALESCE(origin.user_id, p.user_id) AS author_id,
    COALESCE(ou.anonymous_name, u.anonymous_name) AS author_name,
    COALESCE(ou.role, u.role) AS author_role,
    COALESCE(ocv.tier, cv.tier) AS author_tier,
    EXISTS (
      SELECT 1 FROM post_likes pl
      WHERE pl.post_id = p.id AND pl.user_id = $1
    ) AS viewer_has_liked,
    EXISTS (
      SELECT 1 FROM post_dislikes pd
      WHERE pd.post_id = p.id AND pd.user_id = $1
    ) AS viewer_has_disliked,
    EXISTS (
      SELECT 1 FROM posts pr
      WHERE pr.reposted_from_id = COALESCE(p.reposted_from_id, p.id) AND pr.user_id = $1
    ) AS viewer_has_reposted,
    CASE WHEN p.reposted_from_id IS NOT NULL THEN u.anonymous_name ELSE NULL END AS reposted_by_name,
    CASE WHEN p.reposted_from_id IS NOT NULL THEN p.user_id ELSE NULL END AS reposted_by_id,
    CASE WHEN p.reposted_from_id IS NOT NULL THEN p.created_at ELSE NULL END AS reposted_at,
    CASE WHEN p.reposted_from_id IS NOT NULL THEN ou.id ELSE p.user_id END AS original_author_id,
    CASE WHEN p.reposted_from_id IS NOT NULL THEN ou.anonymous_name ELSE u.anonymous_name END AS original_author_name,
    p.created_at AS sort_time
  FROM posts p
  JOIN users u ON u.id = p.user_id
  LEFT JOIN posts origin ON origin.id = p.reposted_from_id
  LEFT JOIN users ou ON ou.id = origin.user_id
  LEFT JOIN counsellor_verifications cv
    ON cv.user_id = u.id AND cv.status = 'approved'
  LEFT JOIN counsellor_verifications ocv
    ON ocv.user_id = ou.id AND ocv.status = 'approved'
`;

function mapPostRow(r: RawPostRow): PostView {
  return {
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
          original_author_id: r.original_author_id,
          original_author_name: r.original_author_name,
        }
      : {}),
  };
}

// ─── Get Feed ─────────────────────────────────────────────────────────────────

export async function getFeed(
  viewerUserId: string,
  viewerRole: string,
  params: FeedQueryParams,
): Promise<{ posts: PostView[]; total: number; hasMore: boolean }> {
  const { page = 1, limit = 20, category, author_id } = params;
  const safePage = Number.isFinite(page) && page > 0 ? page : 1;
  const safeLimit = Number.isFinite(limit) && limit > 0 ? Math.min(limit, 50) : 20;
  const offset = (safePage - 1) * safeLimit;

  const privacyFilter = buildPrivacyFilter(viewerUserId, viewerRole);
  const whereClauses: string[] = [privacyFilter];
  const filterValues: unknown[] = [];

  if (category) {
    filterValues.push(category);
    whereClauses.push(`COALESCE(origin.category, p.category) = $${filterValues.length}`);
  }
  if (author_id) {
    const safeAuthorId = author_id.replace(/[^a-zA-Z0-9-]/g, "");
    if (safeAuthorId) {
      filterValues.push(safeAuthorId);
      whereClauses.push(`p.user_id = $${filterValues.length}`);
    }
  }

  const countWhere = whereClauses.join(" AND ");
  const countRows = await query<{ count: string }>(
    `SELECT COUNT(*)
     FROM posts p
     LEFT JOIN posts origin ON origin.id = p.reposted_from_id
     WHERE ${countWhere}`,
    filterValues,
  );
  const total = parseInt(countRows[0].count, 10);

  // Build parameterized query where $1 = viewerUserId, followed by filterValues, then limit & offset
  const feedWhereClauses: string[] = [privacyFilter];
  const feedValues: unknown[] = [viewerUserId];

  if (category) {
    feedValues.push(category);
    feedWhereClauses.push(`COALESCE(origin.category, p.category) = $${feedValues.length}`);
  }
  if (author_id) {
    const safeAuthorId = author_id.replace(/[^a-zA-Z0-9-]/g, "");
    if (safeAuthorId) {
      feedValues.push(safeAuthorId);
      feedWhereClauses.push(`p.user_id = $${feedValues.length}`);
    }
  }

  feedValues.push(safeLimit, offset);
  const limitParam = `$${feedValues.length - 1}`;
  const offsetParam = `$${feedValues.length}`;

  const rows = await query<RawPostRow>(
    `${POST_VIEW_SELECT}
     WHERE ${feedWhereClauses.join(" AND ")}
     ORDER BY p.created_at DESC
     LIMIT ${limitParam} OFFSET ${offsetParam}`,
    feedValues,
  );

  const posts = rows.map(mapPostRow);
  return { posts, total, hasMore: offset + posts.length < total };
}

// ─── Get Single Post ──────────────────────────────────────────────────────────

export async function getPostById(
  postId: string,
  viewerUserId: string,
  viewerRole: string,
): Promise<PostView> {
  const privacyFilter = buildPrivacyFilter(viewerUserId, viewerRole);
  const row = await queryOne<RawPostRow>(
    `${POST_VIEW_SELECT}
     WHERE p.id = $2 AND ${privacyFilter}`,
    [viewerUserId, postId],
  );
  if (!row) {
    throw new AppError("Post not found.", 404, "POST_NOT_FOUND");
  }
  return mapPostRow(row);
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
  const originalPost = await queryOne<{
    id: string;
    category: string;
    privacy: string;
    intensity_level: number;
  }>(
    `SELECT id, category, privacy, intensity_level FROM posts WHERE id = $1`,
    [postId],
  );
  if (!originalPost)
    throw new AppError("Post not found.", 404, "POST_NOT_FOUND");

  // Check if this user already reposted THIS specific post
  const existingRepost = await queryOne<{ id: string }>(
    `SELECT id FROM posts WHERE reposted_from_id = $1 AND user_id = $2`,
    [postId, userId],
  );

  let newRepostId: string | undefined;

  if (existingRepost) {
    // Undo repost
    await query(`DELETE FROM posts WHERE id = $1`, [existingRepost.id]);
    // Trigger sync_independent_reposts_count handles the count on originalPost
  } else {
    // Create independent repost
    const insertRes = await query<{ id: string }>(
      `INSERT INTO posts (user_id, content, category, privacy, intensity_level, reposted_from_id)
       VALUES ($1, '', $2, $3, $4, $5) RETURNING id`,
      [
        userId,
        originalPost.category,
        originalPost.privacy,
        originalPost.intensity_level,
        originalPost.id,
      ],
    );
    newRepostId = insertRes[0].id;
    // Trigger handles posts.reposts_count on originalPost
  }

  const updated = await queryOne<{ reposts_count: number }>(
    `SELECT reposts_count FROM posts WHERE id = $1`,
    [postId],
  );

  return {
    reposted: !existingRepost,
    reposts_count: updated?.reposts_count ?? 0,
    repost_id: existingRepost ? existingRepost.id : newRepostId,
  };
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
     ON CONFLICT (post_id, reporter_id) DO UPDATE SET reason = EXCLUDED.reason, status = 'pending'`,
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
       c.parent_id,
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
  const { postId, parentId, content } = payload;

  if (!content || content.trim().length < 1) {
    throw new AppError("Comment cannot be empty.", 400, "EMPTY_COMMENT");
  }
  if (content.length > 2000) {
    throw new AppError("Comment exceeds 2,000 characters.", 400, "TOO_LONG");
  }

  await assertCanComment(postId, userId, userRole);

  const rows = await query<{ id: string }>(
    `INSERT INTO comments (post_id, parent_id, author_id, content) VALUES ($1, $2, $3, $4) RETURNING id`,
    [postId, parentId || null, userId, content.trim()],
  );
  // Trigger increments posts.comments_count automatically

  const commentId = rows[0].id;
  const comment = await queryOne<CommentView & { viewer_has_liked: boolean }>(
    `SELECT
       c.id, c.post_id, c.parent_id, c.content, c.likes_count, c.created_at,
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
  const existing = await queryOne<{ id: string }>(
    `SELECT id FROM comments WHERE id = $1`,
    [commentId],
  );
  if (!existing) {
    throw new AppError("Comment not found.", 404, "COMMENT_NOT_FOUND");
  }
  await query(
    `INSERT INTO comment_reports (comment_id, reporter_id, reason)
     VALUES ($1, $2, $3)
     ON CONFLICT (comment_id, reporter_id) DO UPDATE SET reason = EXCLUDED.reason, status = 'pending'`,
    [commentId, reporterId, reason.trim()],
  );
  await query(
    `UPDATE comments SET is_flagged = TRUE WHERE id = $1`,
    [commentId],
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
       -- Show as online if logged in within last 5 minutes AND marked online
       (u.is_online AND u.last_seen >= NOW() - INTERVAL '5 minutes') AS is_online,
       EXISTS (
         SELECT 1 FROM follows f
         WHERE f.follower_id = $1 AND f.following_id = u.id
       )                                                               AS is_following,
       (SELECT COUNT(*) FROM follows f2 WHERE f2.following_id = u.id)::text
                                                                       AS follower_count
     FROM users u
     LEFT JOIN counsellor_verifications cv ON cv.user_id = u.id
     WHERE u.role = 'counselor'
       AND u.is_active = TRUE
       AND (cv.status = 'approved' OR cv.status IS NULL)
     ORDER BY is_online DESC, u.last_seen DESC NULLS LAST
     LIMIT $2`,
    [viewerUserId, limit],
  );

  return rows.map((r) => ({
    id: r.id,
    anonymous_name: r.anonymous_name,
    tier: r.tier,
    specialisations: r.specialisations ?? [],
    is_online: Boolean(r.is_online),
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

// Returns recently active students for counsellors to see


export async function getActiveStudents(
  limit = 10,
): Promise<{ id: string; anonymous_name: string; is_online: boolean; last_seen: Date | null }[]> {
  const rows = await query<{
    id: string;
    anonymous_name: string;
    is_online: boolean;
    last_seen: Date | null;
  }>(
    `SELECT u.id, u.anonymous_name, (u.is_online AND u.last_seen >= NOW() - INTERVAL '5 minutes') AS is_online, u.last_seen
     FROM users u
     WHERE u.role = 'student'
       AND u.is_active = TRUE
       -- Include those active recently (last 24h) to avoid clutter, or all if preferred
       AND (u.last_seen >= NOW() - INTERVAL '24 hours' OR u.last_seen IS NULL)
     ORDER BY is_online DESC, u.last_seen DESC NULLS LAST
     LIMIT $1`,
    [limit],
  );
  return rows;
}

// ─── Edit / Delete Posts and Comments ─────────────────────────────────────────

export async function editPost(postId: string, userId: string, content: string): Promise<PostView> {
  const post = await queryOne<{ user_id: string }>(`SELECT user_id FROM posts WHERE id = $1`, [postId]);
  if (!post) throw new AppError("Post not found.", 404, "POST_NOT_FOUND");
  if (post.user_id !== userId) throw new AppError("You can only edit your own posts.", 403, "FORBIDDEN");
  if (!content || content.trim().length < 1) throw new AppError("Post content cannot be empty.", 400, "EMPTY_CONTENT");

  await query(`UPDATE posts SET content = $1, updated_at = NOW() WHERE id = $2`, [content.trim(), postId]);
  
  // Return updated post view
  const rows = await getFeed(userId, "counselor", { category: undefined, limit: 1 }); // just need to get it somehow, or simpler: just return something minimal
  // Simpler: Just fetch the single post
  const updated = await queryOne<PostView>(`
    SELECT
       p.id, p.content, p.category, p.privacy, p.intensity_level, p.ai_risk_level, p.ai_mood,
       p.comments_count, p.likes_count, p.dislikes_count, p.reposts_count, p.is_flagged, p.created_at,
       p.user_id AS author_id, u.anonymous_name AS author_name, u.role AS author_role, cv.tier AS author_tier
    FROM posts p
    JOIN users u ON u.id = p.user_id
    LEFT JOIN counsellor_verifications cv ON cv.user_id = p.user_id AND cv.status = 'approved'
    WHERE p.id = $1
  `, [postId]);

  if (!updated) throw new AppError("Error fetching updated post.", 500, "INTERNAL");
  return { ...updated, viewer_has_liked: false, viewer_has_disliked: false, viewer_has_reposted: false };
}

export async function editComment(commentId: string, userId: string, content: string): Promise<CommentView> {
  const comment = await queryOne<{ author_id: string }>(`SELECT author_id FROM comments WHERE id = $1`, [commentId]);
  if (!comment) throw new AppError("Comment not found.", 404, "COMMENT_NOT_FOUND");
  if (comment.author_id !== userId) throw new AppError("You can only edit your own comments.", 403, "FORBIDDEN");
  if (!content || content.trim().length < 1) throw new AppError("Comment cannot be empty.", 400, "EMPTY_COMMENT");

  await query(`UPDATE comments SET content = $1, updated_at = NOW() WHERE id = $2`, [content.trim(), commentId]);

  const updated = await queryOne<CommentView>(`
    SELECT
       c.id, c.post_id, c.parent_id, c.content, c.likes_count, c.created_at,
       c.author_id, u.anonymous_name AS author_name, u.role AS author_role, cv.tier AS author_tier,
       FALSE AS viewer_has_liked
     FROM comments c
     JOIN users u ON u.id = c.author_id
     LEFT JOIN counsellor_verifications cv ON cv.user_id = c.author_id AND cv.status = 'approved'
     WHERE c.id = $1
  `, [commentId]);

  if (!updated) throw new AppError("Error fetching updated comment.", 500, "INTERNAL");
  return updated;
}

export async function deleteComment(commentId: string, userId: string): Promise<void> {
  const comment = await queryOne<{ author_id: string }>(`SELECT author_id FROM comments WHERE id = $1`, [commentId]);
  if (!comment) throw new AppError("Comment not found.", 404, "COMMENT_NOT_FOUND");
  if (comment.author_id !== userId) throw new AppError("You can only delete your own comments.", 403, "FORBIDDEN");

  await query(`DELETE FROM comments WHERE id = $1`, [commentId]);
}

// ─── Post Likers / Reposters ──────────────────────────────────────────────────

export async function getPostLikers(postId: string, viewerUserId: string) {
  const rows = await query(`
    SELECT u.anonymous_name, u.role, cv.tier
    FROM post_likes pl
    JOIN users u ON u.id = pl.user_id
    LEFT JOIN counsellor_verifications cv ON cv.user_id = u.id AND cv.status = 'approved'
    WHERE pl.post_id = $1
    ORDER BY pl.created_at DESC
  `, [postId]);
  return rows;
}

export async function getPostReposters(postId: string, viewerUserId: string) {
  const rows = await query(`
    SELECT u.anonymous_name, u.role, cv.tier
    FROM posts pr
    JOIN users u ON u.id = pr.user_id
    LEFT JOIN counsellor_verifications cv ON cv.user_id = u.id AND cv.status = 'approved'
    WHERE pr.reposted_from_id = $1
    ORDER BY pr.created_at DESC
  `, [postId]);
  return rows;
}

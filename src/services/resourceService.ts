import { query, queryOne } from '../config/database';
import { AppError } from '../types';
import type {
  Resource,
  ResourceView,
  ResourceCategory,
  CreateResourcePayload,
  UpdateResourcePayload,
} from '../types';
import logger from '../utils/logger';

// ─── Create Resource ──────────────────────────────────────────────────────────

export async function createResource(
  authorId: string,
  payload: CreateResourcePayload,
): Promise<ResourceView> {
  const { title, content, excerpt, category, is_published = true } = payload;

  if (!title || title.trim().length < 3) {
    throw new AppError('Title must be at least 3 characters.', 400, 'TITLE_TOO_SHORT');
  }
  if (!content || content.trim().length < 50) {
    throw new AppError('Content must be at least 50 characters.', 400, 'CONTENT_TOO_SHORT');
  }

  const validCategories: ResourceCategory[] = [
    'anxiety', 'depression', 'academic', 'financial',
    'relationships', 'family', 'health', 'crisis', 'general',
  ];
  if (!validCategories.includes(category)) {
    throw new AppError('Invalid category.', 400, 'INVALID_CATEGORY');
  }

  const rows = await query<{ id: string }>(
    `INSERT INTO resources (author_id, title, content, excerpt, category, is_published)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id`,
    [authorId, title.trim(), content.trim(), excerpt?.trim() ?? null, category, is_published !== false],
  );

  logger.info('Resource created', { authorId, category, isPublished: is_published !== false });
  return getResourceById(rows[0].id, authorId) as Promise<ResourceView>;
}

// ─── Get Resources (list) ─────────────────────────────────────────────────────

export async function getResources(
  viewerUserId: string,
  filters: {
    category?: ResourceCategory;
    search?: string;
    page?: number;
    limit?: number;
  },
): Promise<{ resources: ResourceView[]; total: number; hasMore: boolean }> {
  const { category, search, page = 1, limit = 20 } = filters;
  const offset = (page - 1) * limit;

  const conditions: string[] = [
    '(r.is_published = TRUE OR r.author_id = $1)',
    `(r.author_id = $1 OR r.author_id IN (SELECT following_id FROM follows WHERE follower_id = $1))`
  ];
  const params: (string | number)[] = [viewerUserId];
  let paramIdx = 2;

  if (category) {
    conditions.push(`r.category = $${paramIdx++}`);
    params.push(category);
  }
  if (search && search.trim().length > 0) {
    conditions.push(
      `(r.title ILIKE $${paramIdx} OR r.excerpt ILIKE $${paramIdx} OR r.content ILIKE $${paramIdx})`,
    );
    params.push(`%${search.trim()}%`);
    paramIdx++;
  }

  const where = `WHERE ${conditions.join(' AND ')}`;

  const countRows = await query<{ count: string }>(
    `SELECT COUNT(*) as count FROM resources r ${where}`,
    params,
  );
  const total = parseInt(countRows[0].count, 10);

  const rows = await query<ResourceView & { viewer_reaction: 'like' | 'dislike' | null }>(
    `SELECT
       r.id,
       r.title,
       r.content,
       r.excerpt,
       r.category,
       r.is_pinned,
       r.is_published,
       r.view_count,
       r.likes_count,
       r.dislikes_count,
       r.created_at,
       r.author_id,
       u.anonymous_name AS author_name,
       cv.tier AS author_tier,
       (SELECT reaction FROM resource_reactions rr
        WHERE rr.resource_id = r.id AND rr.user_id = $1) AS viewer_reaction
     FROM resources r
     JOIN users u ON u.id = r.author_id
     LEFT JOIN counsellor_verifications cv
       ON cv.user_id = r.author_id AND cv.status = 'approved'
     ${where}
     ORDER BY r.is_pinned DESC, r.created_at DESC
     LIMIT $${paramIdx} OFFSET $${paramIdx + 1}`,
    [...params, limit, offset],
  );

  const resources = rows.map((r) => ({
    ...r,
    content: r.content, // full content included
    is_published: Boolean(r.is_published),
    created_at: new Date(r.created_at).toISOString(),
    viewer_reaction: r.viewer_reaction ?? null,
  }));

  return { resources, total, hasMore: offset + resources.length < total };
}

// ─── Get Single Resource ──────────────────────────────────────────────────────

export async function getResourceById(
  resourceId: string,
  viewerUserId: string,
): Promise<ResourceView | null> {
  const row = await queryOne<ResourceView & { viewer_reaction: 'like' | 'dislike' | null }>(
    `SELECT
       r.id,
       r.title,
       r.content,
       r.excerpt,
       r.category,
       r.is_pinned,
       r.is_published,
       r.view_count,
       r.likes_count,
       r.dislikes_count,
       r.created_at,
       r.author_id,
       u.anonymous_name AS author_name,
       cv.tier AS author_tier,
       (SELECT reaction FROM resource_reactions rr
        WHERE rr.resource_id = r.id AND rr.user_id = $2) AS viewer_reaction
     FROM resources r
     JOIN users u ON u.id = r.author_id
     LEFT JOIN counsellor_verifications cv
       ON cv.user_id = r.author_id AND cv.status = 'approved'
     WHERE r.id = $1 AND (r.is_published = TRUE OR r.author_id = $2)`,
    [resourceId, viewerUserId],
  );

  if (!row) return null;

  if (row.is_published) {
    // Record view (upsert — only counts once per viewer on published articles)
    await query(
      `INSERT INTO resource_views (resource_id, viewer_id)
       VALUES ($1, $2)
       ON CONFLICT (resource_id, viewer_id) DO NOTHING`,
      [resourceId, viewerUserId],
    );
    // Update view count
    await query(
      `UPDATE resources SET view_count = (
         SELECT COUNT(*) FROM resource_views WHERE resource_id = $1
       ) WHERE id = $1`,
      [resourceId],
    );
  }

  return {
    ...row,
    is_published: Boolean(row.is_published),
    created_at: new Date(row.created_at).toISOString(),
    viewer_reaction: row.viewer_reaction ?? null,
  };
}

// ─── Update Resource ──────────────────────────────────────────────────────────

export async function updateResource(
  resourceId: string,
  authorId: string,
  payload: UpdateResourcePayload,
): Promise<ResourceView> {
  const resource = await queryOne<Resource>(
    `SELECT * FROM resources WHERE id = $1`, [resourceId],
  );
  if (!resource) throw new AppError('Resource not found.', 404, 'NOT_FOUND');
  if (resource.author_id !== authorId) {
    throw new AppError('You can only edit your own resources.', 403, 'FORBIDDEN');
  }

  const updates: string[] = [];
  const params: (string | boolean | number)[] = [];
  let idx = 1;

  if (payload.title !== undefined) { updates.push(`title = $${idx++}`); params.push(payload.title); }
  if (payload.content !== undefined) { updates.push(`content = $${idx++}`); params.push(payload.content); }
  if (payload.excerpt !== undefined) { updates.push(`excerpt = $${idx++}`); params.push(payload.excerpt); }
  if (payload.category !== undefined) { updates.push(`category = $${idx++}`); params.push(payload.category); }
  if (payload.is_published !== undefined) { updates.push(`is_published = $${idx++}`); params.push(payload.is_published); }

  if (updates.length === 0) {
    throw new AppError('No fields to update.', 400, 'NO_UPDATES');
  }

  updates.push(`updated_at = NOW()`);
  params.push(resourceId);

  await query(
    `UPDATE resources SET ${updates.join(', ')} WHERE id = $${idx}`,
    params,
  );

  return getResourceById(resourceId, authorId) as Promise<ResourceView>;
}

// ─── Delete Resource ──────────────────────────────────────────────────────────

export async function deleteResource(resourceId: string, authorId: string): Promise<void> {
  const resource = await queryOne<Resource>(
    `SELECT * FROM resources WHERE id = $1`, [resourceId],
  );
  if (!resource) throw new AppError('Resource not found.', 404, 'NOT_FOUND');
  if (resource.author_id !== authorId) {
    throw new AppError('You can only delete your own resources.', 403, 'FORBIDDEN');
  }
  await query(`DELETE FROM resources WHERE id = $1`, [resourceId]);
}

// ─── Pin / Unpin Resource ─────────────────────────────────────────────────────

export async function togglePinResource(
  resourceId: string,
  authorId: string,
): Promise<{ is_pinned: boolean }> {
  const resource = await queryOne<Resource>(
    `SELECT * FROM resources WHERE id = $1`, [resourceId],
  );
  if (!resource) throw new AppError('Resource not found.', 404, 'NOT_FOUND');
  if (resource.author_id !== authorId) {
    throw new AppError('You can only pin your own resources.', 403, 'FORBIDDEN');
  }

  const newPinned = !resource.is_pinned;
  await query(`UPDATE resources SET is_pinned = $1 WHERE id = $2`, [newPinned, resourceId]);
  return { is_pinned: newPinned };
}

// ─── React to Resource (like / dislike) ───────────────────────────────────────

export async function reactToResource(
  resourceId: string,
  userId: string,
  reaction: 'like' | 'dislike',
): Promise<{ reaction: 'like' | 'dislike' | null; likes_count: number; dislikes_count: number }> {
  const existing = await queryOne<{ reaction: string }>(
    `SELECT reaction FROM resource_reactions
     WHERE resource_id = $1 AND user_id = $2`,
    [resourceId, userId],
  );

  if (existing?.reaction === reaction) {
    // Remove reaction (toggle off)
    await query(
      `DELETE FROM resource_reactions WHERE resource_id = $1 AND user_id = $2`,
      [resourceId, userId],
    );
  } else {
    // Add or change reaction
    await query(
      `INSERT INTO resource_reactions (resource_id, user_id, reaction)
       VALUES ($1, $2, $3)
       ON CONFLICT (resource_id, user_id) DO UPDATE SET reaction = EXCLUDED.reaction`,
      [resourceId, userId, reaction],
    );
  }

  // Recalculate counts
  await query(
    `UPDATE resources SET
       likes_count = (SELECT COUNT(*) FROM resource_reactions WHERE resource_id = $1 AND reaction = 'like'),
       dislikes_count = (SELECT COUNT(*) FROM resource_reactions WHERE resource_id = $1 AND reaction = 'dislike')
     WHERE id = $1`,
    [resourceId],
  );

  const updated = await queryOne<{ likes_count: number; dislikes_count: number }>(
    `SELECT likes_count, dislikes_count FROM resources WHERE id = $1`, [resourceId],
  );

  const newReaction = existing?.reaction === reaction ? null : reaction;
  return {
    reaction: newReaction as 'like' | 'dislike' | null,
    likes_count: updated?.likes_count ?? 0,
    dislikes_count: updated?.dislikes_count ?? 0,
  };
}

// ─── Report Resource ──────────────────────────────────────────────────────────

export async function reportResource(
  resourceId: string,
  reporterId: string,
  reason: string,
): Promise<void> {
  await query(
    `INSERT INTO resource_reports (resource_id, reporter_id, reason)
     VALUES ($1, $2, $3)
     ON CONFLICT (resource_id, reporter_id) DO UPDATE SET reason = EXCLUDED.reason, status = 'pending'`,
    [resourceId, reporterId, reason.trim()],
  );
}

// ─── Get Resource Views (counsellor only, own articles) ───────────────────────

export async function getResourceViewers(
  resourceId: string,
  authorId: string,
): Promise<{ total_views: number; unique_viewers: number }> {
  const resource = await queryOne<Resource>(
    `SELECT author_id FROM resources WHERE id = $1`, [resourceId],
  );
  if (!resource) throw new AppError('Resource not found.', 404, 'NOT_FOUND');
  if (resource.author_id !== authorId) {
    throw new AppError('You can only see views on your own resources.', 403, 'FORBIDDEN');
  }

  const rows = await query<{ total_views: string; unique_viewers: string }>(
    `SELECT
       (SELECT view_count FROM resources WHERE id = $1) AS total_views,
       (SELECT COUNT(*) FROM resource_views WHERE resource_id = $1)::text AS unique_viewers`,
    [resourceId],
  );

  return {
    total_views: parseInt(rows[0].total_views, 10),
    unique_viewers: parseInt(rows[0].unique_viewers, 10),
  };
}
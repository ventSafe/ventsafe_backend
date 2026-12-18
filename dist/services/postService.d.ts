import type { Post, PostView, CreatePostPayload, CommentView, CreateCommentPayload, FeedQueryParams, CounsellorPublicProfile } from "../types";
export type PostReaction = "like" | "dislike" | null;
export interface PostReactionResult {
    reaction: PostReaction;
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
export declare function createPost(userId: string, payload: CreatePostPayload): Promise<Post>;
export declare function deletePost(postId: string, userId: string): Promise<void>;
export declare function getFeed(viewerUserId: string, viewerRole: string, params: FeedQueryParams): Promise<{
    posts: PostView[];
    total: number;
    hasMore: boolean;
}>;
export declare function getPostById(postId: string, viewerUserId: string, viewerRole: string): Promise<PostView>;
export declare function reactToPost(postId: string, userId: string, reaction: "like" | "dislike"): Promise<PostReactionResult>;
export declare function toggleRepost(postId: string, userId: string): Promise<RepostResult>;
export declare function reportPost(postId: string, reporterId: string, reason: string): Promise<void>;
export declare function getComments(postId: string, viewerUserId: string): Promise<CommentView[]>;
export declare function createComment(userId: string, userRole: string, payload: CreateCommentPayload): Promise<CommentView>;
export declare function toggleCommentLike(commentId: string, userId: string): Promise<CommentLikeResult>;
export declare function reportComment(commentId: string, reporterId: string, reason: string): Promise<void>;
export declare function getOnlineCounsellors(viewerUserId: string, limit?: number): Promise<CounsellorPublicProfile[]>;
export declare function toggleFollow(followerId: string, followingId: string, followerRole: string): Promise<{
    following: boolean;
}>;
export declare function getActiveStudents(limit?: number): Promise<{
    id: string;
    anonymous_name: string;
    is_online: boolean;
    last_seen: Date | null;
}[]>;
export declare function editPost(postId: string, userId: string, content: string): Promise<PostView>;
export declare function editComment(commentId: string, userId: string, content: string): Promise<CommentView>;
export declare function deleteComment(commentId: string, userId: string): Promise<void>;
export declare function getPostLikers(postId: string, viewerUserId: string): Promise<Record<string, unknown>[]>;
export declare function getPostReposters(postId: string, viewerUserId: string): Promise<Record<string, unknown>[]>;
//# sourceMappingURL=postService.d.ts.map
import type { ResourceView, ResourceCategory, CreateResourcePayload, UpdateResourcePayload } from '../types';
export declare function createResource(authorId: string, payload: CreateResourcePayload): Promise<ResourceView>;
export declare function getResources(viewerUserId: string, filters: {
    category?: ResourceCategory;
    search?: string;
    page?: number;
    limit?: number;
}): Promise<{
    resources: ResourceView[];
    total: number;
    hasMore: boolean;
}>;
export declare function getResourceById(resourceId: string, viewerUserId: string): Promise<ResourceView | null>;
export declare function updateResource(resourceId: string, authorId: string, payload: UpdateResourcePayload): Promise<ResourceView>;
export declare function deleteResource(resourceId: string, authorId: string): Promise<void>;
export declare function togglePinResource(resourceId: string, authorId: string): Promise<{
    is_pinned: boolean;
}>;
export declare function reactToResource(resourceId: string, userId: string, reaction: 'like' | 'dislike'): Promise<{
    reaction: 'like' | 'dislike' | null;
    likes_count: number;
    dislikes_count: number;
}>;
export declare function reportResource(resourceId: string, reporterId: string, reason: string): Promise<void>;
export declare function getResourceViewers(resourceId: string, authorId: string): Promise<{
    total_views: number;
    unique_viewers: number;
}>;
//# sourceMappingURL=resourceService.d.ts.map
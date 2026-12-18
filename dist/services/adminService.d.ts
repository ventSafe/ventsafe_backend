export interface AdminRecord {
    id: string;
    username: string;
    email: string;
    full_name: string;
    is_super_admin: boolean;
    is_active: boolean;
    last_login?: Date;
    created_at: Date;
}
export declare function seedFirstAdmin(): Promise<void>;
export declare function findAdminByUsername(username: string): Promise<any>;
export declare function findAdminById(id: string): Promise<AdminRecord | null>;
export declare function updateAdminLastLogin(id: string): Promise<void>;
export declare function createAdmin(payload: {
    username: string;
    password: string;
    email: string;
    fullName: string;
}, createdById: string): Promise<AdminRecord>;
export declare function listAdmins(): Promise<AdminRecord[]>;
export declare function deactivateAdmin(id: string, requestingAdminId: string): Promise<void>;
export declare function promoteToSuperAdmin(id: string, requestingAdminId: string): Promise<void>;
export declare function demoteFromSuperAdmin(id: string, requestingAdminId: string): Promise<void>;
export declare function getDashboardStats(): Promise<{
    totalStudents: number;
    totalCounsellors: number;
    pendingApplications: number;
    approvedApplications: number;
    rejectedApplications: number;
}>;
export declare function getAllApplications(status?: string): Promise<any[]>;
export declare function getPendingApplications(): Promise<any[]>;
export declare function approveApplication(applicationId: string, adminId: string): Promise<void>;
export declare function rejectApplication(applicationId: string, adminId: string, reason?: string): Promise<void>;
export interface UserRecord {
    id: string;
    anonymous_id: string;
    anonymous_name: string;
    gender: string;
    role: string;
    is_active: boolean;
    is_online: boolean;
    signup_status: string;
    last_seen?: Date;
    created_at: Date;
    tier?: string;
    specialisations?: string[];
    counsellor_status?: string;
}
export declare function getUsers(filters: {
    role?: string;
    gender?: string;
    status?: string;
    sort?: string;
    page?: number;
    limit?: number;
}): Promise<{
    users: UserRecord[];
    total: number;
}>;
export declare function setUserActiveStatus(userId: string, isActive: boolean, adminId: string): Promise<void>;
export interface AuthLogRecord {
    id: string;
    user_id: string | null;
    anonymous_id: string;
    anonymous_name: string | null;
    user_role: string | null;
    action: string;
    ip_address: string | null;
    user_agent: string | null;
    success: boolean;
    failure_reason: string | null;
    created_at: Date;
}
export declare function getAuthLogs(filters: {
    action?: string;
    success?: string;
    search?: string;
    page?: number;
    limit?: number;
}): Promise<{
    logs: AuthLogRecord[];
    total: number;
    summary: {
        totalLogs: number;
        failedCount: number;
        last24hCount: number;
    };
}>;
export type ModerationReportType = "post" | "comment" | "resource" | "chat";
export type ModerationStatus = "pending" | "reviewed" | "resolved" | "dismissed";
export interface ModerationReportItem {
    id: string;
    type: ModerationReportType;
    target_id: string;
    reason: string;
    status: ModerationStatus;
    admin_note: string | null;
    created_at: Date;
    reviewed_at: Date | null;
    reviewed_by_name: string | null;
    reporter_id: string;
    reporter_name: string;
    target_author_id: string | null;
    target_author_name: string | null;
    target_author_active: boolean | null;
    content_preview: string | null;
    target_title: string | null;
    category: string | null;
    is_flagged: boolean;
    session_status: string | null;
}
export declare function getModerationQueue(filters: {
    type?: string;
    status?: string;
    search?: string;
    page?: number;
    limit?: number;
}): Promise<{
    reports: ModerationReportItem[];
    total: number;
    summary: {
        totalPending: number;
        postPending: number;
        commentPending: number;
        resourcePending: number;
        chatPending: number;
        flaggedCount: number;
    };
}>;
export declare function moderateReport(params: {
    type: ModerationReportType;
    reportId: string;
    action: "dismiss" | "resolve" | "remove_content" | "block_chat" | "deactivate_user";
    adminId: string;
    isSuperAdmin: boolean;
    adminNote?: string;
}): Promise<{
    message: string;
}>;
//# sourceMappingURL=adminService.d.ts.map
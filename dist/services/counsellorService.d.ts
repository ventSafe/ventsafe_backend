export declare const decryptField: (encryptedData: string) => string;
export interface CounsellorApplicationPayload {
    userId: string;
    anonymousName: string;
    tier: "volunteer" | "professional";
    realName: string;
    email: string;
    institution?: string;
    licenseNumber?: string;
    specialisations: string[];
    statement: string;
    documentUrl?: string;
}
export declare function submitCounsellorApplication(payload: CounsellorApplicationPayload): Promise<void>;
export declare function getApplicationStatus(userId: string): Promise<Record<string, unknown> | null>;
//# sourceMappingURL=counsellorService.d.ts.map
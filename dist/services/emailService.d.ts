export declare function verifyEmailConnection(): Promise<void>;
export declare function sendApplicationReceived(toEmail: string, anonymousName: string, tier: "volunteer" | "professional"): Promise<void>;
export declare function sendApplicationApproved(toEmail: string, anonymousName: string, tier: "volunteer" | "professional"): Promise<void>;
export declare function sendApplicationRejected(toEmail: string, anonymousName: string, reason?: string): Promise<void>;
export declare function sendContactNotification(payload: {
    name: string;
    email: string;
    subject: string;
    message: string;
    referenceId: string;
}): Promise<boolean>;
//# sourceMappingURL=emailService.d.ts.map
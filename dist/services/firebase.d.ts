export declare function initFirebase(): void;
/**
 * Sends a push notification to all stored device tokens of a user.
 */
export declare function sendPushNotification(userId: string, title: string, body: string, data?: Record<string, string>): Promise<void>;
//# sourceMappingURL=firebase.d.ts.map
export declare function isFirebaseConfigured(): boolean;
export declare function initFirebase(): void;
/**
 * Sends a push notification to all stored device tokens of a user.
 */
export declare function sendPushNotification(userId: string, title: string, body: string, data?: Record<string, string>): Promise<void>;
/**
 * Sends a privacy-safe push notification when a chat message is sent to an offline recipient.
 * Never includes ciphertext or plaintext message content.
 */
export declare function sendOfflineChatNotification(sessionId: string, senderId: string, receiverId: string): Promise<void>;
//# sourceMappingURL=firebase.d.ts.map
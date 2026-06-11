"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.initFirebase = initFirebase;
exports.sendPushNotification = sendPushNotification;
const firebase_admin_1 = __importDefault(require("firebase-admin"));
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const logger_1 = __importDefault(require("../utils/logger"));
const database_1 = __importDefault(require("../config/database"));
function initFirebase() {
    const serviceAccountPath = path_1.default.resolve(process.cwd(), "firebase-service-account.json");
    if (fs_1.default.existsSync(serviceAccountPath)) {
        try {
            const serviceAccount = JSON.parse(fs_1.default.readFileSync(serviceAccountPath, "utf8"));
            firebase_admin_1.default.initializeApp({
                credential: firebase_admin_1.default.credential.cert(serviceAccount),
            });
            logger_1.default.info("🔥 Firebase Admin initialized successfully");
        }
        catch (error) {
            logger_1.default.error("🔥 Failed to initialize Firebase Admin", { error });
        }
    }
    else {
        logger_1.default.warn("⚠️ Firebase service account not found. Push notifications will be disabled.");
    }
}
/**
 * Sends a push notification to all stored device tokens of a user.
 */
async function sendPushNotification(userId, title, body, data) {
    if (!firebase_admin_1.default.apps.length)
        return; // Silent return if firebase isn't initialized
    try {
        const tokensResult = await database_1.default.query(`SELECT fcm_token FROM device_tokens WHERE user_id = $1`, [userId]);
        if (tokensResult.rows.length === 0)
            return;
        const tokens = tokensResult.rows.map((row) => row.fcm_token);
        const message = {
            notification: { title, body },
            data: data || {},
            tokens,
        };
        const response = await firebase_admin_1.default.messaging().sendEachForMulticast(message);
        // Cleanup invalid tokens
        if (response.failureCount > 0) {
            const failedTokens = [];
            response.responses.forEach((resp, idx) => {
                if (!resp.success) {
                    failedTokens.push(tokens[idx]);
                }
            });
            if (failedTokens.length > 0) {
                await database_1.default.query(`DELETE FROM device_tokens WHERE fcm_token = ANY($1)`, [failedTokens]);
            }
        }
    }
    catch (error) {
        logger_1.default.error("Failed to send push notification", { error, userId });
    }
}
//# sourceMappingURL=firebase.js.map
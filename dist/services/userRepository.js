"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createUser = createUser;
exports.updateSignupStatus = updateSignupStatus;
exports.findUserById = findUserById;
exports.findUserByAnonymousId = findUserByAnonymousId;
exports.findUserByPublicKeyFingerprint = findUserByPublicKeyFingerprint;
exports.findUserByPublicKey = findUserByPublicKey;
exports.updateUserOnlineStatus = updateUserOnlineStatus;
exports.updateLastSeen = updateLastSeen;
exports.updateUser = updateUser;
exports.saveBlockchainIdentity = saveBlockchainIdentity;
exports.findBlockchainIdentity = findBlockchainIdentity;
exports.logAuthAction = logAuthAction;
exports.toPublicUser = toPublicUser;
const database_1 = require("../config/database");
const logger_1 = __importDefault(require("../utils/logger"));
// ─── Create User ──────────────────────────────────────────────────────────────
async function createUser(payload) {
    const { anonymous_id, public_key, public_key_fingerprint, gender, role = 'student', anonymous_name, agreed_to_terms, } = payload;
    const rows = await (0, database_1.query)(`INSERT INTO users
       (anonymous_id, public_key, public_key_fingerprint, gender, role,
        anonymous_name, agreed_to_terms, signup_status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'keys_generated')
     RETURNING *`, [anonymous_id, public_key, public_key_fingerprint, gender, role,
        anonymous_name, agreed_to_terms]);
    return rows[0];
}
// ─── Update Signup Status ─────────────────────────────────────────────────────
async function updateSignupStatus(userId, status) {
    await (0, database_1.query)(`UPDATE users SET signup_status = $1, updated_at = NOW() WHERE id = $2`, [status, userId]);
}
// ─── Find User ────────────────────────────────────────────────────────────────
async function findUserById(id) {
    return (0, database_1.queryOne)('SELECT * FROM users WHERE id = $1 AND is_active = TRUE', [id]);
}
async function findUserByAnonymousId(anonymousId) {
    return (0, database_1.queryOne)('SELECT * FROM users WHERE anonymous_id = $1 AND is_active = TRUE', [anonymousId]);
}
async function findUserByPublicKeyFingerprint(fingerprint) {
    return (0, database_1.queryOne)('SELECT * FROM users WHERE public_key_fingerprint = $1 AND is_active = TRUE', [fingerprint]);
}
async function findUserByPublicKey(publicKey) {
    return (0, database_1.queryOne)('SELECT * FROM users WHERE public_key = $1 AND is_active = TRUE', [publicKey]);
}
// ─── Update User ──────────────────────────────────────────────────────────────
async function updateUserOnlineStatus(userId, isOnline) {
    await (0, database_1.query)(`UPDATE users SET is_online = $1, last_seen = NOW(), updated_at = NOW()
     WHERE id = $2`, [isOnline, userId]);
}
async function updateLastSeen(userId) {
    await (0, database_1.query)(`UPDATE users SET last_seen = NOW(), updated_at = NOW() WHERE id = $1`, [userId]);
}
async function updateUser(userId, updates) {
    const fields = Object.entries(updates)
        .map(([key, _], i) => `${key} = $${i + 2}`)
        .join(', ');
    if (!fields)
        return findUserById(userId);
    const values = Object.values(updates);
    const rows = await (0, database_1.query)(`UPDATE users SET ${fields}, updated_at = NOW() WHERE id = $1 RETURNING *`, [userId, ...values]);
    return rows[0] ?? null;
}
// ─── Blockchain Identity ──────────────────────────────────────────────────────
async function saveBlockchainIdentity(userId, did, publicKey, network = 'ventsafe') {
    await (0, database_1.query)(`INSERT INTO blockchain_identities (user_id, did, public_key, network)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (did) DO UPDATE
       SET is_active = TRUE, updated_at = NOW()`, [userId, did, publicKey, network]);
}
async function findBlockchainIdentity(userId) {
    return (0, database_1.queryOne)(`SELECT * FROM blockchain_identities WHERE user_id = $1 AND is_active = TRUE`, [userId]);
}
// ─── Auth Logging ─────────────────────────────────────────────────────────────
async function logAuthAction(action, success, options) {
    try {
        await (0, database_1.query)(`INSERT INTO auth_logs
         (user_id, anonymous_id, action, ip_address, user_agent, success, failure_reason)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`, [
            options?.userId ?? null,
            options?.anonymousId ?? null,
            action,
            options?.ipAddress ?? null,
            options?.userAgent ?? null,
            success,
            options?.failureReason ?? null,
        ]);
    }
    catch (error) {
        logger_1.default.error('Failed to log auth action', { error: error.message });
    }
}
// ─── Public User Mapper ───────────────────────────────────────────────────────
function toPublicUser(user) {
    return {
        id: user.id,
        anonymousId: user.anonymous_id,
        publicKey: user.public_key,
        publicKeyFingerprint: user.public_key_fingerprint,
        gender: user.gender,
        role: user.role,
        anonymousName: user.anonymous_name,
        signupStatus: user.signup_status,
        agreedToTerms: user.agreed_to_terms,
        isOnline: user.is_online,
        createdAt: user.created_at.toISOString(),
    };
}
//# sourceMappingURL=userRepository.js.map
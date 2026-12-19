"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.io = void 0;
exports.initSockets = initSockets;
const socket_io_1 = require("socket.io");
const redis_adapter_1 = require("@socket.io/redis-adapter");
const redis_1 = require("../config/redis");
const database_1 = require("../config/database");
const logger_1 = __importDefault(require("../utils/logger"));
const presence_1 = require("./presence");
const firebase_1 = require("../services/firebase");
const jwt_1 = require("../utils/jwt");
function initSockets(server) {
    const allowedOrigins = (process.env.FRONTEND_URL || "http://localhost:3000")
        .split(",")
        .map((o) => o.trim())
        .filter(Boolean);
    exports.io = new socket_io_1.Server(server, {
        cors: {
            origin: (origin, callback) => {
                if (!origin)
                    return callback(null, true);
                if (allowedOrigins.some((allowed) => origin === allowed ||
                    origin.endsWith(allowed.replace(/^https?:\/\//, ".")))) {
                    return callback(null, true);
                }
                if (process.env.NODE_ENV !== "production")
                    return callback(null, true);
                callback(new Error(`CORS: Socket origin ${origin} not allowed`));
            },
            credentials: true,
        },
    });
    try {
        if ((0, redis_1.isRedisAvailable)()) {
            const pubClient = (0, redis_1.getRedisClient)();
            const subClient = pubClient.duplicate();
            subClient.on("error", (err) => {
                logger_1.default.warn("Socket.IO Redis subClient error", { error: err.message });
            });
            subClient
                .connect()
                .then(() => {
                exports.io.adapter((0, redis_adapter_1.createAdapter)(pubClient, subClient));
                logger_1.default.info("Socket.IO Redis Adapter initialized");
            })
                .catch((error) => {
                logger_1.default.warn("Could not connect Redis Adapter for Socket.IO", {
                    error: error.message,
                });
            });
        }
        else {
            logger_1.default.warn("Redis not ready — Socket.IO running without Redis Adapter");
        }
    }
    catch (error) {
        logger_1.default.warn("Could not init Redis Adapter for Socket.IO", { error });
    }
    // Auth Middleware
    exports.io.use(async (socket, next) => {
        // 1. Try handshake auth token first, then cookies (ventsafe-token or legacy accessToken)
        let token = null;
        if (typeof socket.handshake.auth?.token === "string" && socket.handshake.auth.token) {
            token = socket.handshake.auth.token;
        }
        const cookieHeader = socket.handshake.headers.cookie;
        if (!token && cookieHeader) {
            const ventsafeMatch = cookieHeader.match(/(?:^|;\s*)ventsafe-token=([^;]+)/);
            const legacyMatch = cookieHeader.match(/(?:^|;\s*)accessToken=([^;]+)/);
            const raw = ventsafeMatch?.[1] || legacyMatch?.[1];
            if (raw) {
                try {
                    token = decodeURIComponent(raw);
                }
                catch {
                    token = raw;
                }
            }
        }
        if (!token) {
            return next(new Error("Authentication error: No token provided"));
        }
        try {
            if (await (0, jwt_1.isTokenBlacklisted)(token)) {
                return next(new Error("Authentication error: Token revoked"));
            }
            const decoded = (0, jwt_1.verifyAccessToken)(token);
            socket.data.user = decoded;
            next();
        }
        catch {
            return next(new Error("Authentication error: Invalid token"));
        }
    });
    exports.io.on("connection", async (socket) => {
        const userId = socket.data.user.userId;
        logger_1.default.debug(`Socket connected: ${userId} (${socket.id})`);
        // Mark online in DB and Redis
        await (0, presence_1.markUserOnline)(userId, socket.id);
        exports.io.emit("user_presence", { userId, is_online: true });
        // Join a personal room to receive direct messages easily
        socket.join(`user:${userId}`);
        // Mark any queued offline messages for this user as delivered now that they connected
        try {
            const deliveredRes = await database_1.pool.query(`UPDATE chat_messages cm
         SET delivered_at = NOW()
         FROM chat_sessions cs
         WHERE cm.session_id = cs.id
           AND (cs.student_id = $1 OR cs.counsellor_id = $1)
           AND cm.sender_id != $1
           AND cm.delivered_at IS NULL
         RETURNING cm.session_id, cm.sender_id`, [userId]);
            const notifiedPairs = new Set();
            for (const row of deliveredRes.rows) {
                const key = `${row.sender_id}:${row.session_id}`;
                if (!notifiedPairs.has(key)) {
                    notifiedPairs.add(key);
                    exports.io.to(`user:${row.sender_id}`).emit("messages_delivered", {
                        session_id: row.session_id,
                    });
                }
            }
        }
        catch (err) {
            logger_1.default.warn("Failed to mark pending messages delivered on connect", { err, userId });
        }
        // Chat Message Events
        socket.on("send_message", async (data, callback) => {
            try {
                const { receiverId, messagePayload } = data;
                const { session_id, encryptedBlob, wrappedAesKeySender, wrappedAesKeyRecipient } = messagePayload;
                if (!session_id || !encryptedBlob || !wrappedAesKeySender || !wrappedAesKeyRecipient) {
                    throw new Error("Missing message payload fields");
                }
                // Check if recipient actually has an active socket connection
                const recipientSockets = await exports.io.in(`user:${receiverId}`).fetchSockets();
                const isRecipientOnline = recipientSockets.length > 0;
                const deliveredAt = isRecipientOnline ? new Date() : null;
                // 1. Insert into DB
                const insertRes = await database_1.pool.query(`INSERT INTO chat_messages (session_id, sender_id, encrypted_blob, wrapped_aes_key_sender, wrapped_aes_key_recipient, delivered_at)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, created_at, delivered_at`, [session_id, userId, encryptedBlob, wrappedAesKeySender, wrappedAesKeyRecipient, deliveredAt]);
                await database_1.pool.query(`UPDATE chat_sessions SET updated_at = NOW() WHERE id = $1`, [session_id]);
                const savedMessage = insertRes.rows[0];
                // 2. Emit to the receiver's personal room if connected
                if (isRecipientOnline) {
                    exports.io.to(`user:${receiverId}`).emit("receive_message", {
                        id: savedMessage.id,
                        session_id,
                        senderId: userId,
                        encryptedBlob,
                        wrappedAesKeySender,
                        wrappedAesKeyRecipient,
                        delivered_at: savedMessage.delivered_at,
                        timestamp: savedMessage.created_at
                    });
                }
                // 3. Report accurate status: 'delivered' only when recipient is online, otherwise 'sent'
                if (callback) {
                    callback({
                        status: isRecipientOnline ? "delivered" : "sent",
                        id: savedMessage.id,
                    });
                }
                if (!isRecipientOnline && receiverId) {
                    void (0, firebase_1.sendOfflineChatNotification)(session_id, userId, receiverId);
                }
            }
            catch (error) {
                logger_1.default.error("Socket error on send_message", { error });
                if (callback)
                    callback({ status: "error", error: "Failed to send" });
            }
        });
        socket.on("typing", ({ receiverId }) => {
            socket.to(`user:${receiverId}`).emit("user_typing", { senderId: userId });
        });
        socket.on("stop_typing", ({ receiverId }) => {
            socket.to(`user:${receiverId}`).emit("user_stop_typing", { senderId: userId });
        });
        socket.on("disconnect", async () => {
            logger_1.default.debug(`Socket disconnected: ${userId} (${socket.id})`);
            await (0, presence_1.markUserOffline)(userId, socket.id);
            const remaining = await exports.io.in(`user:${userId}`).fetchSockets();
            if (remaining.length === 0) {
                exports.io.emit("user_presence", { userId, is_online: false });
            }
        });
    });
    logger_1.default.info("Socket.IO server initialized");
}
//# sourceMappingURL=index.js.map
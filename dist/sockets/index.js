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
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const logger_1 = __importDefault(require("../utils/logger"));
const presence_1 = require("./presence");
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
                logger_1.default.warn("⚠️ Socket.IO Redis subClient error", { error: err.message });
            });
            subClient
                .connect()
                .then(() => {
                exports.io.adapter((0, redis_adapter_1.createAdapter)(pubClient, subClient));
                logger_1.default.info("📡 Socket.IO Redis Adapter initialized");
            })
                .catch((error) => {
                logger_1.default.warn("⚠️ Could not connect Redis Adapter for Socket.IO", {
                    error: error.message,
                });
            });
        }
        else {
            logger_1.default.warn("⚠️ Redis not ready — Socket.IO running without Redis Adapter");
        }
    }
    catch (error) {
        logger_1.default.warn("⚠️ Could not init Redis Adapter for Socket.IO", { error });
    }
    // Auth Middleware
    exports.io.use((socket, next) => {
        // 1. Try to get token from handshake headers or cookies
        // Usually sent as cookie "accessToken" or auth header
        const cookieHeader = socket.handshake.headers.cookie;
        let token = null;
        if (cookieHeader) {
            const match = cookieHeader.match(/accessToken=([^;]+)/);
            if (match)
                token = match[1];
        }
        if (!token && socket.handshake.auth?.token) {
            token = socket.handshake.auth.token;
        }
        if (!token) {
            return next(new Error("Authentication error: No token provided"));
        }
        try {
            const decoded = jsonwebtoken_1.default.verify(token, process.env.JWT_SECRET || "default_secret");
            socket.data.user = decoded;
            next();
        }
        catch (err) {
            return next(new Error("Authentication error: Invalid token"));
        }
    });
    exports.io.on("connection", async (socket) => {
        const userId = socket.data.user.userId;
        logger_1.default.debug(`🔌 Socket connected: ${userId} (${socket.id})`);
        // Mark online in DB and Redis
        await (0, presence_1.markUserOnline)(userId, socket.id);
        // Join a personal room to receive direct messages easily
        socket.join(`user:${userId}`);
        // Chat Message Events
        socket.on("send_message", async (data, callback) => {
            try {
                const { receiverId, messagePayload } = data;
                const { session_id, encryptedBlob, wrappedAesKeySender, wrappedAesKeyRecipient } = messagePayload;
                if (!session_id || !encryptedBlob || !wrappedAesKeySender || !wrappedAesKeyRecipient) {
                    throw new Error("Missing message payload fields");
                }
                // 1. Insert into DB
                const insertRes = await database_1.pool.query(`INSERT INTO chat_messages (session_id, sender_id, encrypted_blob, wrapped_aes_key_sender, wrapped_aes_key_recipient)
           VALUES ($1, $2, $3, $4, $5) RETURNING id, created_at`, [session_id, userId, encryptedBlob, wrappedAesKeySender, wrappedAesKeyRecipient]);
                const savedMessage = insertRes.rows[0];
                // 2. Emit to the receiver's personal room
                exports.io.to(`user:${receiverId}`).emit("receive_message", {
                    id: savedMessage.id,
                    session_id,
                    senderId: userId,
                    encryptedBlob,
                    wrappedAesKeySender,
                    wrappedAesKeyRecipient,
                    timestamp: savedMessage.created_at
                });
                // 3. Let the sender know it reached the server
                if (callback)
                    callback({ status: "delivered", id: savedMessage.id });
                // TODO: Trigger Firebase Push Notification if user is offline!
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
            logger_1.default.debug(`🔌 Socket disconnected: ${userId} (${socket.id})`);
            await (0, presence_1.markUserOffline)(userId, socket.id);
        });
    });
    logger_1.default.info("📡 Socket.IO server initialized");
}
//# sourceMappingURL=index.js.map
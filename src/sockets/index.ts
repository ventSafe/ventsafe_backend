import { Server as SocketIOServer } from "socket.io";
import { Server as HttpServer } from "http";
import { createAdapter } from "@socket.io/redis-adapter";
import { getRedisClient, isRedisAvailable } from "../config/redis";
import { pool } from "../config/database";
import jwt from "jsonwebtoken";
import logger from "../utils/logger";
import { markUserOnline, markUserOffline } from "./presence";

export let io: SocketIOServer;

export function initSockets(server: HttpServer): void {
  const allowedOrigins = (process.env.FRONTEND_URL || "http://localhost:3000")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);

  io = new SocketIOServer(server, {
    cors: {
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (
          allowedOrigins.some(
            (allowed) =>
              origin === allowed ||
              origin.endsWith(allowed.replace(/^https?:\/\//, "."))
          )
        ) {
          return callback(null, true);
        }
        if (process.env.NODE_ENV !== "production") return callback(null, true);
        callback(new Error(`CORS: Socket origin ${origin} not allowed`));
      },
      credentials: true,
    },
  });

  try {
    if (isRedisAvailable()) {
      const pubClient = getRedisClient();
      const subClient = pubClient.duplicate();
      subClient.on("error", (err) => {
        logger.warn("Socket.IO Redis subClient error", { error: err.message });
      });
      subClient
        .connect()
        .then(() => {
          io.adapter(createAdapter(pubClient, subClient));
          logger.info("Socket.IO Redis Adapter initialized");
        })
        .catch((error) => {
          logger.warn("Could not connect Redis Adapter for Socket.IO", {
            error: (error as Error).message,
          });
        });
    } else {
      logger.warn("Redis not ready — Socket.IO running without Redis Adapter");
    }
  } catch (error) {
    logger.warn("Could not init Redis Adapter for Socket.IO", { error });
  }

  // Auth Middleware
  io.use((socket, next) => {
    // 1. Try to get token from handshake headers or cookies
    // Usually sent as cookie "accessToken" or auth header
    const cookieHeader = socket.handshake.headers.cookie;
    let token = null;
    
    if (cookieHeader) {
      const match = cookieHeader.match(/accessToken=([^;]+)/);
      if (match) token = match[1];
    }
    
    if (!token && socket.handshake.auth?.token) {
      token = socket.handshake.auth.token;
    }

    if (!token) {
      return next(new Error("Authentication error: No token provided"));
    }

    try {
      const decoded = jwt.verify(
        token,
        process.env.JWT_SECRET || "default_secret"
      ) as { userId: string; role: string; anonymousId?: string };
      
      socket.data.user = decoded;
      next();
    } catch (err) {
      return next(new Error("Authentication error: Invalid token"));
    }
  });

  io.on("connection", async (socket) => {
    const userId = socket.data.user.userId;
    logger.debug(`Socket connected: ${userId} (${socket.id})`);

    // Mark online in DB and Redis
    await markUserOnline(userId, socket.id);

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
        const insertRes = await pool.query(
          `INSERT INTO chat_messages (session_id, sender_id, encrypted_blob, wrapped_aes_key_sender, wrapped_aes_key_recipient)
           VALUES ($1, $2, $3, $4, $5) RETURNING id, created_at`,
          [session_id, userId, encryptedBlob, wrappedAesKeySender, wrappedAesKeyRecipient]
        );

        const savedMessage = insertRes.rows[0];

        // 2. Emit to the receiver's personal room
        io.to(`user:${receiverId}`).emit("receive_message", {
          id: savedMessage.id,
          session_id,
          senderId: userId,
          encryptedBlob,
          wrappedAesKeySender,
          wrappedAesKeyRecipient,
          timestamp: savedMessage.created_at
        });

        // 3. Let the sender know it reached the server
        if (callback) callback({ status: "delivered", id: savedMessage.id });

        // TODO: Trigger Firebase Push Notification if user is offline!
      } catch (error) {
        logger.error("Socket error on send_message", { error });
        if (callback) callback({ status: "error", error: "Failed to send" });
      }
    });

    socket.on("typing", ({ receiverId }) => {
      socket.to(`user:${receiverId}`).emit("user_typing", { senderId: userId });
    });

    socket.on("stop_typing", ({ receiverId }) => {
      socket.to(`user:${receiverId}`).emit("user_stop_typing", { senderId: userId });
    });

    socket.on("disconnect", async () => {
      logger.debug(`Socket disconnected: ${userId} (${socket.id})`);
      await markUserOffline(userId, socket.id);
    });
  });

  logger.info("Socket.IO server initialized");
}

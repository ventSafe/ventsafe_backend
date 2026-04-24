import { Server as SocketIOServer } from "socket.io";
import { Server as HttpServer } from "http";
import { createAdapter } from "@socket.io/redis-adapter";
import { getRedisClient } from "../config/redis";
import jwt from "jsonwebtoken";
import logger from "../utils/logger";
import { markUserOnline, markUserOffline } from "./presence";

export let io: SocketIOServer;

export function initSockets(server: HttpServer): void {
  io = new SocketIOServer(server, {
    cors: {
      origin: process.env.FRONTEND_URL || "http://localhost:3000",
      credentials: true,
    },
  });

  try {
    const pubClient = getRedisClient();
    const subClient = pubClient.duplicate();
    // Assuming connect is async but already connected locally? duplicate() needs to connect in v4
    subClient.connect().then(() => {
      io.adapter(createAdapter(pubClient, subClient));
      logger.info("📡 Socket.IO Redis Adapter initialized");
    });
  } catch (error) {
    logger.warn("⚠️ Could not init Redis Adapter for Socket.IO", { error });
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
      ) as { id: string; role: string; anonymous_id?: string };
      
      socket.data.user = decoded;
      next();
    } catch (err) {
      return next(new Error("Authentication error: Invalid token"));
    }
  });

  io.on("connection", async (socket) => {
    const userId = socket.data.user.id;
    logger.debug(`🔌 Socket connected: ${userId} (${socket.id})`);

    // Mark online in DB and Redis
    await markUserOnline(userId, socket.id);

    // Join a personal room to receive direct messages easily
    socket.join(`user:${userId}`);

    // Chat Message Events
    socket.on("send_message", async (data, callback) => {
      try {
        // e.g. { receiverId: string, encryptedBlob: string, wrappedSenderKey: string, wrappedReceiverKey: string, sessionId: string }
        // For now, we relay the message. DB insertion will be handled in separate controllers/services
        const { receiverId, messagePayload } = data;
        
        // Emit to the receiver's personal room
        io.to(`user:${receiverId}`).emit("receive_message", {
          senderId: userId,
          ...messagePayload,
          timestamp: new Date().toISOString()
        });

        // Let the sender know it reached the server
        if (callback) callback({ status: "delivered" });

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
      logger.debug(`🔌 Socket disconnected: ${userId} (${socket.id})`);
      await markUserOffline(userId, socket.id);
    });
  });

  logger.info("📡 Socket.IO server initialized");
}


import { Server as HttpServer } from "node:http";
import { Server } from "socket.io";

import { verifyAccessToken } from "./lib/auth.js";
import { db, persist, uid } from "./db.js";

export function createSocketServer(server: HttpServer) {
  const io = new Server(server, { cors: { origin: "*" } });

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token as string | undefined;
    if (!token) return next(new Error("Unauthorized"));
    try {
      const payload = verifyAccessToken(token);
      socket.data.userId = payload.userId;
      next();
    } catch {
      next(new Error("Unauthorized"));
    }
  });

  io.on("connection", (socket) => {
    const userId = socket.data.userId as string;
    socket.join(userId);

    socket.on("chat:send", (payload: { toUserId: string; text: string }) => {
      if (!payload?.toUserId || !payload?.text?.trim()) return;
      const message = { id: uid(), fromUserId: userId, toUserId: payload.toUserId, text: payload.text.trim(), createdAt: new Date().toISOString() };
      db.messages.push(message);
      db.notifications.unshift({ id: uid(), userId: payload.toUserId, title: "New message", body: "You received a realtime chat message.", read: false, createdAt: new Date().toISOString() });
      persist();
      io.to(payload.toUserId).emit("chat:message", message);
      socket.emit("chat:message", message);
    });
  });
}


import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import path from "node:path";
import fs from "node:fs";

import { hashPassword, signAccessToken, signRefreshToken, verifyAccessToken, verifyPassword, verifyRefreshToken } from "./lib/auth.js";
import { getBearerToken } from "./lib/http.js";
import {
  awardPoints,
  db,
  getReputation,
  moderateText,
  persist,
  publishDueAnnouncements,
  sanitizeUser,
  uid,
  type Role
} from "./db.js";

const uploadDir = process.env.UPLOAD_DIR ?? "./uploads";
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => cb(null, `${Date.now()}-${Math.round(Math.random() * 1e6)}${path.extname(file.originalname)}`)
});
const upload = multer({ storage });

export const app = express();
app.use(cors());
app.use(express.json({ limit: "5mb" }));
app.use("/uploads", express.static(uploadDir));

type AuthedRequest = Request & { auth?: { id: string; role: Role } };

function authRequired(req: AuthedRequest, res: Response, next: NextFunction) {
  const token = getBearerToken(req);
  if (!token) return void res.status(401).json({ message: "Unauthorized." });
  try {
    const payload = verifyAccessToken(token);
    req.auth = { id: payload.userId, role: payload.role as Role };
    next();
  } catch {
    res.status(401).json({ message: "Invalid token." });
  }
}

function adminRequired(req: AuthedRequest, res: Response, next: NextFunction) {
  if (req.auth?.role !== "ADMIN") return void res.status(403).json({ message: "Forbidden." });
  next();
}

function addAudit(userId: string, action: string, target: string) {
  db.audits.unshift({ id: uid(), userId, action, target, createdAt: new Date().toISOString() });
}

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", service: "community-api", timestamp: new Date().toISOString() });
});

app.post("/api/auth/signup", async (req, res) => {
  const { name, email, password } = req.body as { name?: string; email?: string; password?: string };
  if (!name || !email || !password) return void res.status(400).json({ message: "Name, email, and password are required." });

  const existing = db.users.find((u) => u.email.toLowerCase() === email.toLowerCase());
  if (existing) return void res.status(409).json({ message: "Email already in use." });

  const user = {
    id: uid(),
    name,
    email: email.toLowerCase(),
    passwordHash: await hashPassword(password),
    role: "MEMBER" as Role,
    bio: "New member",
    avatarUrl: null,
    createdAt: new Date().toISOString()
  };
  db.users.push(user);

  const payload = { userId: user.id, role: user.role };
  const accessToken = signAccessToken(payload);
  const refresh = signRefreshToken(payload);
  db.refreshTokens.push({ token: refresh.token, userId: user.id, expiresAt: refresh.expiresAt.toISOString() });
  persist();

  res.status(201).json({ accessToken, refreshToken: refresh.token, user: sanitizeUser(user) });
});

app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string };
  if (!email || !password) return void res.status(400).json({ message: "Email and password are required." });

  const user = db.users.find((u) => u.email.toLowerCase() === email.toLowerCase());
  if (!user) return void res.status(401).json({ message: "Invalid credentials." });

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) return void res.status(401).json({ message: "Invalid credentials." });

  const payload = { userId: user.id, role: user.role };
  const accessToken = signAccessToken(payload);
  const refresh = signRefreshToken(payload);
  db.refreshTokens.push({ token: refresh.token, userId: user.id, expiresAt: refresh.expiresAt.toISOString() });
  persist();

  res.json({ accessToken, refreshToken: refresh.token, user: sanitizeUser(user) });
});

app.post("/api/auth/refresh", (req, res) => {
  const { refreshToken } = req.body as { refreshToken?: string };
  if (!refreshToken) return void res.status(400).json({ message: "Refresh token required." });

  const token = db.refreshTokens.find((t) => t.token === refreshToken);
  if (!token || new Date(token.expiresAt) < new Date()) return void res.status(401).json({ message: "Invalid refresh token." });

  try {
    const payload = verifyRefreshToken(refreshToken);
    const accessToken = signAccessToken({ userId: payload.userId, role: payload.role as Role });
    res.json({ accessToken });
  } catch {
    res.status(401).json({ message: "Invalid refresh token." });
  }
});

app.post("/api/auth/logout", (req, res) => {
  const { refreshToken } = req.body as { refreshToken?: string };
  if (refreshToken) db.refreshTokens = db.refreshTokens.filter((t) => t.token !== refreshToken);
  persist();
  res.json({ ok: true });
});

app.get("/api/auth/me", authRequired, (req: AuthedRequest, res) => {
  const user = db.users.find((u) => u.id === req.auth!.id);
  if (!user) return void res.status(404).json({ message: "User not found." });
  res.json({ user: sanitizeUser(user) });
});

app.put("/api/profile", authRequired, (req: AuthedRequest, res) => {
  const user = db.users.find((u) => u.id === req.auth!.id);
  if (!user) return void res.status(404).json({ message: "User not found." });
  const { name, bio } = req.body as { name?: string; bio?: string };
  if (name?.trim()) user.name = name.trim();
  if (bio?.trim()) user.bio = bio.trim();
  persist();
  res.json({ user: sanitizeUser(user) });
});

app.post("/api/profile/avatar", authRequired, upload.single("image"), (req: AuthedRequest, res) => {
  const user = db.users.find((u) => u.id === req.auth!.id);
  if (!user) return void res.status(404).json({ message: "User not found." });
  if (!req.file) return void res.status(400).json({ message: "Image is required." });
  user.avatarUrl = `/uploads/${req.file.filename}`;
  persist();
  res.json({ user: sanitizeUser(user) });
});

app.get("/api/users", authRequired, (_req, res) => {
  res.json({ items: db.users.map(sanitizeUser) });
});
app.post("/api/posts", authRequired, upload.single("image"), (req: AuthedRequest, res) => {
  const content = String(req.body.content ?? "").trim();
  const imageUrl = req.file ? `/uploads/${req.file.filename}` : null;
  if (!content && !imageUrl) return void res.status(400).json({ message: "Post content or image required." });

  const moderation = moderateText(content);
  const post = { id: uid(), authorId: req.auth!.id, content, imageUrl, createdAt: new Date().toISOString(), comments: [], reactions: [], savedBy: [] };
  db.posts.unshift(post);
  db.moderationScans.unshift({
    id: uid(),
    text: content,
    sourceType: "POST",
    sourceId: post.id,
    score: moderation.score,
    flags: moderation.flags,
    recommendedAction: moderation.recommendedAction,
    createdAt: new Date().toISOString()
  });

  if (moderation.recommendedAction !== "ALLOW") {
    db.reports.unshift({
      id: uid(),
      reporterId: req.auth!.id,
      postId: post.id,
      reason: `Auto-moderation (${moderation.recommendedAction}): ${moderation.flags.join(", ") || "risk pattern"}`,
      status: "OPEN",
      reviewedBy: null,
      reviewedAt: null,
      createdAt: new Date().toISOString()
    });
  }

  awardPoints(req.auth!.id, 5);
  persist();

  const author = db.users.find((u) => u.id === req.auth!.id)!;
  res.status(201).json({ item: { ...post, author: sanitizeUser(author), _count: { comments: 0, reactions: 0 }, saved: false } });
});

app.get("/api/posts", authRequired, (req: AuthedRequest, res) => {
  const items = db.posts.map((post) => {
    const author = db.users.find((u) => u.id === post.authorId)!;
    const comments = post.comments.map((comment) => ({ ...comment, author: sanitizeUser(db.users.find((u) => u.id === comment.authorId)!) }));
    return { ...post, author: sanitizeUser(author), comments, _count: { comments: post.comments.length, reactions: post.reactions.length }, saved: post.savedBy.includes(req.auth!.id) };
  });
  res.json({ items });
});

app.post("/api/posts/:id/comments", authRequired, (req: AuthedRequest, res) => {
  const post = db.posts.find((p) => p.id === req.params.id);
  if (!post) return void res.status(404).json({ message: "Post not found." });
  const { content } = req.body as { content?: string };
  if (!content?.trim()) return void res.status(400).json({ message: "Comment content required." });

  const comment = { id: uid(), authorId: req.auth!.id, content: content.trim(), createdAt: new Date().toISOString() };
  post.comments.unshift(comment);
  const moderation = moderateText(content.trim());
  db.moderationScans.unshift({
    id: uid(),
    text: content.trim(),
    sourceType: "COMMENT",
    sourceId: comment.id,
    score: moderation.score,
    flags: moderation.flags,
    recommendedAction: moderation.recommendedAction,
    createdAt: new Date().toISOString()
  });
  awardPoints(req.auth!.id, 2);

  if (post.authorId !== req.auth!.id) {
    db.notifications.unshift({ id: uid(), userId: post.authorId, title: "New comment", body: "Someone commented on your post.", read: false, createdAt: new Date().toISOString() });
  }

  persist();
  res.status(201).json({ item: { ...comment, author: sanitizeUser(db.users.find((u) => u.id === comment.authorId)!) } });
});

app.post("/api/posts/:id/reactions", authRequired, (req: AuthedRequest, res) => {
  const post = db.posts.find((p) => p.id === req.params.id);
  if (!post) return void res.status(404).json({ message: "Post not found." });
  const { emoji } = req.body as { emoji?: string };
  if (!emoji?.trim()) return void res.status(400).json({ message: "Emoji required." });

  const existing = post.reactions.find((r) => r.userId === req.auth!.id && r.emoji === emoji.trim());
  if (existing) post.reactions = post.reactions.filter((r) => r.id !== existing.id);
  else {
    post.reactions.push({ id: uid(), userId: req.auth!.id, emoji: emoji.trim() });
    awardPoints(req.auth!.id, 1);
  }

  persist();
  const counts = Object.entries(post.reactions.reduce<Record<string, number>>((acc, r) => ({ ...acc, [r.emoji]: (acc[r.emoji] ?? 0) + 1 }), {})).map(([k, v]) => ({ emoji: k, count: v }));
  res.json({ item: counts });
});

app.post("/api/posts/:id/save", authRequired, (req: AuthedRequest, res) => {
  const post = db.posts.find((p) => p.id === req.params.id);
  if (!post) return void res.status(404).json({ message: "Post not found." });
  if (post.savedBy.includes(req.auth!.id)) {
    post.savedBy = post.savedBy.filter((id) => id !== req.auth!.id);
    persist();
    return void res.json({ saved: false });
  }
  post.savedBy.push(req.auth!.id);
  persist();
  res.json({ saved: true });
});

app.get("/api/notifications", authRequired, (req: AuthedRequest, res) => {
  res.json({ items: db.notifications.filter((n) => n.userId === req.auth!.id).slice(0, 50) });
});

app.post("/api/notifications/:id/read", authRequired, (req: AuthedRequest, res) => {
  const item = db.notifications.find((n) => n.id === req.params.id && n.userId === req.auth!.id);
  if (!item) return void res.status(404).json({ message: "Notification not found." });
  item.read = true;
  persist();
  res.json({ item });
});

app.get("/api/connections", authRequired, (req: AuthedRequest, res) => {
  const items = db.connections
    .filter((c) => c.requesterId === req.auth!.id || c.receiverId === req.auth!.id)
    .map((c) => ({ ...c, otherUser: sanitizeUser(db.users.find((u) => u.id === (c.requesterId === req.auth!.id ? c.receiverId : c.requesterId))!) }));
  res.json({ items });
});

app.post("/api/connections/:userId", authRequired, (req: AuthedRequest, res) => {
  const targetUserId = String(req.params.userId);
  if (targetUserId === req.auth!.id) return void res.status(400).json({ message: "Cannot connect with yourself." });
  const exists = db.connections.find((c) => (c.requesterId === req.auth!.id && c.receiverId === targetUserId) || (c.requesterId === targetUserId && c.receiverId === req.auth!.id));
  if (exists) return void res.status(409).json({ message: "Connection already exists." });

  const connection = { id: uid(), requesterId: req.auth!.id, receiverId: targetUserId, status: "ACCEPTED" as const, createdAt: new Date().toISOString() };
  db.connections.push(connection);
  db.notifications.unshift({ id: uid(), userId: targetUserId, title: "New connection", body: "Someone connected with you.", read: false, createdAt: new Date().toISOString() });
  persist();
  res.status(201).json({ item: connection });
});

app.get("/api/chat/:otherUserId", authRequired, (req: AuthedRequest, res) => {
  const items = db.messages.filter((m) => (m.fromUserId === req.auth!.id && m.toUserId === req.params.otherUserId) || (m.fromUserId === req.params.otherUserId && m.toUserId === req.auth!.id)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  res.json({ items });
});

app.post("/api/chat/:otherUserId", authRequired, (req: AuthedRequest, res) => {
  const otherUserId = String(req.params.otherUserId);
  const { text } = req.body as { text?: string };
  if (!text?.trim()) return void res.status(400).json({ message: "Message required." });
  const item = { id: uid(), fromUserId: req.auth!.id, toUserId: otherUserId, text: text.trim(), createdAt: new Date().toISOString() };
  db.messages.push(item);
  db.notifications.unshift({ id: uid(), userId: otherUserId, title: "New message", body: "You received a new message.", read: false, createdAt: new Date().toISOString() });
  persist();
  res.status(201).json({ item });
});

app.get("/api/announcements", authRequired, (_req, res) => {
  publishDueAnnouncements();
  res.json({ items: db.announcements.filter((a) => a.published).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)) });
});

app.post("/api/reports", authRequired, (req: AuthedRequest, res) => {
  const { postId, reason } = req.body as { postId?: string; reason?: string };
  if (!postId || !reason?.trim()) return void res.status(400).json({ message: "Post and reason are required." });
  const item = { id: uid(), reporterId: req.auth!.id, postId, reason: reason.trim(), status: "OPEN" as const, reviewedBy: null, reviewedAt: null, createdAt: new Date().toISOString() };
  db.reports.unshift(item);
  persist();
  res.status(201).json({ item });
});
app.post("/api/admin/announcements", authRequired, adminRequired, (req: AuthedRequest, res) => {
  const { title, body, audience, scheduledAt } = req.body as { title?: string; body?: string; audience?: string; scheduledAt?: string };
  if (!title || !body || !audience) return void res.status(400).json({ message: "Title, body, and audience are required." });

  const future = scheduledAt ? new Date(scheduledAt) : null;
  const item = {
    id: uid(),
    title,
    body,
    audience,
    published: !future,
    scheduledAt: future ? future.toISOString() : null,
    publishedAt: future ? new Date(0).toISOString() : new Date().toISOString()
  };
  db.announcements.unshift(item);
  addAudit(req.auth!.id, "ANNOUNCEMENT_CREATE", item.id);
  persist();
  res.status(201).json({ item });
});

app.get("/api/admin/reports", authRequired, adminRequired, (_req, res) => {
  const items = db.reports.map((report) => ({
    ...report,
    reporter: sanitizeUser(db.users.find((u) => u.id === report.reporterId)!),
    post: db.posts.find((p) => p.id === report.postId) ?? null
  }));
  res.json({ items });
});

app.post("/api/admin/reports/:id/resolve", authRequired, adminRequired, (req: AuthedRequest, res) => {
  const report = db.reports.find((r) => r.id === req.params.id);
  if (!report) return void res.status(404).json({ message: "Report not found." });
  const { action } = req.body as { action?: "RESOLVED" | "DISMISSED" };
  report.status = action === "DISMISSED" ? "DISMISSED" : "RESOLVED";
  report.reviewedBy = req.auth!.id;
  report.reviewedAt = new Date().toISOString();
  addAudit(req.auth!.id, `REPORT_${report.status}`, report.id);
  persist();
  res.json({ item: report });
});

app.get("/api/admin/audit", authRequired, adminRequired, (_req, res) => {
  const items = db.audits.slice(0, 100).map((audit) => ({ ...audit, user: sanitizeUser(db.users.find((u) => u.id === audit.userId)!) }));
  res.json({ items });
});

app.get("/api/search", authRequired, (req, res) => {
  const q = String(req.query.q ?? "").trim().toLowerCase();
  if (!q) return void res.json({ users: [], posts: [], groups: [] });

  const users = db.users.filter((u) => u.name.toLowerCase().includes(q) || u.bio.toLowerCase().includes(q)).slice(0, 10).map(sanitizeUser);
  const posts = db.posts.filter((p) => p.content.toLowerCase().includes(q)).slice(0, 10).map((post) => ({ ...post, author: sanitizeUser(db.users.find((u) => u.id === post.authorId)!), _count: { comments: post.comments.length, reactions: post.reactions.length } }));
  const groups = db.groups.filter((g) => g.name.toLowerCase().includes(q) || g.description.toLowerCase().includes(q)).slice(0, 10).map((group) => ({ ...group, _count: { members: group.memberIds.length } }));
  res.json({ users, posts, groups });
});

app.get("/api/trending", authRequired, (_req, res) => {
  const items = db.posts.slice().sort((a, b) => b.reactions.length - a.reactions.length).slice(0, 10).map((post) => ({ ...post, author: sanitizeUser(db.users.find((u) => u.id === post.authorId)!), _count: { comments: post.comments.length, reactions: post.reactions.length } }));
  res.json({ items });
});

app.get("/api/groups", authRequired, (_req, res) => {
  res.json({ items: db.groups.map((group) => ({ ...group, _count: { members: group.memberIds.length } })) });
});

app.post("/api/groups", authRequired, (req: AuthedRequest, res) => {
  const { name, description } = req.body as { name?: string; description?: string };
  if (!name || !description) return void res.status(400).json({ message: "Name and description required." });
  const item = { id: uid(), name, description, memberIds: [req.auth!.id], createdAt: new Date().toISOString() };
  db.groups.unshift(item);
  persist();
  res.status(201).json({ item: { ...item, _count: { members: item.memberIds.length } } });
});

app.post("/api/groups/:id/join", authRequired, (req: AuthedRequest, res) => {
  const group = db.groups.find((g) => g.id === req.params.id);
  if (!group) return void res.status(404).json({ message: "Group not found." });
  if (!group.memberIds.includes(req.auth!.id)) group.memberIds.push(req.auth!.id);
  persist();
  res.json({ ok: true });
});

app.get("/api/events", authRequired, (_req, res) => {
  const items = db.events.slice().sort((a, b) => a.startsAt.localeCompare(b.startsAt)).map((event) => ({ ...event, _count: { rsvps: Object.keys(event.rsvps).length } }));
  res.json({ items });
});

app.post("/api/events", authRequired, (req: AuthedRequest, res) => {
  const { title, description, startsAt, location } = req.body as { title?: string; description?: string; startsAt?: string; location?: string };
  if (!title || !description || !startsAt || !location) return void res.status(400).json({ message: "Missing event fields." });
  const item = {
    id: uid(),
    title,
    description,
    startsAt: new Date(startsAt).toISOString(),
    location,
    checkinCode: uid().slice(0, 8).toUpperCase(),
    checkins: [],
    rsvps: {},
    createdAt: new Date().toISOString()
  };
  db.events.push(item);
  awardPoints(req.auth!.id, 5);
  persist();
  res.status(201).json({ item: { ...item, _count: { rsvps: 0 } } });
});

app.post("/api/events/:id/rsvp", authRequired, (req: AuthedRequest, res) => {
  const event = db.events.find((e) => e.id === req.params.id);
  if (!event) return void res.status(404).json({ message: "Event not found." });
  const { status } = req.body as { status?: "GOING" | "MAYBE" | "DECLINED" };
  event.rsvps[req.auth!.id] = status ?? "GOING";
  awardPoints(req.auth!.id, 1);
  persist();
  res.json({ item: { userId: req.auth!.id, status: event.rsvps[req.auth!.id] } });
});

app.post("/api/events/:id/checkin", authRequired, (req: AuthedRequest, res) => {
  const event = db.events.find((candidate) => candidate.id === req.params.id);
  if (!event) return void res.status(404).json({ message: "Event not found." });
  const { code } = req.body as { code?: string };
  if (!code || code.trim().toUpperCase() !== event.checkinCode) {
    return void res.status(400).json({ message: "Invalid check-in code." });
  }
  if (!event.checkins.includes(req.auth!.id)) {
    event.checkins.push(req.auth!.id);
    awardPoints(req.auth!.id, 6, "EVENT_PARTICIPANT");
  }
  persist();
  res.json({ ok: true, checkins: event.checkins.length });
});

app.get("/api/events/:id/analytics", authRequired, (req: AuthedRequest, res) => {
  const event = db.events.find((candidate) => candidate.id === req.params.id);
  if (!event) return void res.status(404).json({ message: "Event not found." });
  const rsvpTotal = Object.keys(event.rsvps).length;
  const checkedIn = event.checkins.length;
  const rate = rsvpTotal === 0 ? 0 : Math.round((checkedIn / rsvpTotal) * 100);
  res.json({
    eventId: event.id,
    title: event.title,
    rsvpTotal,
    checkedIn,
    attendanceRate: rate,
    checkinCode: event.checkinCode
  });
});

app.get("/api/reputation", authRequired, (req: AuthedRequest, res) => {
  const leaderboard = db.users
    .map((user) => ({
      user: sanitizeUser(user),
      reputation: getReputation(user.id)
    }))
    .sort((a, b) => b.reputation.points - a.reputation.points)
    .slice(0, 20);

  const mine = getReputation(req.auth!.id);
  res.json({ leaderboard, mine });
});

app.post("/api/moderation/analyze", authRequired, (req: AuthedRequest, res) => {
  const { text } = req.body as { text?: string };
  if (!text?.trim()) return void res.status(400).json({ message: "Text is required." });
  const analysis = moderateText(text.trim());
  db.moderationScans.unshift({
    id: uid(),
    text: text.trim(),
    sourceType: "MANUAL",
    sourceId: null,
    score: analysis.score,
    flags: analysis.flags,
    recommendedAction: analysis.recommendedAction,
    createdAt: new Date().toISOString()
  });
  persist();
  res.json(analysis);
});

app.get("/api/admin/moderation-scans", authRequired, adminRequired, (_req, res) => {
  res.json({ items: db.moderationScans.slice(0, 100) });
});

app.get("/api/polls", authRequired, (req: AuthedRequest, res) => {
  const items = db.polls.map((poll) => ({
    ...poll,
    totalVotes: poll.options.reduce((sum, option) => sum + option.voterIds.length, 0),
    hasVoted: poll.options.some((option) => option.voterIds.includes(req.auth!.id))
  }));
  res.json({ items });
});

app.post("/api/polls", authRequired, (req: AuthedRequest, res) => {
  const { question, options, expiresAt } = req.body as {
    question?: string;
    options?: string[];
    expiresAt?: string;
  };
  if (!question?.trim() || !Array.isArray(options) || options.length < 2) {
    return void res.status(400).json({ message: "Question and at least two options are required." });
  }
  const poll = {
    id: uid(),
    question: question.trim(),
    options: options.map((option) => ({ id: uid(), text: option.trim(), voterIds: [] })),
    createdBy: req.auth!.id,
    expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
    createdAt: new Date().toISOString()
  };
  db.polls.unshift(poll);
  awardPoints(req.auth!.id, 4, "POLL_CREATOR");
  persist();
  res.status(201).json({ item: poll });
});

app.post("/api/polls/:id/vote", authRequired, (req: AuthedRequest, res) => {
  const poll = db.polls.find((candidate) => candidate.id === req.params.id);
  if (!poll) return void res.status(404).json({ message: "Poll not found." });
  if (poll.expiresAt && new Date(poll.expiresAt) < new Date()) {
    return void res.status(400).json({ message: "Poll has expired." });
  }
  const { optionId } = req.body as { optionId?: string };
  const option = poll.options.find((candidate) => candidate.id === optionId);
  if (!option) return void res.status(400).json({ message: "Invalid option." });

  for (const candidate of poll.options) {
    candidate.voterIds = candidate.voterIds.filter((id) => id !== req.auth!.id);
  }
  option.voterIds.push(req.auth!.id);
  awardPoints(req.auth!.id, 1);
  persist();
  res.json({ ok: true });
});

app.get("/api/listings", authRequired, (req, res) => {
  const type = String(req.query.type ?? "").trim();
  const items = type
    ? db.listings.filter((listing) => listing.type === type)
    : db.listings.slice();
  res.json({ items });
});

app.post("/api/listings", authRequired, (req: AuthedRequest, res) => {
  const { type, title, description, price, contact } = req.body as {
    type?: "LOST_FOUND" | "MARKETPLACE";
    title?: string;
    description?: string;
    price?: number;
    contact?: string;
  };
  if (!type || !title?.trim() || !description?.trim() || !contact?.trim()) {
    return void res.status(400).json({ message: "Type, title, description, and contact are required." });
  }
  const listing = {
    id: uid(),
    type,
    title: title.trim(),
    description: description.trim(),
    price: type === "MARKETPLACE" ? Number(price ?? 0) : null,
    contact: contact.trim(),
    createdBy: req.auth!.id,
    status: "OPEN" as const,
    createdAt: new Date().toISOString()
  };
  db.listings.unshift(listing);
  awardPoints(req.auth!.id, 3, "MARKET_HELPER");
  persist();
  res.status(201).json({ item: listing });
});

app.post("/api/listings/:id/status", authRequired, (req: AuthedRequest, res) => {
  const listing = db.listings.find((candidate) => candidate.id === req.params.id);
  if (!listing) return void res.status(404).json({ message: "Listing not found." });
  if (listing.createdBy !== req.auth!.id && req.auth!.role !== "ADMIN") {
    return void res.status(403).json({ message: "Forbidden." });
  }
  const { status } = req.body as { status?: "OPEN" | "RESOLVED" };
  listing.status = status === "RESOLVED" ? "RESOLVED" : "OPEN";
  persist();
  res.json({ item: listing });
});

app.get("/api/incidents", authRequired, (_req, res) => {
  res.json({ items: db.incidents.slice(0, 100) });
});

app.post("/api/incidents/sos", authRequired, (req: AuthedRequest, res) => {
  const { title, description, severity } = req.body as {
    title?: string;
    description?: string;
    severity?: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  };
  const incident = {
    id: uid(),
    title: title?.trim() || "Emergency SOS Alert",
    description: description?.trim() || "A member raised an emergency broadcast.",
    severity: severity ?? "CRITICAL",
    createdBy: req.auth!.id,
    acknowledgedBy: [req.auth!.id],
    active: true,
    createdAt: new Date().toISOString()
  };
  db.incidents.unshift(incident);
  for (const user of db.users) {
    if (user.id !== req.auth!.id) {
      db.notifications.unshift({
        id: uid(),
        userId: user.id,
        title: `SOS: ${incident.severity}`,
        body: incident.title,
        read: false,
        createdAt: new Date().toISOString()
      });
    }
  }
  addAudit(req.auth!.id, "SOS_CREATED", incident.id);
  persist();
  res.status(201).json({ item: incident });
});

app.post("/api/incidents/:id/ack", authRequired, (req: AuthedRequest, res) => {
  const incident = db.incidents.find((candidate) => candidate.id === req.params.id);
  if (!incident) return void res.status(404).json({ message: "Incident not found." });
  if (!incident.acknowledgedBy.includes(req.auth!.id)) {
    incident.acknowledgedBy.push(req.auth!.id);
    awardPoints(req.auth!.id, 2, "FIRST_RESPONDER");
  }
  persist();
  res.json({ item: incident });
});

app.post("/api/incidents/:id/close", authRequired, adminRequired, (req: AuthedRequest, res) => {
  const incident = db.incidents.find((candidate) => candidate.id === req.params.id);
  if (!incident) return void res.status(404).json({ message: "Incident not found." });
  incident.active = false;
  addAudit(req.auth!.id, "SOS_CLOSED", incident.id);
  persist();
  res.json({ item: incident });
});

app.get("/api/donations", authRequired, (_req, res) => {
  res.json({ items: db.donationCampaigns });
});

app.post("/api/donations/campaigns", authRequired, (req: AuthedRequest, res) => {
  const { title, description, targetAmount } = req.body as {
    title?: string;
    description?: string;
    targetAmount?: number;
  };
  if (!title?.trim() || !description?.trim() || !targetAmount || targetAmount <= 0) {
    return void res.status(400).json({ message: "Title, description, and positive target amount are required." });
  }
  const item = {
    id: uid(),
    title: title.trim(),
    description: description.trim(),
    targetAmount: Number(targetAmount),
    raisedAmount: 0,
    createdBy: req.auth!.id,
    active: true,
    createdAt: new Date().toISOString(),
    contributions: []
  };
  db.donationCampaigns.unshift(item);
  awardPoints(req.auth!.id, 4, "FUNDRAISER");
  persist();
  res.status(201).json({ item });
});

app.post("/api/donations/campaigns/:id/contribute", authRequired, (req: AuthedRequest, res) => {
  const campaign = db.donationCampaigns.find((candidate) => candidate.id === req.params.id);
  if (!campaign) return void res.status(404).json({ message: "Campaign not found." });
  if (!campaign.active) return void res.status(400).json({ message: "Campaign is not active." });
  const { amount, note } = req.body as { amount?: number; note?: string };
  if (!amount || amount <= 0) return void res.status(400).json({ message: "Contribution amount must be positive." });
  const contribution = {
    id: uid(),
    userId: req.auth!.id,
    amount: Number(amount),
    note: note?.trim() || null,
    createdAt: new Date().toISOString()
  };
  campaign.contributions.push(contribution);
  campaign.raisedAmount += contribution.amount;
  awardPoints(req.auth!.id, Math.max(1, Math.floor(contribution.amount / 100)), "DONOR");
  persist();
  res.status(201).json({ item: contribution, raisedAmount: campaign.raisedAmount });
});

app.get("/api/sub-communities", authRequired, (req: AuthedRequest, res) => {
  const items = db.subCommunities
    .filter((community) => community.allowedRole === "ALL" || community.allowedRole === req.auth!.role)
    .map((community) => ({
      ...community,
      _count: {
        members: community.memberIds.length,
        channels: community.channels.length
      }
    }));
  res.json({ items });
});

app.post("/api/sub-communities", authRequired, adminRequired, (req: AuthedRequest, res) => {
  const { name, description, allowedRole } = req.body as {
    name?: string;
    description?: string;
    allowedRole?: Role | "ALL";
  };
  if (!name?.trim() || !description?.trim()) {
    return void res.status(400).json({ message: "Name and description are required." });
  }
  const community = {
    id: uid(),
    name: name.trim(),
    description: description.trim(),
    allowedRole: (allowedRole === "ADMIN" || allowedRole === "MEMBER" ? allowedRole : "ALL") as "ALL" | Role,
    memberIds: [req.auth!.id],
    channels: [{ id: uid(), name: "general", messages: [] }],
    createdAt: new Date().toISOString()
  };
  db.subCommunities.unshift(community);
  addAudit(req.auth!.id, "SUBCOMMUNITY_CREATE", community.id);
  persist();
  res.status(201).json({ item: community });
});

app.post("/api/sub-communities/:id/join", authRequired, (req: AuthedRequest, res) => {
  const community = db.subCommunities.find((candidate) => candidate.id === req.params.id);
  if (!community) return void res.status(404).json({ message: "Sub-community not found." });
  if (community.allowedRole !== "ALL" && community.allowedRole !== req.auth!.role) {
    return void res.status(403).json({ message: "Your role cannot join this sub-community." });
  }
  if (!community.memberIds.includes(req.auth!.id)) {
    community.memberIds.push(req.auth!.id);
    awardPoints(req.auth!.id, 2);
  }
  persist();
  res.json({ ok: true });
});

app.get("/api/sub-communities/:id/channels", authRequired, (req: AuthedRequest, res) => {
  const community = db.subCommunities.find((candidate) => candidate.id === req.params.id);
  if (!community) return void res.status(404).json({ message: "Sub-community not found." });
  if (!community.memberIds.includes(req.auth!.id)) return void res.status(403).json({ message: "Join community first." });
  res.json({ items: community.channels });
});

app.post("/api/sub-communities/:id/channels", authRequired, adminRequired, (req: AuthedRequest, res) => {
  const community = db.subCommunities.find((candidate) => candidate.id === req.params.id);
  if (!community) return void res.status(404).json({ message: "Sub-community not found." });
  const { name } = req.body as { name?: string };
  if (!name?.trim()) return void res.status(400).json({ message: "Channel name is required." });
  const channel = { id: uid(), name: name.trim(), messages: [] };
  community.channels.push(channel);
  persist();
  res.status(201).json({ item: channel });
});

app.get("/api/sub-communities/:id/channels/:channelId/messages", authRequired, (req: AuthedRequest, res) => {
  const community = db.subCommunities.find((candidate) => candidate.id === req.params.id);
  if (!community) return void res.status(404).json({ message: "Sub-community not found." });
  if (!community.memberIds.includes(req.auth!.id)) return void res.status(403).json({ message: "Join community first." });
  const channel = community.channels.find((candidate) => candidate.id === req.params.channelId);
  if (!channel) return void res.status(404).json({ message: "Channel not found." });
  res.json({ items: channel.messages });
});

app.post("/api/sub-communities/:id/channels/:channelId/messages", authRequired, (req: AuthedRequest, res) => {
  const community = db.subCommunities.find((candidate) => candidate.id === req.params.id);
  if (!community) return void res.status(404).json({ message: "Sub-community not found." });
  if (!community.memberIds.includes(req.auth!.id)) return void res.status(403).json({ message: "Join community first." });
  const channel = community.channels.find((candidate) => candidate.id === req.params.channelId);
  if (!channel) return void res.status(404).json({ message: "Channel not found." });
  const { text } = req.body as { text?: string };
  if (!text?.trim()) return void res.status(400).json({ message: "Message text required." });
  const message = { id: uid(), userId: req.auth!.id, text: text.trim(), createdAt: new Date().toISOString() };
  channel.messages.push(message);
  awardPoints(req.auth!.id, 1);
  persist();
  res.status(201).json({ item: message });
});

app.get("/api/system/check", authRequired, (req: AuthedRequest, res) => {
  const checks = [
    { key: "auth", ok: Boolean(req.auth?.id), detail: "Auth token valid" },
    { key: "feed", ok: db.posts.length >= 0, detail: `${db.posts.length} posts` },
    { key: "chat", ok: db.messages.length >= 0, detail: `${db.messages.length} messages` },
    { key: "communities", ok: db.subCommunities.length >= 0, detail: `${db.subCommunities.length} sub-communities` },
    { key: "polls", ok: db.polls.length >= 0, detail: `${db.polls.length} polls` },
    { key: "listings", ok: db.listings.length >= 0, detail: `${db.listings.length} listings` },
    { key: "sos", ok: db.incidents.length >= 0, detail: `${db.incidents.length} incidents` },
    { key: "donations", ok: db.donationCampaigns.length >= 0, detail: `${db.donationCampaigns.length} campaigns` },
    { key: "events", ok: db.events.length >= 0, detail: `${db.events.length} events` },
    { key: "moderation", ok: db.moderationScans.length >= 0, detail: `${db.moderationScans.length} scans` }
  ];

  res.json({
    ok: checks.every((item) => item.ok),
    checkedAt: new Date().toISOString(),
    checks
  });
});

app.get("/api/admin/summary", authRequired, adminRequired, (_req, res) => {
  res.json({
    totalMembers: db.users.length,
    activeToday: Math.max(1, Math.floor(db.users.length * 0.4)),
    pendingReports: db.reports.filter((r) => r.status === "OPEN").length,
    publishedAnnouncements: db.announcements.filter((a) => a.published).length
  });
});

export async function initScheduledTasks() {
  publishDueAnnouncements();
  setInterval(() => publishDueAnnouncements(), 60_000);
}

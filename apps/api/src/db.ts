import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

export type Role = "MEMBER" | "ADMIN";

export type User = {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
  bio: string;
  avatarUrl: string | null;
  createdAt: string;
};

export type RefreshToken = {
  token: string;
  userId: string;
  expiresAt: string;
};

export type Announcement = {
  id: string;
  title: string;
  body: string;
  audience: string;
  published: boolean;
  scheduledAt: string | null;
  publishedAt: string;
};

export type Comment = {
  id: string;
  authorId: string;
  content: string;
  createdAt: string;
};

export type Reaction = {
  id: string;
  userId: string;
  emoji: string;
};

export type Post = {
  id: string;
  authorId: string;
  content: string;
  imageUrl: string | null;
  createdAt: string;
  comments: Comment[];
  reactions: Reaction[];
  savedBy: string[];
};

export type Notification = {
  id: string;
  userId: string;
  title: string;
  body: string;
  read: boolean;
  createdAt: string;
};

export type Message = {
  id: string;
  fromUserId: string;
  toUserId: string;
  text: string;
  createdAt: string;
};

export type Connection = {
  id: string;
  requesterId: string;
  receiverId: string;
  status: "ACCEPTED";
  createdAt: string;
};

export type Report = {
  id: string;
  reporterId: string;
  postId: string;
  reason: string;
  status: "OPEN" | "RESOLVED" | "DISMISSED";
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
};

export type AuditLog = {
  id: string;
  userId: string;
  action: string;
  target: string;
  createdAt: string;
};

export type CommunityGroup = {
  id: string;
  name: string;
  description: string;
  memberIds: string[];
  createdAt: string;
};

export type EventItem = {
  id: string;
  title: string;
  description: string;
  startsAt: string;
  location: string;
  checkinCode: string;
  checkins: string[];
  rsvps: Record<string, "GOING" | "MAYBE" | "DECLINED">;
  createdAt: string;
};

export type Reputation = {
  userId: string;
  points: number;
  badges: string[];
};

export type PollOption = {
  id: string;
  text: string;
  voterIds: string[];
};

export type Poll = {
  id: string;
  question: string;
  options: PollOption[];
  createdBy: string;
  expiresAt: string | null;
  createdAt: string;
};

export type Listing = {
  id: string;
  type: "LOST_FOUND" | "MARKETPLACE";
  title: string;
  description: string;
  price: number | null;
  contact: string;
  createdBy: string;
  status: "OPEN" | "RESOLVED";
  createdAt: string;
};

export type Incident = {
  id: string;
  title: string;
  description: string;
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  createdBy: string;
  acknowledgedBy: string[];
  active: boolean;
  createdAt: string;
};

export type DonationContribution = {
  id: string;
  userId: string;
  amount: number;
  note: string | null;
  createdAt: string;
};

export type DonationCampaign = {
  id: string;
  title: string;
  description: string;
  targetAmount: number;
  raisedAmount: number;
  createdBy: string;
  active: boolean;
  createdAt: string;
  contributions: DonationContribution[];
};

export type ModerationScan = {
  id: string;
  text: string;
  sourceType: "POST" | "COMMENT" | "MANUAL";
  sourceId: string | null;
  score: number;
  flags: string[];
  recommendedAction: "ALLOW" | "REVIEW" | "BLOCK";
  createdAt: string;
};

export type ChannelMessage = {
  id: string;
  userId: string;
  text: string;
  createdAt: string;
};

export type SubCommunityChannel = {
  id: string;
  name: string;
  messages: ChannelMessage[];
};

export type SubCommunity = {
  id: string;
  name: string;
  description: string;
  allowedRole: Role | "ALL";
  memberIds: string[];
  channels: SubCommunityChannel[];
  createdAt: string;
};

export type DataStore = {
  users: User[];
  refreshTokens: RefreshToken[];
  announcements: Announcement[];
  posts: Post[];
  notifications: Notification[];
  messages: Message[];
  connections: Connection[];
  reports: Report[];
  audits: AuditLog[];
  groups: CommunityGroup[];
  events: EventItem[];
  reputations: Reputation[];
  polls: Poll[];
  listings: Listing[];
  incidents: Incident[];
  donationCampaigns: DonationCampaign[];
  moderationScans: ModerationScan[];
  subCommunities: SubCommunity[];
};

const dataDir = path.resolve(process.cwd(), "data");
const dataFile = path.resolve(dataDir, "db.json");

function nowIso() {
  return new Date().toISOString();
}

const emptyStore: DataStore = {
  users: [],
  refreshTokens: [],
  announcements: [],
  posts: [],
  notifications: [],
  messages: [],
  connections: [],
  reports: [],
  audits: [],
  groups: [],
  events: [],
  reputations: [],
  polls: [],
  listings: [],
  incidents: [],
  donationCampaigns: [],
  moderationScans: [],
  subCommunities: []
};

function readStore(): DataStore {
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  if (!fs.existsSync(dataFile)) {
    fs.writeFileSync(dataFile, JSON.stringify(emptyStore, null, 2), "utf8");
    return structuredClone(emptyStore);
  }
  const raw = JSON.parse(fs.readFileSync(dataFile, "utf8")) as Partial<DataStore>;
  const store: DataStore = {
    users: raw.users ?? [],
    refreshTokens: raw.refreshTokens ?? [],
    announcements: raw.announcements ?? [],
    posts: raw.posts ?? [],
    notifications: raw.notifications ?? [],
    messages: raw.messages ?? [],
    connections: raw.connections ?? [],
    reports: raw.reports ?? [],
    audits: raw.audits ?? [],
    groups: raw.groups ?? [],
    events: (raw.events ?? []).map((event) => ({
      ...event,
      checkinCode: event.checkinCode ?? uid().slice(0, 8).toUpperCase(),
      checkins: event.checkins ?? []
    })),
    reputations: raw.reputations ?? [],
    polls: raw.polls ?? [],
    listings: raw.listings ?? [],
    incidents: raw.incidents ?? [],
    donationCampaigns: raw.donationCampaigns ?? [],
    moderationScans: raw.moderationScans ?? [],
    subCommunities: raw.subCommunities ?? []
  };
  return store;
}

export let db = readStore();

export function persist() {
  fs.writeFileSync(dataFile, JSON.stringify(db, null, 2), "utf8");
}

export function uid() {
  return randomUUID();
}

export function sanitizeUser(user: User) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    bio: user.bio,
    avatarUrl: user.avatarUrl,
    createdAt: user.createdAt
  };
}

export function publishDueAnnouncements() {
  const now = new Date();
  let changed = false;
  for (const announcement of db.announcements) {
    if (!announcement.published && announcement.scheduledAt && new Date(announcement.scheduledAt) <= now) {
      announcement.published = true;
      announcement.publishedAt = nowIso();
      changed = true;
    }
  }
  if (changed) {
    persist();
  }
}

export function getReputation(userId: string): Reputation {
  let reputation = db.reputations.find((item) => item.userId === userId);
  if (!reputation) {
    reputation = { userId, points: 0, badges: [] };
    db.reputations.push(reputation);
  }
  return reputation;
}

export function awardPoints(userId: string, points: number, badge?: string) {
  const reputation = getReputation(userId);
  reputation.points += points;
  if (badge && !reputation.badges.includes(badge)) {
    reputation.badges.push(badge);
  }
}

export function moderateText(text: string) {
  const riskyWords = ["abuse", "hate", "threat", "scam", "fraud", "kill", "attack"];
  const lower = text.toLowerCase();
  const flags = riskyWords.filter((word) => lower.includes(word));
  const score = Math.min(100, flags.length * 28 + (lower.includes("http") ? 10 : 0));
  const recommendedAction: "ALLOW" | "REVIEW" | "BLOCK" =
    score >= 70 ? "BLOCK" : score >= 30 ? "REVIEW" : "ALLOW";
  return { score, flags, recommendedAction };
}

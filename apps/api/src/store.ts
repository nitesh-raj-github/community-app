import { randomUUID } from "node:crypto";

export type User = {
  id: string;
  name: string;
  email: string;
  password: string;
  bio: string;
  interests: string[];
  avatarColor: string;
};

export type PublicUser = Omit<User, "password">;

export type Post = {
  id: string;
  authorId: string;
  content: string;
  imageDataUrl?: string;
  createdAt: string;
  likes: number;
  comments: number;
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
  createdAt: string;
};

export type Announcement = {
  id: string;
  title: string;
  body: string;
  audience: string;
  publishedAt: string;
};

export const users: User[] = [
  {
    id: randomUUID(),
    name: "Asha Menon",
    email: "asha@example.com",
    password: "password123",
    bio: "Volunteer coordinator focused on local cleanup drives and civic activities.",
    interests: ["Volunteering", "Community Events", "Environment"],
    avatarColor: "#ffb84d"
  },
  {
    id: randomUUID(),
    name: "Rahul Sharma",
    email: "rahul@example.com",
    password: "password123",
    bio: "Runs creative workshops and helps students connect with mentors.",
    interests: ["Photography", "Mentorship", "Clubs"],
    avatarColor: "#4dd4ac"
  },
  {
    id: randomUUID(),
    name: "Admin Desk",
    email: "admin@example.com",
    password: "admin123",
    bio: "Central administrative account for notices and moderation.",
    interests: ["Safety", "Moderation", "Notices"],
    avatarColor: "#5ba8ff"
  }
];

export const announcements: Announcement[] = [
  {
    id: randomUUID(),
    title: "Town Hall This Saturday",
    body: "Join the open town hall to discuss priorities, budgets, and new community initiatives.",
    audience: "All Members",
    publishedAt: "2026-04-09T10:00:00.000Z"
  },
  {
    id: randomUUID(),
    title: "Profile Verification Reminder",
    body: "Please verify your phone and emergency contact details by the end of this week.",
    audience: "All Members",
    publishedAt: "2026-04-08T07:30:00.000Z"
  }
];

export const posts: Post[] = [
  {
    id: randomUUID(),
    authorId: users[0].id,
    content: "Cleanup drive registration is open. Share your preferred shift.",
    createdAt: "2026-04-09T04:30:00.000Z",
    likes: 18,
    comments: 6
  },
  {
    id: randomUUID(),
    authorId: users[1].id,
    content: "Photography workshop starts Monday. Beginners are welcome.",
    createdAt: "2026-04-08T16:45:00.000Z",
    likes: 22,
    comments: 9
  }
];

export const messages: Message[] = [
  {
    id: randomUUID(),
    fromUserId: users[0].id,
    toUserId: users[1].id,
    text: "Can your club share photos from the cleanup drive?",
    createdAt: "2026-04-09T06:10:00.000Z"
  },
  {
    id: randomUUID(),
    fromUserId: users[1].id,
    toUserId: users[0].id,
    text: "Absolutely, we can also set up a quick media desk.",
    createdAt: "2026-04-09T06:14:00.000Z"
  }
];

export const connections: Connection[] = [
  {
    id: randomUUID(),
    requesterId: users[0].id,
    receiverId: users[1].id,
    createdAt: "2026-04-09T05:00:00.000Z"
  }
];

export const sessions = new Map<string, string>();

export function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    bio: user.bio,
    interests: user.interests,
    avatarColor: user.avatarColor
  };
}

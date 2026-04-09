export type Announcement = {
  id: number;
  title: string;
  body: string;
  audience: string;
  publishedAt: string;
};

export type Post = {
  id: number;
  author: string;
  role: string;
  content: string;
  likes: number;
  comments: number;
  postedAt: string;
};

export const announcements: Announcement[] = [
  {
    id: 1,
    title: "Town Hall on Saturday",
    body: "Join the community town hall to discuss upcoming improvements and events.",
    audience: "All Members",
    publishedAt: "2026-04-08T09:30:00.000Z"
  },
  {
    id: 2,
    title: "Maintenance Window Notice",
    body: "Water supply maintenance is scheduled for Block B between 10 AM and 1 PM.",
    audience: "Residential Members",
    publishedAt: "2026-04-07T14:00:00.000Z"
  }
];

export const posts: Post[] = [
  {
    id: 1,
    author: "Asha Menon",
    role: "Member",
    content: "We are planning a volunteer cleanup drive this weekend. Let us know if you want to join.",
    likes: 24,
    comments: 8,
    postedAt: "2026-04-08T06:15:00.000Z"
  },
  {
    id: 2,
    author: "Rahul Sharma",
    role: "Club Coordinator",
    content: "The photography club has opened registration for the April workshop series.",
    likes: 17,
    comments: 5,
    postedAt: "2026-04-07T16:45:00.000Z"
  },
  {
    id: 3,
    author: "Admin Desk",
    role: "Administrator",
    content: "Please update your profile contact details to receive emergency notices without delay.",
    likes: 31,
    comments: 3,
    postedAt: "2026-04-07T11:00:00.000Z"
  }
];


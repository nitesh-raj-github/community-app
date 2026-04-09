
import { hashPassword } from "./lib/auth.js";
import { db, persist, uid } from "./db.js";

export async function seedIfEmpty() {
  if (db.users.length > 0) return;

  const admin = {
    id: uid(),
    name: "Admin Desk",
    email: "admin@example.com",
    passwordHash: await hashPassword("admin123"),
    role: "ADMIN" as const,
    bio: "Administration and moderation account.",
    avatarUrl: null,
    createdAt: new Date().toISOString()
  };

  const asha = {
    id: uid(),
    name: "Asha Menon",
    email: "asha@example.com",
    passwordHash: await hashPassword("password123"),
    role: "MEMBER" as const,
    bio: "Volunteer coordinator focused on local action.",
    avatarUrl: null,
    createdAt: new Date().toISOString()
  };

  const rahul = {
    id: uid(),
    name: "Rahul Sharma",
    email: "rahul@example.com",
    passwordHash: await hashPassword("password123"),
    role: "MEMBER" as const,
    bio: "Club coordinator for creative programs.",
    avatarUrl: null,
    createdAt: new Date().toISOString()
  };

  db.users.push(admin, asha, rahul);

  db.announcements.push(
    {
      id: uid(),
      title: "Town Hall This Saturday",
      body: "Join the open town hall to discuss upcoming community initiatives.",
      audience: "All Members",
      published: true,
      scheduledAt: null,
      publishedAt: new Date().toISOString()
    },
    {
      id: uid(),
      title: "Profile Verification Reminder",
      body: "Please verify emergency contact details before Friday.",
      audience: "All Members",
      published: true,
      scheduledAt: null,
      publishedAt: new Date().toISOString()
    }
  );

  db.posts.push(
    {
      id: uid(),
      authorId: asha.id,
      content: "Cleanup drive registration is open. Add your preferred timeslot.",
      imageUrl: null,
      createdAt: new Date().toISOString(),
      comments: [],
      reactions: [],
      savedBy: []
    },
    {
      id: uid(),
      authorId: rahul.id,
      content: "Photography workshop starts Monday evening.",
      imageUrl: null,
      createdAt: new Date().toISOString(),
      comments: [],
      reactions: [],
      savedBy: []
    }
  );

  db.groups.push({
    id: uid(),
    name: "Green Action Team",
    description: "Environment and volunteer programs.",
    memberIds: [asha.id, rahul.id],
    createdAt: new Date().toISOString()
  });

  db.events.push({
    id: uid(),
    title: "Community Cleanup",
    description: "Monthly cleanup and awareness walk.",
    startsAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
    location: "Central Park",
    checkinCode: "CHECK123",
    checkins: [],
    rsvps: {},
    createdAt: new Date().toISOString()
  });

  db.reputations.push(
    { userId: admin.id, points: 50, badges: ["ADMIN"] },
    { userId: asha.id, points: 24, badges: ["VOLUNTEER"] },
    { userId: rahul.id, points: 20, badges: ["MENTOR"] }
  );

  db.polls.push({
    id: uid(),
    question: "Which day works best for the monthly community meetup?",
    options: [
      { id: uid(), text: "Saturday", voterIds: [] },
      { id: uid(), text: "Sunday", voterIds: [] },
      { id: uid(), text: "Weekday evening", voterIds: [] }
    ],
    createdBy: admin.id,
    expiresAt: null,
    createdAt: new Date().toISOString()
  });

  db.listings.push(
    {
      id: uid(),
      type: "LOST_FOUND",
      title: "Lost: Blue Backpack",
      description: "Lost near library block yesterday evening.",
      price: null,
      contact: "asha@example.com",
      createdBy: asha.id,
      status: "OPEN",
      createdAt: new Date().toISOString()
    },
    {
      id: uid(),
      type: "MARKETPLACE",
      title: "Study Table for Sale",
      description: "Wooden table in good condition.",
      price: 1200,
      contact: "rahul@example.com",
      createdBy: rahul.id,
      status: "OPEN",
      createdAt: new Date().toISOString()
    }
  );

  db.incidents.push({
    id: uid(),
    title: "Mock Fire Drill Alert",
    description: "This is a practice emergency alert for preparedness.",
    severity: "MEDIUM",
    createdBy: admin.id,
    acknowledgedBy: [admin.id],
    active: true,
    createdAt: new Date().toISOString()
  });

  db.donationCampaigns.push({
    id: uid(),
    title: "Library Renovation Fund",
    description: "Support renovation and new learning resources.",
    targetAmount: 50000,
    raisedAmount: 2500,
    createdBy: admin.id,
    active: true,
    createdAt: new Date().toISOString(),
    contributions: [
      { id: uid(), userId: asha.id, amount: 1000, note: "Happy to support", createdAt: new Date().toISOString() },
      { id: uid(), userId: rahul.id, amount: 1500, note: "For student resources", createdAt: new Date().toISOString() }
    ]
  });

  db.subCommunities.push({
    id: uid(),
    name: "Safety Task Force",
    description: "Focused coordination for emergency readiness and safety.",
    allowedRole: "ALL",
    memberIds: [admin.id, asha.id],
    channels: [
      {
        id: uid(),
        name: "general",
        messages: [
          {
            id: uid(),
            userId: admin.id,
            text: "Welcome to the safety task force channel.",
            createdAt: new Date().toISOString()
          }
        ]
      }
    ],
    createdAt: new Date().toISOString()
  });

  db.audits.push({
    id: uid(),
    userId: admin.id,
    action: "SYSTEM_SEED",
    target: "bootstrap",
    createdAt: new Date().toISOString()
  });

  persist();
}


import { FormEvent, useEffect, useMemo, useState } from "react";
import { io } from "socket.io-client";
import { NavLink, Navigate, Route, Routes, useNavigate } from "react-router-dom";

type Role = "MEMBER" | "ADMIN";
type User = { id: string; name: string; email: string; role: Role; bio: string; avatarUrl: string | null; createdAt: string };
type AuthResponse = { accessToken: string; refreshToken: string; user: User };
type Notification = { id: string; title: string; body: string; read: boolean; createdAt: string };
type Announcement = { id: string; title: string; body: string; audience: string; publishedAt: string };
type Comment = { id: string; content: string; createdAt: string; author: User };
type Post = {
  id: string;
  content: string;
  imageUrl: string | null;
  createdAt: string;
  author: User;
  comments: Comment[];
  _count: { comments: number; reactions: number };
  saved?: boolean;
};
type Message = { id: string; fromUserId: string; toUserId: string; text: string; createdAt: string };
type Group = { id: string; name: string; description: string; _count?: { members: number } };
type EventItem = { id: string; title: string; description: string; location: string; startsAt: string; _count?: { rsvps: number } };
type ReputationEntry = { user: User; reputation: { userId: string; points: number; badges: string[] } };
type Poll = {
  id: string;
  question: string;
  options: { id: string; text: string; voterIds: string[] }[];
  totalVotes: number;
  hasVoted: boolean;
};
type Listing = {
  id: string;
  type: "LOST_FOUND" | "MARKETPLACE";
  title: string;
  description: string;
  price: number | null;
  contact: string;
  status: "OPEN" | "RESOLVED";
};
type Incident = {
  id: string;
  title: string;
  description: string;
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  acknowledgedBy: string[];
  active: boolean;
  createdAt: string;
};
type DonationCampaign = {
  id: string;
  title: string;
  description: string;
  targetAmount: number;
  raisedAmount: number;
  active: boolean;
  createdAt: string;
};
type SubCommunity = {
  id: string;
  name: string;
  description: string;
  allowedRole: "ALL" | Role;
  memberIds: string[];
  channels: { id: string; name: string; messages: { id: string; userId: string; text: string; createdAt: string }[] }[];
  _count?: { members: number; channels: number };
};
type SystemCheck = {
  ok: boolean;
  checkedAt: string;
  checks: { key: string; ok: boolean; detail: string }[];
};
type ThemeName = "aurora" | "ocean" | "sunset";
type TimelineItem = { id: string; type: string; title: string; detail: string; createdAt: string };

const API_BASE_URL = (import.meta.env.VITE_API_URL ?? "http://localhost:4000").replace(/\/+$/, "");
const SOCKET_URL = (import.meta.env.VITE_SOCKET_URL ?? API_BASE_URL).replace(/\/+$/, "");
const API = `${API_BASE_URL}/api`;
const ROOT = API_BASE_URL;

async function api<T>(
  path: string,
  options: RequestInit,
  access: string | null,
  refresh: string | null,
  setTokens: (a: string, r: string) => void,
  logout: () => void
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!(options.body instanceof FormData) && options.body !== undefined) headers.set("Content-Type", "application/json");
  if (access) headers.set("Authorization", `Bearer ${access}`);
  const res = await fetch(`${API}${path}`, { ...options, headers });
  if (res.status === 401 && refresh) {
    const rr = await fetch(`${API}/auth/refresh`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ refreshToken: refresh }) });
    if (rr.ok) {
      const p = (await rr.json()) as { accessToken: string };
      setTokens(p.accessToken, refresh);
      return await api<T>(path, options, p.accessToken, refresh, setTokens, logout);
    }
    logout();
    throw new Error("Session expired");
  }
  if (!res.ok) {
    const p = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new Error(p?.message ?? `Request failed (${res.status})`);
  }
  return (await res.json()) as T;
}

const format = (v: string) => new Date(v).toLocaleString();

function App() {
  const [accessToken, setAccessToken] = useState<string | null>(() => localStorage.getItem("access_token"));
  const [refreshToken, setRefreshToken] = useState<string | null>(() => localStorage.getItem("refresh_token"));
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  function setTokens(access: string, refresh: string) {
    localStorage.setItem("access_token", access);
    localStorage.setItem("refresh_token", refresh);
    setAccessToken(access);
    setRefreshToken(refresh);
  }

  function logout() {
    localStorage.removeItem("access_token");
    localStorage.removeItem("refresh_token");
    setAccessToken(null);
    setRefreshToken(null);
    setUser(null);
  }

  useEffect(() => {
    async function me() {
      if (!accessToken) {
        setLoading(false);
        return;
      }
      try {
        const data = await api<{ user: User }>("/auth/me", { method: "GET" }, accessToken, refreshToken, setTokens, logout);
        setUser(data.user);
      } catch {
        logout();
      } finally {
        setLoading(false);
      }
    }
    void me();
  }, [accessToken]);

  if (loading) return <div className="screen-center">Loading...</div>;

  return (
    <Routes>
      <Route path="/login" element={<Auth mode="login" onAuth={(p) => { setTokens(p.accessToken, p.refreshToken); setUser(p.user); }} />} />
      <Route path="/signup" element={<Auth mode="signup" onAuth={(p) => { setTokens(p.accessToken, p.refreshToken); setUser(p.user); }} />} />
      <Route path="/app/*" element={user && accessToken ? <Shell user={user} access={accessToken} refresh={refreshToken} setTokens={setTokens} logout={logout} onUser={setUser} /> : <Navigate to="/login" replace />} />
      <Route path="*" element={<Navigate to={user ? "/app" : "/login"} replace />} />
    </Routes>
  );
}

function Auth({ mode, onAuth }: { mode: "login" | "signup"; onAuth: (auth: AuthResponse) => void }) {
  const nav = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      const body = mode === "signup" ? { name, email, password } : { email, password };
      const res = await fetch(`${API}/auth/${mode}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!res.ok) {
        const p = (await res.json().catch(() => null)) as { message?: string } | null;
        throw new Error(p?.message ?? "Auth failed");
      }
      const data = (await res.json()) as AuthResponse;
      onAuth(data);
      nav("/app");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Auth failed");
    }
  }

  return (
    <div className="auth-page">
      <form className="auth-card" onSubmit={submit}>
        <p className="eyebrow">Skyreti Community</p>
        <h1>{mode === "login" ? "Login" : "Signup"}</h1>
        {mode === "signup" ? <input placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} required /> : null}
        <input placeholder="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <input placeholder="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        {error ? <p className="error-text">{error}</p> : null}
        <button className="button button--primary" type="submit">{mode === "login" ? "Login" : "Create account"}</button>
        <NavLink to={mode === "login" ? "/signup" : "/login"}>{mode === "login" ? "Need account? Signup" : "Already have account? Login"}</NavLink>
      </form>
    </div>
  );
}
function Shell({ user, access, refresh, setTokens, logout, onUser }: { user: User; access: string; refresh: string | null; setTokens: (a: string, r: string) => void; logout: () => void; onUser: (user: User) => void }) {
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [theme, setTheme] = useState<ThemeName>(() => (localStorage.getItem("ui_theme") as ThemeName) || "aurora");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState("");
  const [onboardingOpen, setOnboardingOpen] = useState<boolean>(() => !localStorage.getItem(`onboard_${user.id}`));
  const unread = useMemo(() => notifications.filter((n) => !n.read).length, [notifications]);

  const commandItems = useMemo(
    () => [
      { label: "Go to Feed", action: () => navigate("/app") },
      { label: "Open Chat", action: () => navigate("/app/chat") },
      { label: "Open Timeline", action: () => navigate("/app/timeline") },
      { label: "Open Trust Center", action: () => navigate("/app/trust-center") },
      { label: "Open Check Everything", action: () => navigate("/app/system-check") },
      { label: "Open Donations", action: () => navigate("/app/donations") },
      { label: "Open SOS", action: () => navigate("/app/sos") }
    ],
    [navigate]
  );

  const filteredCommands = useMemo(
    () => commandItems.filter((item) => item.label.toLowerCase().includes(paletteQuery.trim().toLowerCase())),
    [commandItems, paletteQuery]
  );

  async function loadNotifications() {
    try {
      const data = await api<{ items: Notification[] }>("/notifications", { method: "GET" }, access, refresh, setTokens, logout);
      setNotifications(data.items);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    void loadNotifications();
  }, [access]);

  useEffect(() => {
    localStorage.setItem("ui_theme", theme);
  }, [theme]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  function finishOnboarding() {
    localStorage.setItem(`onboard_${user.id}`, "done");
    setOnboardingOpen(false);
  }

  function runCommand(action: () => void) {
    action();
    setPaletteOpen(false);
    setPaletteQuery("");
  }

  return (
    <div className={`app-shell theme-${theme}`}>
      <nav className="topbar">
        <div><p className="eyebrow">Skyreti Community</p><h2>{user.name}</h2></div>
        <div className="nav-links">
          <NavLink className="nav-link" to="/app" end>Feed</NavLink>
          <NavLink className="nav-link" to="/app/timeline">Timeline</NavLink>
          <NavLink className="nav-link" to="/app/trust-center">Trust Center</NavLink>
          <NavLink className="nav-link" to="/app/chat">Chat</NavLink>
          <NavLink className="nav-link" to="/app/discover">Discover</NavLink>
          <NavLink className="nav-link" to="/app/groups-events">Groups/Events</NavLink>
          <NavLink className="nav-link" to="/app/communities">Sub-Communities</NavLink>
          <NavLink className="nav-link" to="/app/polls">Polls</NavLink>
          <NavLink className="nav-link" to="/app/listings">Listings</NavLink>
          <NavLink className="nav-link" to="/app/sos">SOS</NavLink>
          <NavLink className="nav-link" to="/app/donations">Donations</NavLink>
          <NavLink className="nav-link" to="/app/reputation">Reputation</NavLink>
          <NavLink className="nav-link" to="/app/moderation-ai">AI Moderation</NavLink>
          <NavLink className="nav-link" to="/app/notifications">Notifications ({unread})</NavLink>
          <NavLink className="nav-link" to="/app/profile">Profile</NavLink>
          <NavLink className="nav-link" to="/app/system-check">Check Everything</NavLink>
          {user.role === "ADMIN" ? <NavLink className="nav-link" to="/app/admin">Admin</NavLink> : null}
        </div>
        <div className="topbar__actions">
          <select value={theme} onChange={(event) => setTheme(event.target.value as ThemeName)}>
            <option value="aurora">Aurora Theme</option>
            <option value="ocean">Ocean Theme</option>
            <option value="sunset">Sunset Theme</option>
          </select>
          <button className="button button--ghost" onClick={() => setPaletteOpen(true)}>Command Palette</button>
          <button className="button button--ghost" onClick={logout}>Logout</button>
        </div>
      </nav>

      <Routes>
        <Route path="/" element={<Feed user={user} access={access} refresh={refresh} setTokens={setTokens} logout={logout} />} />
        <Route path="timeline" element={<Timeline access={access} refresh={refresh} setTokens={setTokens} logout={logout} />} />
        <Route path="trust-center" element={<TrustCenter user={user} access={access} refresh={refresh} setTokens={setTokens} logout={logout} />} />
        <Route path="chat" element={<Chat user={user} access={access} refresh={refresh} setTokens={setTokens} logout={logout} />} />
        <Route path="discover" element={<Discover access={access} refresh={refresh} setTokens={setTokens} logout={logout} />} />
        <Route path="groups-events" element={<GroupsEvents access={access} refresh={refresh} setTokens={setTokens} logout={logout} />} />
        <Route path="communities" element={<Communities user={user} access={access} refresh={refresh} setTokens={setTokens} logout={logout} />} />
        <Route path="polls" element={<Polls access={access} refresh={refresh} setTokens={setTokens} logout={logout} />} />
        <Route path="listings" element={<Listings access={access} refresh={refresh} setTokens={setTokens} logout={logout} />} />
        <Route path="sos" element={<Sos user={user} access={access} refresh={refresh} setTokens={setTokens} logout={logout} />} />
        <Route path="donations" element={<Donations access={access} refresh={refresh} setTokens={setTokens} logout={logout} />} />
        <Route path="reputation" element={<Reputation access={access} refresh={refresh} setTokens={setTokens} logout={logout} />} />
        <Route path="moderation-ai" element={<ModerationAI access={access} refresh={refresh} setTokens={setTokens} logout={logout} />} />
        <Route path="notifications" element={<Notifications access={access} refresh={refresh} setTokens={setTokens} logout={logout} onChanged={loadNotifications} />} />
        <Route path="profile" element={<Profile user={user} access={access} refresh={refresh} setTokens={setTokens} logout={logout} onUser={onUser} />} />
        <Route path="system-check" element={<SystemCheckPage access={access} refresh={refresh} setTokens={setTokens} logout={logout} />} />
        <Route path="admin" element={user.role === "ADMIN" ? <Admin access={access} refresh={refresh} setTokens={setTokens} logout={logout} /> : <Navigate to="/app" replace />} />
      </Routes>

      <footer className="app-footer">
        <div>
          <strong>Skyreti Community</strong>
          <p>Safer communication, smarter collaboration, stronger communities.</p>
        </div>
        <div className="app-footer__meta">
          <span>Realtime Chat</span>
          <span>Moderation AI</span>
          <span>SOS Alerts</span>
          <span>Donations</span>
        </div>
      </footer>

      {paletteOpen ? (
        <div className="overlay">
          <div className="modal">
            <h3>Command Palette</h3>
            <input
              autoFocus
              placeholder="Type a command..."
              value={paletteQuery}
              onChange={(event) => setPaletteQuery(event.target.value)}
            />
            <div className="stack-list">
              {filteredCommands.map((item) => (
                <button className="button button--ghost" key={item.label} onClick={() => runCommand(item.action)}>
                  {item.label}
                </button>
              ))}
            </div>
            <button className="button button--primary" onClick={() => setPaletteOpen(false)}>Close</button>
          </div>
        </div>
      ) : null}

      {onboardingOpen ? (
        <div className="overlay">
          <div className="modal">
            <h3>{user.role === "ADMIN" ? "Admin Onboarding" : "Member Onboarding"}</h3>
            {user.role === "ADMIN" ? (
              <ul className="roadmap">
                <li>Create a scheduled announcement from Admin page.</li>
                <li>Review moderation reports in Trust Center/Admin.</li>
                <li>Run Check Everything and verify all services.</li>
              </ul>
            ) : (
              <ul className="roadmap">
                <li>Complete your profile and upload an avatar.</li>
                <li>Join a sub-community and send your first message.</li>
                <li>Vote in polls and check-in to events.</li>
              </ul>
            )}
            <div className="card-actions">
              <button className="button button--ghost" onClick={() => navigate("/app/profile")}>Open Profile</button>
              <button className="button button--ghost" onClick={() => navigate(user.role === "ADMIN" ? "/app/admin" : "/app/communities")}>Open Starter Page</button>
              <button className="button button--primary" onClick={finishOnboarding}>Finish</button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Feed({ user, access, refresh, setTokens, logout }: { user: User; access: string; refresh: string | null; setTokens: (a: string, r: string) => void; logout: () => void }) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [comments, setComments] = useState<Record<string, string>>({});

  async function load() {
    const [p, a] = await Promise.all([
      api<{ items: Post[] }>("/posts", { method: "GET" }, access, refresh, setTokens, logout),
      api<{ items: Announcement[] }>("/announcements", { method: "GET" }, access, refresh, setTokens, logout)
    ]);
    setPosts(p.items);
    setAnnouncements(a.items);
  }

  useEffect(() => { void load(); }, [access]);

  async function createPost(event: FormEvent) {
    event.preventDefault();
    const form = new FormData();
    form.append("content", text);
    if (file) form.append("image", file);
    await api<{ item: Post }>("/posts", { method: "POST", body: form }, access, refresh, setTokens, logout);
    setText("");
    setFile(null);
    await load();
  }

  async function comment(postId: string) {
    const content = comments[postId] ?? "";
    if (!content.trim()) return;
    await api<{ item: Comment }>(`/posts/${postId}/comments`, { method: "POST", body: JSON.stringify({ content }) }, access, refresh, setTokens, logout);
    setComments((prev) => ({ ...prev, [postId]: "" }));
    await load();
  }

  async function react(postId: string, emoji: string) {
    await api<{ item: unknown }>(`/posts/${postId}/reactions`, { method: "POST", body: JSON.stringify({ emoji }) }, access, refresh, setTokens, logout);
    await load();
  }

  async function save(postId: string) {
    await api<{ saved: boolean }>(`/posts/${postId}/save`, { method: "POST" }, access, refresh, setTokens, logout);
    await load();
  }

  async function report(postId: string) {
    await api<{ item: unknown }>("/reports", { method: "POST", body: JSON.stringify({ postId, reason: "Inappropriate content" }) }, access, refresh, setTokens, logout);
    alert("Reported");
  }

  return (
    <main className="dashboard-grid">
      <section className="panel panel--wide">
        <h2>Create post</h2>
        <form className="composer" onSubmit={createPost}>
          <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Share an update" />
          <input type="file" accept="image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <button className="button button--primary" type="submit">Publish</button>
        </form>
      </section>
      <section className="panel">
        <h2>Announcements</h2>
        <div className="stack-list">{announcements.map((item) => <article className="card" key={item.id}><strong>{item.title}</strong><p>{item.body}</p><span>{format(item.publishedAt)}</span></article>)}</div>
      </section>
      <section className="panel panel--wide">
        <h2>Feed</h2>
        <div className="stack-list">
          {posts.map((post) => (
            <article className="card" key={post.id}>
              <div className="card-header"><div><strong>{post.author.name}</strong><p>{format(post.createdAt)}</p></div><span className="meta-pill">{post._count.comments} comments | {post._count.reactions} reactions</span></div>
              <p>{post.content}</p>
              {post.imageUrl ? <img className="post-image" src={`${ROOT}${post.imageUrl}`} alt="post" /> : null}
              <div className="card-actions">
                <button className="button button--ghost" onClick={() => void react(post.id, "??")}>??</button>
                <button className="button button--ghost" onClick={() => void react(post.id, "??")}>??</button>
                <button className="button button--ghost" onClick={() => void save(post.id)}>{post.saved ? "Unsave" : "Save"}</button>
                {post.author.id !== user.id ? <button className="button button--ghost" onClick={() => void report(post.id)}>Report</button> : null}
              </div>
              {post.comments.map((c) => <div className="comment" key={c.id}><strong>{c.author.name}</strong><p>{c.content}</p></div>)}
              <div className="message-form"><input value={comments[post.id] ?? ""} onChange={(e) => setComments((prev) => ({ ...prev, [post.id]: e.target.value }))} placeholder="Comment" /><button className="button button--primary" onClick={() => void comment(post.id)} type="button">Send</button></div>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
function Chat({ user, access, refresh, setTokens, logout }: { user: User; access: string; refresh: string | null; setTokens: (a: string, r: string) => void; logout: () => void }) {
  const [members, setMembers] = useState<User[]>([]);
  const [active, setActive] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");

  useEffect(() => {
    const socket = io(SOCKET_URL, { auth: { token: access } });
    socket.on("chat:message", (msg: Message) => {
      setMessages((prev) => [...prev, msg]);
    });
    return () => {
      socket.disconnect();
    };
  }, [access]);

  useEffect(() => {
    async function loadMembers() {
      const data = await api<{ items: User[] }>("/users", { method: "GET" }, access, refresh, setTokens, logout);
      const filtered = data.items.filter((m) => m.id !== user.id);
      setMembers(filtered);
      if (!active && filtered.length > 0) setActive(filtered[0].id);
    }
    void loadMembers();
  }, [access]);

  useEffect(() => {
    async function loadMessages() {
      if (!active) return;
      const data = await api<{ items: Message[] }>(`/chat/${active}`, { method: "GET" }, access, refresh, setTokens, logout);
      setMessages(data.items);
    }
    void loadMessages();
  }, [active]);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!active || !text.trim()) return;
    await api<{ item: Message }>(`/chat/${active}`, { method: "POST", body: JSON.stringify({ text }) }, access, refresh, setTokens, logout);
    setText("");
  }

  return (
    <main className="chat-layout">
      <section className="panel"><h2>Users</h2><div className="stack-list">{members.map((m) => <button className={active === m.id ? "user-row user-row--active" : "user-row"} key={m.id} onClick={() => setActive(m.id)}>{m.name}</button>)}</div></section>
      <section className="panel panel--chat">
        <h2>Conversation</h2>
        <div className="message-list">{messages.map((m) => <article className={m.fromUserId === user.id ? "message message--mine" : "message"} key={m.id}><p>{m.text}</p><span>{format(m.createdAt)}</span></article>)}</div>
        <form className="message-form" onSubmit={send}><input value={text} onChange={(e) => setText(e.target.value)} placeholder="Message" /><button className="button button--primary" type="submit">Send</button></form>
      </section>
    </main>
  );
}

function Discover({ access, refresh, setTokens, logout }: { access: string; refresh: string | null; setTokens: (a: string, r: string) => void; logout: () => void }) {
  const [query, setQuery] = useState("");
  const [trending, setTrending] = useState<Post[]>([]);
  const [result, setResult] = useState<{ users: User[]; posts: Post[]; groups: Group[] }>({ users: [], posts: [], groups: [] });

  useEffect(() => {
    async function loadTrending() {
      const data = await api<{ items: Post[] }>("/trending", { method: "GET" }, access, refresh, setTokens, logout);
      setTrending(data.items);
    }
    void loadTrending();
  }, [access]);

  async function search(event: FormEvent) {
    event.preventDefault();
    const data = await api<{ users: User[]; posts: Post[]; groups: Group[] }>(`/search?q=${encodeURIComponent(query)}`, { method: "GET" }, access, refresh, setTokens, logout);
    setResult(data);
  }

  return (
    <main className="dashboard-grid">
      <section className="panel panel--wide"><h2>Search</h2><form className="message-form" onSubmit={search}><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search users, posts, groups" /><button className="button button--primary" type="submit">Search</button></form><div className="stack-list">{result.users.map((u) => <div className="card" key={u.id}><strong>{u.name}</strong><p>{u.bio}</p></div>)}{result.groups.map((g) => <div className="card" key={g.id}><strong>{g.name}</strong><p>{g.description}</p></div>)}{result.posts.map((p) => <div className="card" key={p.id}><strong>{p.author.name}</strong><p>{p.content}</p></div>)}</div></section>
      <section className="panel"><h2>Trending</h2><div className="stack-list">{trending.map((p) => <div className="card" key={p.id}><strong>{p.author.name}</strong><p>{p.content}</p><span>{p._count.reactions} reactions</span></div>)}</div></section>
    </main>
  );
}

function GroupsEvents({ access, refresh, setTokens, logout }: { access: string; refresh: string | null; setTokens: (a: string, r: string) => void; logout: () => void }) {
  const [groups, setGroups] = useState<Group[]>([]);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [analytics, setAnalytics] = useState<Record<string, { checkinCode: string; checkedIn: number; attendanceRate: number }>>({});
  const [checkinCode, setCheckinCode] = useState<Record<string, string>>({});
  const [group, setGroup] = useState({ name: "", description: "" });
  const [eventForm, setEventForm] = useState({ title: "", description: "", location: "", startsAt: "" });

  async function load() {
    const [g, e] = await Promise.all([
      api<{ items: Group[] }>("/groups", { method: "GET" }, access, refresh, setTokens, logout),
      api<{ items: EventItem[] }>("/events", { method: "GET" }, access, refresh, setTokens, logout)
    ]);
    setGroups(g.items);
    setEvents(e.items);
    const analyticsPairs = await Promise.all(
      e.items.map(async (event) => {
        const data = await api<{ checkinCode: string; checkedIn: number; attendanceRate: number }>(
          `/events/${event.id}/analytics`,
          { method: "GET" },
          access,
          refresh,
          setTokens,
          logout
        );
        return [event.id, data] as const;
      })
    );
    setAnalytics(Object.fromEntries(analyticsPairs));
  }

  useEffect(() => { void load(); }, [access]);

  async function createGroup(event: FormEvent) {
    event.preventDefault();
    await api<{ item: Group }>("/groups", { method: "POST", body: JSON.stringify(group) }, access, refresh, setTokens, logout);
    setGroup({ name: "", description: "" });
    await load();
  }

  async function createEvent(event: FormEvent) {
    event.preventDefault();
    await api<{ item: EventItem }>("/events", { method: "POST", body: JSON.stringify(eventForm) }, access, refresh, setTokens, logout);
    setEventForm({ title: "", description: "", location: "", startsAt: "" });
    await load();
  }

  async function checkin(eventId: string) {
    await api<{ ok: boolean }>(
      `/events/${eventId}/checkin`,
      { method: "POST", body: JSON.stringify({ code: checkinCode[eventId] ?? "" }) },
      access,
      refresh,
      setTokens,
      logout
    );
    await load();
  }

  return (
    <main className="dashboard-grid">
      <section className="panel"><h2>Create Group</h2><form className="composer" onSubmit={createGroup}><input placeholder="Name" value={group.name} onChange={(e) => setGroup((p) => ({ ...p, name: e.target.value }))} required /><textarea placeholder="Description" value={group.description} onChange={(e) => setGroup((p) => ({ ...p, description: e.target.value }))} required /><button className="button button--primary" type="submit">Create</button></form></section>
      <section className="panel panel--wide"><h2>Groups</h2><div className="stack-list">{groups.map((g) => <article className="card" key={g.id}><strong>{g.name}</strong><p>{g.description}</p><span>{g._count?.members ?? 0} members</span><button className="button button--ghost" onClick={() => void api(`/groups/${g.id}/join`, { method: "POST" }, access, refresh, setTokens, logout)}>Join</button></article>)}</div></section>
      <section className="panel"><h2>Create Event</h2><form className="composer" onSubmit={createEvent}><input placeholder="Title" value={eventForm.title} onChange={(e) => setEventForm((p) => ({ ...p, title: e.target.value }))} required /><textarea placeholder="Description" value={eventForm.description} onChange={(e) => setEventForm((p) => ({ ...p, description: e.target.value }))} required /><input placeholder="Location" value={eventForm.location} onChange={(e) => setEventForm((p) => ({ ...p, location: e.target.value }))} required /><input type="datetime-local" value={eventForm.startsAt} onChange={(e) => setEventForm((p) => ({ ...p, startsAt: e.target.value }))} required /><button className="button button--primary" type="submit">Create</button></form></section>
      <section className="panel panel--wide"><h2>Events</h2><div className="stack-list">{events.map((ev) => <article className="card" key={ev.id}><strong>{ev.title}</strong><p>{ev.description}</p><span>{ev.location} | {format(ev.startsAt)}</span><span>Check-in code: {analytics[ev.id]?.checkinCode ?? "..."}</span><span>Checked in: {analytics[ev.id]?.checkedIn ?? 0} | Attendance: {analytics[ev.id]?.attendanceRate ?? 0}%</span><div className="card-actions"><button className="button button--ghost" onClick={() => void api(`/events/${ev.id}/rsvp`, { method: "POST", body: JSON.stringify({ status: "GOING" }) }, access, refresh, setTokens, logout).then(load)}>Going</button><button className="button button--ghost" onClick={() => void api(`/events/${ev.id}/rsvp`, { method: "POST", body: JSON.stringify({ status: "MAYBE" }) }, access, refresh, setTokens, logout).then(load)}>Maybe</button><button className="button button--ghost" onClick={() => void api(`/events/${ev.id}/rsvp`, { method: "POST", body: JSON.stringify({ status: "DECLINED" }) }, access, refresh, setTokens, logout).then(load)}>Decline</button></div><div className="message-form"><input placeholder="Enter check-in code" value={checkinCode[ev.id] ?? ""} onChange={(e) => setCheckinCode((prev) => ({ ...prev, [ev.id]: e.target.value }))} /><button className="button button--primary" onClick={() => void checkin(ev.id)} type="button">Check-in</button></div></article>)}</div></section>
    </main>
  );
}

function Communities({ user, access, refresh, setTokens, logout }: { user: User; access: string; refresh: string | null; setTokens: (a: string, r: string) => void; logout: () => void }) {
  const [items, setItems] = useState<SubCommunity[]>([]);
  const [selected, setSelected] = useState<SubCommunity | null>(null);
  const [form, setForm] = useState({ name: "", description: "", allowedRole: "ALL" as "ALL" | Role });
  const [message, setMessage] = useState("");

  async function load() {
    const data = await api<{ items: SubCommunity[] }>("/sub-communities", { method: "GET" }, access, refresh, setTokens, logout);
    setItems(data.items);
    if (!selected && data.items.length > 0) {
      setSelected(data.items[0]);
    }
  }

  useEffect(() => {
    void load();
  }, [access]);

  async function create(event: FormEvent) {
    event.preventDefault();
    await api("/sub-communities", { method: "POST", body: JSON.stringify(form) }, access, refresh, setTokens, logout);
    setForm({ name: "", description: "", allowedRole: "ALL" });
    await load();
  }

  async function join(id: string) {
    await api(`/sub-communities/${id}/join`, { method: "POST" }, access, refresh, setTokens, logout);
    await load();
  }

  async function openCommunity(id: string) {
    const channels = await api<{ items: SubCommunity["channels"] }>(
      `/sub-communities/${id}/channels`,
      { method: "GET" },
      access,
      refresh,
      setTokens,
      logout
    );
    const item = items.find((community) => community.id === id);
    if (item) {
      setSelected({ ...item, channels: channels.items });
    }
  }

  async function send() {
    if (!selected || selected.channels.length === 0 || !message.trim()) return;
    await api(
      `/sub-communities/${selected.id}/channels/${selected.channels[0].id}/messages`,
      { method: "POST", body: JSON.stringify({ text: message }) },
      access,
      refresh,
      setTokens,
      logout
    );
    setMessage("");
    await openCommunity(selected.id);
  }

  return (
    <main className="dashboard-grid">
      <section className="panel">
        <h2>Sub-communities</h2>
        <div className="stack-list">
          {items.map((item) => (
            <article className="card" key={item.id}>
              <strong>{item.name}</strong>
              <p>{item.description}</p>
              <span>{item._count?.members ?? item.memberIds.length} members | Role: {item.allowedRole}</span>
              <div className="card-actions">
                <button className="button button--ghost" onClick={() => void join(item.id)}>Join</button>
                <button className="button button--ghost" onClick={() => void openCommunity(item.id)}>Open</button>
              </div>
            </article>
          ))}
        </div>
      </section>
      <section className="panel panel--wide">
        <h2>{selected ? `${selected.name} Channel` : "Select Community"}</h2>
        <div className="stack-list">
          {selected?.channels[0]?.messages.map((item) => (
            <article className="card" key={item.id}>
              <strong>{dbUserName(items, item.userId, user)}</strong>
              <p>{item.text}</p>
              <span>{format(item.createdAt)}</span>
            </article>
          ))}
        </div>
        {selected ? (
          <div className="message-form">
            <input placeholder="Write channel message" value={message} onChange={(event) => setMessage(event.target.value)} />
            <button className="button button--primary" onClick={() => void send()} type="button">Send</button>
          </div>
        ) : null}
      </section>
      {user.role === "ADMIN" ? (
        <section className="panel panel--wide">
          <h2>Create Sub-community</h2>
          <form className="composer" onSubmit={create}>
            <input placeholder="Name" value={form.name} onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))} required />
            <textarea placeholder="Description" value={form.description} onChange={(event) => setForm((prev) => ({ ...prev, description: event.target.value }))} required />
            <select value={form.allowedRole} onChange={(event) => setForm((prev) => ({ ...prev, allowedRole: event.target.value as "ALL" | Role }))}>
              <option value="ALL">All roles</option>
              <option value="MEMBER">Members only</option>
              <option value="ADMIN">Admins only</option>
            </select>
            <button className="button button--primary" type="submit">Create</button>
          </form>
        </section>
      ) : null}
    </main>
  );
}

function Polls({ access, refresh, setTokens, logout }: { access: string; refresh: string | null; setTokens: (a: string, r: string) => void; logout: () => void }) {
  const [items, setItems] = useState<Poll[]>([]);
  const [question, setQuestion] = useState("");
  const [optionsText, setOptionsText] = useState("Option 1, Option 2");

  async function load() {
    const data = await api<{ items: Poll[] }>("/polls", { method: "GET" }, access, refresh, setTokens, logout);
    setItems(data.items);
  }

  useEffect(() => {
    void load();
  }, [access]);

  async function create(event: FormEvent) {
    event.preventDefault();
    const options = optionsText.split(",").map((item) => item.trim()).filter(Boolean);
    await api("/polls", { method: "POST", body: JSON.stringify({ question, options }) }, access, refresh, setTokens, logout);
    setQuestion("");
    setOptionsText("Option 1, Option 2");
    await load();
  }

  async function vote(pollId: string, optionId: string) {
    await api(`/polls/${pollId}/vote`, { method: "POST", body: JSON.stringify({ optionId }) }, access, refresh, setTokens, logout);
    await load();
  }

  return (
    <main className="dashboard-grid">
      <section className="panel">
        <h2>Create Poll</h2>
        <form className="composer" onSubmit={create}>
          <input placeholder="Poll question" value={question} onChange={(event) => setQuestion(event.target.value)} required />
          <textarea placeholder="Comma separated options" value={optionsText} onChange={(event) => setOptionsText(event.target.value)} required />
          <button className="button button--primary" type="submit">Create Poll</button>
        </form>
      </section>
      <section className="panel panel--wide">
        <h2>Polls</h2>
        <div className="stack-list">
          {items.map((item) => (
            <article className="card" key={item.id}>
              <strong>{item.question}</strong>
              <span>Total votes: {item.totalVotes}</span>
              <div className="card-actions">
                {item.options.map((option) => (
                  <button className="button button--ghost" key={option.id} onClick={() => void vote(item.id, option.id)}>
                    {option.text} ({option.voterIds.length})
                  </button>
                ))}
              </div>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}

function Listings({ access, refresh, setTokens, logout }: { access: string; refresh: string | null; setTokens: (a: string, r: string) => void; logout: () => void }) {
  const [items, setItems] = useState<Listing[]>([]);
  const [form, setForm] = useState({
    type: "LOST_FOUND" as "LOST_FOUND" | "MARKETPLACE",
    title: "",
    description: "",
    price: "",
    contact: ""
  });

  async function load() {
    const data = await api<{ items: Listing[] }>("/listings", { method: "GET" }, access, refresh, setTokens, logout);
    setItems(data.items);
  }

  useEffect(() => {
    void load();
  }, [access]);

  async function create(event: FormEvent) {
    event.preventDefault();
    await api(
      "/listings",
      {
        method: "POST",
        body: JSON.stringify({
          ...form,
          price: form.type === "MARKETPLACE" ? Number(form.price || 0) : null
        })
      },
      access,
      refresh,
      setTokens,
      logout
    );
    setForm({ type: "LOST_FOUND", title: "", description: "", price: "", contact: "" });
    await load();
  }

  async function setStatus(id: string, status: "OPEN" | "RESOLVED") {
    await api(`/listings/${id}/status`, { method: "POST", body: JSON.stringify({ status }) }, access, refresh, setTokens, logout);
    await load();
  }

  return (
    <main className="dashboard-grid">
      <section className="panel">
        <h2>Create Listing</h2>
        <form className="composer" onSubmit={create}>
          <select value={form.type} onChange={(event) => setForm((prev) => ({ ...prev, type: event.target.value as "LOST_FOUND" | "MARKETPLACE" }))}>
            <option value="LOST_FOUND">Lost & Found</option>
            <option value="MARKETPLACE">Marketplace</option>
          </select>
          <input placeholder="Title" value={form.title} onChange={(event) => setForm((prev) => ({ ...prev, title: event.target.value }))} required />
          <textarea placeholder="Description" value={form.description} onChange={(event) => setForm((prev) => ({ ...prev, description: event.target.value }))} required />
          {form.type === "MARKETPLACE" ? (
            <input placeholder="Price" type="number" value={form.price} onChange={(event) => setForm((prev) => ({ ...prev, price: event.target.value }))} />
          ) : null}
          <input placeholder="Contact" value={form.contact} onChange={(event) => setForm((prev) => ({ ...prev, contact: event.target.value }))} required />
          <button className="button button--primary" type="submit">Publish Listing</button>
        </form>
      </section>
      <section className="panel panel--wide">
        <h2>Listings</h2>
        <div className="stack-list">
          {items.map((item) => (
            <article className="card" key={item.id}>
              <strong>{item.title} [{item.type}]</strong>
              <p>{item.description}</p>
              <span>Status: {item.status} | Contact: {item.contact}{item.price ? ` | Price: ${item.price}` : ""}</span>
              <div className="card-actions">
                <button className="button button--ghost" onClick={() => void setStatus(item.id, "OPEN")}>Mark Open</button>
                <button className="button button--ghost" onClick={() => void setStatus(item.id, "RESOLVED")}>Mark Resolved</button>
              </div>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}

function Sos({ user, access, refresh, setTokens, logout }: { user: User; access: string; refresh: string | null; setTokens: (a: string, r: string) => void; logout: () => void }) {
  const [items, setItems] = useState<Incident[]>([]);
  const [form, setForm] = useState({ title: "", description: "", severity: "CRITICAL" as Incident["severity"] });

  async function load() {
    const data = await api<{ items: Incident[] }>("/incidents", { method: "GET" }, access, refresh, setTokens, logout);
    setItems(data.items);
  }

  useEffect(() => {
    void load();
  }, [access]);

  async function trigger(event: FormEvent) {
    event.preventDefault();
    await api("/incidents/sos", { method: "POST", body: JSON.stringify(form) }, access, refresh, setTokens, logout);
    setForm({ title: "", description: "", severity: "CRITICAL" });
    await load();
  }

  async function acknowledge(id: string) {
    await api(`/incidents/${id}/ack`, { method: "POST" }, access, refresh, setTokens, logout);
    await load();
  }

  async function close(id: string) {
    await api(`/incidents/${id}/close`, { method: "POST" }, access, refresh, setTokens, logout);
    await load();
  }

  return (
    <main className="dashboard-grid">
      <section className="panel">
        <h2>Trigger SOS</h2>
        <form className="composer" onSubmit={trigger}>
          <input placeholder="Title" value={form.title} onChange={(event) => setForm((prev) => ({ ...prev, title: event.target.value }))} />
          <textarea placeholder="Description" value={form.description} onChange={(event) => setForm((prev) => ({ ...prev, description: event.target.value }))} />
          <select value={form.severity} onChange={(event) => setForm((prev) => ({ ...prev, severity: event.target.value as Incident["severity"] }))}>
            <option value="LOW">LOW</option>
            <option value="MEDIUM">MEDIUM</option>
            <option value="HIGH">HIGH</option>
            <option value="CRITICAL">CRITICAL</option>
          </select>
          <button className="button button--primary" type="submit">Send SOS Alert</button>
        </form>
      </section>
      <section className="panel panel--wide">
        <h2>Incidents</h2>
        <div className="stack-list">
          {items.map((item) => (
            <article className="card" key={item.id}>
              <strong>{item.title} [{item.severity}]</strong>
              <p>{item.description}</p>
              <span>Active: {item.active ? "Yes" : "No"} | Acknowledged: {item.acknowledgedBy.length} | {format(item.createdAt)}</span>
              <div className="card-actions">
                <button className="button button--ghost" onClick={() => void acknowledge(item.id)}>Acknowledge</button>
                {user.role === "ADMIN" && item.active ? <button className="button button--ghost" onClick={() => void close(item.id)}>Close</button> : null}
              </div>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}

function Donations({ access, refresh, setTokens, logout }: { access: string; refresh: string | null; setTokens: (a: string, r: string) => void; logout: () => void }) {
  const [items, setItems] = useState<DonationCampaign[]>([]);
  const [campaign, setCampaign] = useState({ title: "", description: "", targetAmount: "" });
  const [amountByCampaign, setAmountByCampaign] = useState<Record<string, string>>({});

  async function load() {
    const data = await api<{ items: DonationCampaign[] }>("/donations", { method: "GET" }, access, refresh, setTokens, logout);
    setItems(data.items);
  }

  useEffect(() => {
    void load();
  }, [access]);

  async function createCampaign(event: FormEvent) {
    event.preventDefault();
    await api(
      "/donations/campaigns",
      {
        method: "POST",
        body: JSON.stringify({
          title: campaign.title,
          description: campaign.description,
          targetAmount: Number(campaign.targetAmount || 0)
        })
      },
      access,
      refresh,
      setTokens,
      logout
    );
    setCampaign({ title: "", description: "", targetAmount: "" });
    await load();
  }

  async function contribute(campaignId: string) {
    const amount = Number(amountByCampaign[campaignId] || 0);
    if (!amount || amount <= 0) return;
    await api(
      `/donations/campaigns/${campaignId}/contribute`,
      { method: "POST", body: JSON.stringify({ amount }) },
      access,
      refresh,
      setTokens,
      logout
    );
    setAmountByCampaign((prev) => ({ ...prev, [campaignId]: "" }));
    await load();
  }

  return (
    <main className="dashboard-grid">
      <section className="panel">
        <h2>Create Donation Campaign</h2>
        <form className="composer" onSubmit={createCampaign}>
          <input placeholder="Campaign title" value={campaign.title} onChange={(event) => setCampaign((prev) => ({ ...prev, title: event.target.value }))} required />
          <textarea placeholder="Description" value={campaign.description} onChange={(event) => setCampaign((prev) => ({ ...prev, description: event.target.value }))} required />
          <input placeholder="Target amount" type="number" value={campaign.targetAmount} onChange={(event) => setCampaign((prev) => ({ ...prev, targetAmount: event.target.value }))} required />
          <button className="button button--primary" type="submit">Create Campaign</button>
        </form>
      </section>
      <section className="panel panel--wide">
        <h2>Donation Campaigns</h2>
        <div className="stack-list">
          {items.map((item) => (
            <article className="card" key={item.id}>
              <strong>{item.title}</strong>
              <p>{item.description}</p>
              <span>Raised {item.raisedAmount} / {item.targetAmount}</span>
              <div className="message-form">
                <input type="number" placeholder="Contribution amount" value={amountByCampaign[item.id] ?? ""} onChange={(event) => setAmountByCampaign((prev) => ({ ...prev, [item.id]: event.target.value }))} />
                <button className="button button--primary" onClick={() => void contribute(item.id)} type="button">Donate</button>
              </div>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}

function Reputation({ access, refresh, setTokens, logout }: { access: string; refresh: string | null; setTokens: (a: string, r: string) => void; logout: () => void }) {
  const [mine, setMine] = useState<{ userId: string; points: number; badges: string[] } | null>(null);
  const [leaderboard, setLeaderboard] = useState<ReputationEntry[]>([]);

  useEffect(() => {
    async function load() {
      const data = await api<{ mine: { userId: string; points: number; badges: string[] }; leaderboard: ReputationEntry[] }>(
        "/reputation",
        { method: "GET" },
        access,
        refresh,
        setTokens,
        logout
      );
      setMine(data.mine);
      setLeaderboard(data.leaderboard);
    }
    void load();
  }, [access]);

  return (
    <main className="dashboard-grid">
      <section className="panel">
        <h2>My Reputation</h2>
        <div className="card">
          <strong>{mine?.points ?? 0} points</strong>
          <p>Badges: {(mine?.badges ?? []).join(", ") || "None yet"}</p>
        </div>
      </section>
      <section className="panel panel--wide">
        <h2>Leaderboard</h2>
        <div className="stack-list">
          {leaderboard.map((entry) => (
            <article className="card" key={entry.user.id}>
              <strong>{entry.user.name}</strong>
              <p>{entry.reputation.points} points</p>
              <span>{entry.reputation.badges.join(", ") || "No badges"}</span>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}

function ModerationAI({ access, refresh, setTokens, logout }: { access: string; refresh: string | null; setTokens: (a: string, r: string) => void; logout: () => void }) {
  const [text, setText] = useState("");
  const [result, setResult] = useState<{ score: number; flags: string[]; recommendedAction: "ALLOW" | "REVIEW" | "BLOCK" } | null>(null);
  const [scans, setScans] = useState<Array<{ id: string; score: number; flags: string[]; recommendedAction: string; createdAt: string }>>([]);

  async function analyze(event: FormEvent) {
    event.preventDefault();
    const data = await api<{ score: number; flags: string[]; recommendedAction: "ALLOW" | "REVIEW" | "BLOCK" }>(
      "/moderation/analyze",
      { method: "POST", body: JSON.stringify({ text }) },
      access,
      refresh,
      setTokens,
      logout
    );
    setResult(data);
  }

  async function loadScans() {
    try {
      const data = await api<{ items: Array<{ id: string; score: number; flags: string[]; recommendedAction: string; createdAt: string }> }>(
        "/admin/moderation-scans",
        { method: "GET" },
        access,
        refresh,
        setTokens,
        logout
      );
      setScans(data.items);
    } catch {
      setScans([]);
    }
  }

  useEffect(() => {
    void loadScans();
  }, [access]);

  return (
    <main className="dashboard-grid">
      <section className="panel">
        <h2>AI Moderation Assistant</h2>
        <form className="composer" onSubmit={analyze}>
          <textarea placeholder="Paste content to analyze" value={text} onChange={(event) => setText(event.target.value)} />
          <button className="button button--primary" type="submit">Analyze</button>
        </form>
        {result ? (
          <div className="card">
            <strong>Score: {result.score}</strong>
            <p>Action: {result.recommendedAction}</p>
            <span>Flags: {result.flags.join(", ") || "None"}</span>
          </div>
        ) : null}
      </section>
      <section className="panel panel--wide">
        <h2>Recent Moderation Scans</h2>
        <div className="stack-list">
          {scans.map((scan) => (
            <article className="card" key={scan.id}>
              <strong>{scan.recommendedAction}</strong>
              <p>Score: {scan.score}</p>
              <span>{scan.flags.join(", ") || "No flags"} | {format(scan.createdAt)}</span>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}

function SystemCheckPage({ access, refresh, setTokens, logout }: { access: string; refresh: string | null; setTokens: (a: string, r: string) => void; logout: () => void }) {
  const [result, setResult] = useState<SystemCheck | null>(null);

  async function runCheck() {
    const data = await api<SystemCheck>("/system/check", { method: "GET" }, access, refresh, setTokens, logout);
    setResult(data);
  }

  useEffect(() => {
    void runCheck();
  }, [access]);

  return (
    <main className="dashboard-grid">
      <section className="panel panel--wide">
        <h2>System Check</h2>
        <button className="button button--primary" onClick={() => void runCheck()}>Check Everything</button>
        <div className="stack-list">
          <article className="card">
            <strong>Overall: {result?.ok ? "Healthy" : "Issues found"}</strong>
            <span>Checked at: {result ? format(result.checkedAt) : "..."}</span>
          </article>
          {(result?.checks ?? []).map((check) => (
            <article className="card" key={check.key}>
              <strong>{check.key}</strong>
              <p>{check.ok ? "OK" : "FAIL"}</p>
              <span>{check.detail}</span>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}

function dbUserName(communities: SubCommunity[], userId: string, fallbackUser: User) {
  const names = new Map<string, string>();
  for (const community of communities) {
    for (const memberId of community.memberIds) {
      if (!names.has(memberId)) names.set(memberId, memberId.slice(0, 6));
    }
  }
  if (userId === fallbackUser.id) return fallbackUser.name;
  return names.get(userId) ?? "Member";
}

function Timeline({ access, refresh, setTokens, logout }: { access: string; refresh: string | null; setTokens: (a: string, r: string) => void; logout: () => void }) {
  const [items, setItems] = useState<TimelineItem[]>([]);

  useEffect(() => {
    async function load() {
      const [posts, incidents, campaigns, announcements] = await Promise.all([
        api<{ items: Post[] }>("/posts", { method: "GET" }, access, refresh, setTokens, logout),
        api<{ items: Incident[] }>("/incidents", { method: "GET" }, access, refresh, setTokens, logout),
        api<{ items: DonationCampaign[] }>("/donations", { method: "GET" }, access, refresh, setTokens, logout),
        api<{ items: Announcement[] }>("/announcements", { method: "GET" }, access, refresh, setTokens, logout)
      ]);

      const timeline: TimelineItem[] = [
        ...posts.items.map((post) => ({
          id: `post-${post.id}`,
          type: "Post",
          title: `${post.author.name} published an update`,
          detail: post.content || "Image post",
          createdAt: post.createdAt
        })),
        ...incidents.items.map((incident) => ({
          id: `incident-${incident.id}`,
          type: "Incident",
          title: `${incident.severity} incident: ${incident.title}`,
          detail: `${incident.acknowledgedBy.length} acknowledgements`,
          createdAt: incident.createdAt
        })),
        ...campaigns.items.map((campaign) => ({
          id: `donation-${campaign.id}`,
          type: "Donation",
          title: `${campaign.title}`,
          detail: `Raised ${campaign.raisedAmount}/${campaign.targetAmount}`,
          createdAt: campaign.createdAt
        })),
        ...announcements.items.map((announcement) => ({
          id: `announcement-${announcement.id}`,
          type: "Announcement",
          title: announcement.title,
          detail: announcement.body,
          createdAt: announcement.publishedAt
        }))
      ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

      setItems(timeline);
    }
    void load();
  }, [access]);

  return (
    <main className="dashboard-grid">
      <section className="panel panel--wide">
        <h2>Unified Activity Timeline</h2>
        <p className="hint">Posts, incidents, donations, and announcements in one stream.</p>
        <div className="stack-list">
          {items.map((item) => (
            <article className="card" key={item.id}>
              <strong>{item.type}: {item.title}</strong>
              <p>{item.detail}</p>
              <span>{format(item.createdAt)}</span>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}

function TrustCenter({ user, access, refresh, setTokens, logout }: { user: User; access: string; refresh: string | null; setTokens: (a: string, r: string) => void; logout: () => void }) {
  const [incidentStats, setIncidentStats] = useState({ active: 0, acknowledged: 0 });
  const [scanStats, setScanStats] = useState({ total: 0, review: 0, block: 0 });
  const [reportStats, setReportStats] = useState({ total: 0, open: 0, resolved: 0 });

  useEffect(() => {
    async function load() {
      const incidents = await api<{ items: Incident[] }>("/incidents", { method: "GET" }, access, refresh, setTokens, logout);
      const active = incidents.items.filter((item) => item.active).length;
      const acknowledged = incidents.items.reduce((sum, item) => sum + item.acknowledgedBy.length, 0);
      setIncidentStats({ active, acknowledged });

      try {
        const scans = await api<{ items: Array<{ recommendedAction: "ALLOW" | "REVIEW" | "BLOCK" }> }>(
          "/admin/moderation-scans",
          { method: "GET" },
          access,
          refresh,
          setTokens,
          logout
        );
        setScanStats({
          total: scans.items.length,
          review: scans.items.filter((item) => item.recommendedAction === "REVIEW").length,
          block: scans.items.filter((item) => item.recommendedAction === "BLOCK").length
        });
      } catch {
        setScanStats({ total: 0, review: 0, block: 0 });
      }

      try {
        const reports = await api<{ items: Array<{ status: string }> }>(
          "/admin/reports",
          { method: "GET" },
          access,
          refresh,
          setTokens,
          logout
        );
        setReportStats({
          total: reports.items.length,
          open: reports.items.filter((item) => item.status === "OPEN").length,
          resolved: reports.items.filter((item) => item.status === "RESOLVED").length
        });
      } catch {
        setReportStats({ total: 0, open: 0, resolved: 0 });
      }
    }
    void load();
  }, [access]);

  return (
    <main className="dashboard-grid">
      <section className="panel">
        <h2>Trust Center</h2>
        <p className="hint">Transparency and safety indicators for community reliability.</p>
        <div className="stack-list">
          <article className="card"><strong>Incident Response</strong><p>Active incidents: {incidentStats.active}</p><span>Acknowledgements: {incidentStats.acknowledged}</span></article>
          <article className="card"><strong>Moderation AI</strong><p>Total scans: {scanStats.total}</p><span>Review: {scanStats.review} | Block: {scanStats.block}</span></article>
          <article className="card"><strong>Moderation Queue</strong><p>Total reports: {reportStats.total}</p><span>Open: {reportStats.open} | Resolved: {reportStats.resolved}</span></article>
        </div>
      </section>
      <section className="panel panel--wide">
        <h2>Response SLA</h2>
        <div className="stack-list">
          <article className="card"><strong>Critical SOS</strong><p>Target acknowledgement within 5 minutes</p><span>Current posture: {incidentStats.active > 0 ? "Monitoring active incidents" : "Stable"}</span></article>
          <article className="card"><strong>Moderation Reports</strong><p>Target first response within 30 minutes</p><span>Queue health: {reportStats.open > 5 ? "High load" : "Within threshold"}</span></article>
          <article className="card"><strong>Community Updates</strong><p>Target announcement visibility within 10 minutes</p><span>User role: {user.role}</span></article>
        </div>
      </section>
    </main>
  );
}

function Notifications({ access, refresh, setTokens, logout, onChanged }: { access: string; refresh: string | null; setTokens: (a: string, r: string) => void; logout: () => void; onChanged: () => Promise<void> }) {
  const [items, setItems] = useState<Notification[]>([]);

  async function load() {
    const data = await api<{ items: Notification[] }>("/notifications", { method: "GET" }, access, refresh, setTokens, logout);
    setItems(data.items);
  }

  useEffect(() => { void load(); }, [access]);

  async function read(id: string) {
    await api<{ item: Notification }>(`/notifications/${id}/read`, { method: "POST" }, access, refresh, setTokens, logout);
    await load();
    await onChanged();
  }

  return (
    <main className="dashboard-grid">
      <section className="panel panel--wide"><h2>Notifications</h2><div className="stack-list">{items.map((n) => <article className="card" key={n.id}><strong>{n.title}</strong><p>{n.body}</p><span>{format(n.createdAt)}</span>{!n.read ? <button className="button button--ghost" onClick={() => void read(n.id)}>Mark read</button> : null}</article>)}</div></section>
    </main>
  );
}

function Profile({ user, access, refresh, setTokens, logout, onUser }: { user: User; access: string; refresh: string | null; setTokens: (a: string, r: string) => void; logout: () => void; onUser: (u: User) => void }) {
  const [name, setName] = useState(user.name);
  const [bio, setBio] = useState(user.bio);
  const [avatar, setAvatar] = useState<File | null>(null);

  async function save(event: FormEvent) {
    event.preventDefault();
    const data = await api<{ user: User }>("/profile", { method: "PUT", body: JSON.stringify({ name, bio }) }, access, refresh, setTokens, logout);
    onUser(data.user);
    if (avatar) {
      const form = new FormData();
      form.append("image", avatar);
      const avatarData = await api<{ user: User }>("/profile/avatar", { method: "POST", body: form }, access, refresh, setTokens, logout);
      onUser(avatarData.user);
      setAvatar(null);
    }
    alert("Saved");
  }

  return (
    <main className="dashboard-grid">
      <section className="panel panel--wide"><h2>Edit Profile</h2><form className="composer" onSubmit={save}><input value={name} onChange={(e) => setName(e.target.value)} required /><textarea value={bio} onChange={(e) => setBio(e.target.value)} /><input type="file" accept="image/*" onChange={(e) => setAvatar(e.target.files?.[0] ?? null)} /><button className="button button--primary" type="submit">Save</button></form></section>
      <section className="panel"><h2>Preview</h2><div className="card"><strong>{user.name}</strong><p>{user.bio}</p><span>{user.email}</span>{user.avatarUrl ? <img className="post-image" src={`${ROOT}${user.avatarUrl}`} alt="avatar" /> : null}</div></section>
    </main>
  );
}

function Admin({ access, refresh, setTokens, logout }: { access: string; refresh: string | null; setTokens: (a: string, r: string) => void; logout: () => void }) {
  const [reports, setReports] = useState<Array<{ id: string; reason: string; status: string; reporter: User; post: { content: string } }>>([]);
  const [audit, setAudit] = useState<Array<{ id: string; action: string; target: string; createdAt: string; user: User }>>([]);
  const [form, setForm] = useState({ title: "", body: "", audience: "All Members", scheduledAt: "" });

  async function load() {
    const [r, a] = await Promise.all([
      api<{ items: Array<{ id: string; reason: string; status: string; reporter: User; post: { content: string } }> }>("/admin/reports", { method: "GET" }, access, refresh, setTokens, logout),
      api<{ items: Array<{ id: string; action: string; target: string; createdAt: string; user: User }> }>("/admin/audit", { method: "GET" }, access, refresh, setTokens, logout)
    ]);
    setReports(r.items);
    setAudit(a.items);
  }

  useEffect(() => { void load(); }, [access]);

  async function createAnnouncement(event: FormEvent) {
    event.preventDefault();
    await api("/admin/announcements", { method: "POST", body: JSON.stringify({ ...form, scheduledAt: form.scheduledAt ? new Date(form.scheduledAt).toISOString() : undefined }) }, access, refresh, setTokens, logout);
    setForm({ title: "", body: "", audience: "All Members", scheduledAt: "" });
    alert("Announcement created");
  }

  return (
    <main className="dashboard-grid">
      <section className="panel"><h2>New Announcement</h2><form className="composer" onSubmit={createAnnouncement}><input placeholder="Title" value={form.title} onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))} required /><textarea placeholder="Body" value={form.body} onChange={(e) => setForm((p) => ({ ...p, body: e.target.value }))} required /><input placeholder="Audience" value={form.audience} onChange={(e) => setForm((p) => ({ ...p, audience: e.target.value }))} /><input type="datetime-local" value={form.scheduledAt} onChange={(e) => setForm((p) => ({ ...p, scheduledAt: e.target.value }))} /><button className="button button--primary" type="submit">Create</button></form></section>
      <section className="panel panel--wide"><h2>Reports</h2><div className="stack-list">{reports.map((r) => <article className="card" key={r.id}><strong>{r.reason}</strong><p>{r.post.content}</p><span>{r.reporter.name} | {r.status}</span><div className="card-actions"><button className="button button--ghost" onClick={() => void api(`/admin/reports/${r.id}/resolve`, { method: "POST", body: JSON.stringify({ action: "RESOLVED" }) }, access, refresh, setTokens, logout).then(load)}>Resolve</button><button className="button button--ghost" onClick={() => void api(`/admin/reports/${r.id}/resolve`, { method: "POST", body: JSON.stringify({ action: "DISMISSED" }) }, access, refresh, setTokens, logout).then(load)}>Dismiss</button></div></article>)}</div></section>
      <section className="panel panel--wide"><h2>Audit</h2><div className="stack-list">{audit.map((a) => <article className="card" key={a.id}><strong>{a.action}</strong><p>{a.target}</p><span>{a.user.name} | {format(a.createdAt)}</span></article>)}</div></section>
    </main>
  );
}

export default App;

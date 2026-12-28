// Live Location Share API (v1)
// Rooms are kept in module-level memory. On Vercel serverless this means
// rooms can reset on a cold start / new instance. Good enough for v1;
// move to a real database (e.g. Upstash Redis / Supabase) for permanence.
const store = globalThis.__llsStore || (globalThis.__llsStore = { rooms: new Map() });

const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
function roomCode() {
  let code = "";
  do {
    code = Array.from({ length: 6 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join("");
  } while (store.rooms.has(code));
  return code;
}
function rand(n = 24) {
  const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  return Array.from({ length: n }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
}
function clean(s, max) {
  return String(s || "").trim().slice(0, max);
}
function publicMembers(room) {
  return [...room.members.values()].map((m) => ({
    id: m.id,
    name: m.name,
    sharing: m.sharing,
    lat: m.sharing ? m.lat : null,
    lng: m.sharing ? m.lng : null,
    accuracy: m.sharing ? m.accuracy : null,
    updatedAt: m.updatedAt,
  }));
}
function getRoom(code) {
  const room = store.rooms.get(clean(code, 10).toUpperCase());
  if (room && Date.now() - room.createdAt > 24 * 60 * 60 * 1000) {
    store.rooms.delete(room.code);
    return null;
  }
  return room || null;
}
function authMember(room, body) {
  const m = room && room.members.get(clean(body.memberId, 40));
  return m && m.token === body.token ? m : null;
}

export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const body = typeof req.body === "object" && req.body ? req.body : {};
  const action = body.action;

  if (action === "create") {
    const name = clean(body.name, 40);
    const contact = clean(body.contact, 80);
    if (!name || !contact) return res.status(400).json({ error: "Name and phone/email are required" });
    const code = roomCode();
    const member = { id: rand(12), token: rand(), name, contact, sharing: false, lat: null, lng: null, accuracy: null, updatedAt: null };
    const room = { code, createdAt: Date.now(), members: new Map([[member.id, member]]) };
    store.rooms.set(code, room);
    return res.json({ code, memberId: member.id, token: member.token, members: publicMembers(room) });
  }

  const room = getRoom(body.code);
  if (!room) return res.status(404).json({ error: "Room not found. It may have expired — create a new room." });

  if (action === "join") {
    const name = clean(body.name, 40);
    const contact = clean(body.contact, 80);
    if (!name || !contact) return res.status(400).json({ error: "Name and phone/email are required" });
    const member = { id: rand(12), token: rand(), name, contact, sharing: false, lat: null, lng: null, accuracy: null, updatedAt: null };
    room.members.set(member.id, member);
    return res.json({ code: room.code, memberId: member.id, token: member.token, members: publicMembers(room) });
  }

  const me = authMember(room, body);
  if (!me) return res.status(401).json({ error: "Session expired. Please join the room again." });

  if (action === "update") {
    const lat = Number(body.lat), lng = Number(body.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return res.status(400).json({ error: "Invalid location" });
    }
    me.sharing = true;
    me.lat = lat; me.lng = lng;
    me.accuracy = Number.isFinite(Number(body.accuracy)) ? Math.round(Number(body.accuracy)) : null;
    me.updatedAt = Date.now();
    return res.json({ members: publicMembers(room) });
  }

  if (action === "stop") {
    me.sharing = false;
    me.lat = null; me.lng = null; me.accuracy = null;
    me.updatedAt = Date.now();
    return res.json({ members: publicMembers(room) });
  }

  if (action === "get") {
    return res.json({ code: room.code, members: publicMembers(room) });
  }

  return res.status(400).json({ error: "Unknown action" });
}

"use strict";
const $ = (id) => document.getElementById(id);
let mode = "create";
let session = null; // {code, memberId, token, name}
let members = [];
let map = null, markers = {};
let watchId = null, myPos = null, lastSent = 0, pollTimer = null, selectedId = null;

function showError(msg) {
  const e = $("error");
  e.textContent = msg || "";
  e.style.display = msg ? "block" : "none";
}
async function api(payload) {
  const r = await fetch("/api/room", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || "Something went wrong. Please try again.");
  return data;
}
function haversineKm(a, b) {
  const R = 6371, rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function fmtDistance(km) {
  return km < 1 ? Math.round(km * 1000) + " m" : km.toFixed(km < 10 ? 2 : 1) + " km";
}
function fmtAgo(ts) {
  if (!ts) return "never";
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 10) return "just now";
  if (s < 60) return s + " sec ago";
  if (s < 3600) return Math.round(s / 60) + " min ago";
  return Math.round(s / 3600) + " hr ago";
}
function isStale(m) {
  return m.sharing && m.updatedAt && Date.now() - m.updatedAt > 60000;
}

// ---------- home ----------
function setMode(m) {
  mode = m;
  $("tabCreate").classList.toggle("active", m === "create");
  $("tabJoin").classList.toggle("active", m === "join");
  $("joinFields").classList.toggle("hidden", m === "create");
  $("goBtn").textContent = m === "create" ? "Create room" : "Join room";
  $("homeText").textContent = m === "create"
    ? "Create a room and send the link + code to your family. They join and share only if they want to."
    : "Enter the room code you received, then your name and phone/email.";
}
$("tabCreate").onclick = () => setMode("create");
$("tabJoin").onclick = () => setMode("join");

$("goBtn").onclick = async () => {
  showError("");
  const name = $("name").value.trim(), contact = $("contact").value.trim();
  if (!name || !contact) return showError("Please enter your name and phone number or email.");
  const payload = { action: mode, name, contact };
  if (mode === "join") {
    payload.code = $("roomCode").value.trim().toUpperCase();
    if (!payload.code) return showError("Please enter the room code.");
  }
  $("goBtn").disabled = true;
  try {
    const data = await api(payload);
    session = { code: data.code, memberId: data.memberId, token: data.token, name };
    localStorage.setItem("lls-session", JSON.stringify(session));
    members = data.members;
    enterRoom();
  } catch (e) { showError(e.message); }
  $("goBtn").disabled = false;
};

// ---------- room ----------
function enterRoom() {
  $("home").classList.add("hidden");
  $("roomView").classList.remove("hidden");
  $("codeText").textContent = session.code;
  if (!map) {
    map = L.map("map").setView([20.5937, 78.9629], 5);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap contributors",
    }).addTo(map);
  }
  setTimeout(() => map.invalidateSize(), 100);
  render();
  clearInterval(pollTimer);
  pollTimer = setInterval(refresh, 5000);
}
async function refresh() {
  if (!session) return;
  try {
    const data = await api({ action: "get", code: session.code, memberId: session.memberId, token: session.token });
    members = data.members;
    render();
  } catch (e) {
    if (/expired|not found/i.test(e.message)) {
      showError(e.message + " Please create or join a room again.");
      leave(false);
    }
  }
}
function render() {
  // people list
  const box = $("people");
  box.innerHTML = "";
  const sorted = [...members].sort((a, b) => (b.sharing - a.sharing) || a.name.localeCompare(b.name));
  for (const m of sorted) {
    const div = document.createElement("div");
    div.className = "person";
    const badge = !m.sharing
      ? '<span class="badge off">Not sharing</span>'
      : isStale(m)
        ? '<span class="badge stale">Last seen ' + fmtAgo(m.updatedAt) + "</span>"
        : '<span class="badge on">● Live</span>';
    const me = session && m.id === session.memberId ? " (you)" : "";
    div.innerHTML = "<div><b></b><div class='muted'>" +
      (m.sharing ? "Updated " + fmtAgo(m.updatedAt) : "Location not shared") + "</div></div>" + badge;
    div.querySelector("b").textContent = m.name + me;
    div.onclick = () => selectPerson(m.id);
    box.appendChild(div);
  }
  // map markers
  const seen = new Set();
  const bounds = [];
  for (const m of members) {
    if (!m.sharing || m.lat == null) continue;
    seen.add(m.id);
    bounds.push([m.lat, m.lng]);
    if (!markers[m.id]) {
      markers[m.id] = L.marker([m.lat, m.lng]).addTo(map);
      markers[m.id].on("click", () => selectPerson(m.id));
    } else {
      markers[m.id].setLatLng([m.lat, m.lng]);
    }
    markers[m.id].bindPopup("<b>" + m.name.replace(/</g, "&lt;") + "</b><br>Updated " + fmtAgo(m.updatedAt));
  }
  for (const id of Object.keys(markers)) {
    if (!seen.has(id)) { map.removeLayer(markers[id]); delete markers[id]; }
  }
  if (bounds.length && !render._fitted) {
    map.fitBounds(bounds, { padding: [40, 40], maxZoom: 16 });
    render._fitted = true;
  }
  if (selectedId) showDetail(selectedId);
}
function selectPerson(id) {
  selectedId = id;
  const m = members.find((x) => x.id === id);
  if (m && m.sharing && m.lat != null) map.setView([m.lat, m.lng], Math.max(map.getZoom(), 15));
  showDetail(id);
}
function showDetail(id) {
  const m = members.find((x) => x.id === id);
  const d = $("detail");
  if (!m) { d.style.display = "none"; return; }
  d.style.display = "block";
  let html = "<h2></h2>";
  if (!m.sharing || m.lat == null) {
    html += "<p class='muted'>This person is not sharing their location right now.</p>";
  } else {
    html += "<p class='muted'>Last updated " + fmtAgo(m.updatedAt) +
      (m.accuracy ? " · GPS accuracy about " + m.accuracy + " m" : "") + "</p>";
    if (myPos && m.id !== session.memberId) {
      html += "<p><b>Distance from you: " + fmtDistance(haversineKm(myPos, m)) + "</b></p>";
    } else if (m.id === session.memberId) {
      html += "<p class='muted'>This is you.</p>";
    } else {
      html += "<p class='muted'>Start sharing (or allow GPS) to see the distance from you.</p>" +
        "<button class='secondary' id='distBtn' type='button'>Check distance from me</button>";
    }
    html += "<p><a target='_blank' rel='noopener' href='https://www.google.com/maps/dir/?api=1&destination=" +
      m.lat + "," + m.lng + "'>Directions to this person →</a></p>";
  }
  d.innerHTML = html;
  d.querySelector("h2").textContent = m.name + (m.id === session.memberId ? " (you)" : "");
  const btn = $("distBtn");
  if (btn) btn.onclick = () => {
    navigator.geolocation.getCurrentPosition(
      (p) => { myPos = { lat: p.coords.latitude, lng: p.coords.longitude }; showDetail(id); },
      () => showError("GPS permission is needed to check the distance. Please allow location in your browser."),
      { enableHighAccuracy: true, timeout: 15000 }
    );
  };
}

// ---------- sharing ----------
$("consent").onchange = () => { $("startBtn").disabled = !$("consent").checked; };
$("startBtn").onclick = () => {
  showError("");
  if (!navigator.geolocation) return showError("This browser does not support GPS location.");
  $("shareStatus").textContent = "Waiting for GPS permission… please tap Allow.";
  watchId = navigator.geolocation.watchPosition(
    async (p) => {
      myPos = { lat: p.coords.latitude, lng: p.coords.longitude };
      $("startBtn").classList.add("hidden");
      $("stopBtn").classList.remove("hidden");
      $("shareStatus").textContent = "● You are sharing your live location with this room.";
      const now = Date.now();
      if (now - lastSent < 4000) return;
      lastSent = now;
      try {
        const data = await api({
          action: "update", code: session.code, memberId: session.memberId, token: session.token,
          lat: myPos.lat, lng: myPos.lng, accuracy: p.coords.accuracy,
        });
        members = data.members;
        render();
      } catch (e) { showError(e.message); }
    },
    (err) => {
      $("shareStatus").textContent = "You are not sharing right now.";
      showError(err.code === 1
        ? "GPS permission was denied. To share, allow location for this site in your browser settings, then tap Start sharing again."
        : "Could not get your GPS location. Please check that location is ON and try again.");
    },
    { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 }
  );
};
async function stopSharing() {
  if (watchId != null) { navigator.geolocation.clearWatch(watchId); watchId = null; }
  $("stopBtn").classList.add("hidden");
  $("startBtn").classList.remove("hidden");
  $("shareStatus").textContent = "You are not sharing right now.";
  if (session) {
    try {
      const data = await api({ action: "stop", code: session.code, memberId: session.memberId, token: session.token });
      members = data.members; render();
    } catch (e) { /* already stopped locally */ }
  }
}
$("stopBtn").onclick = stopSharing;

$("copyBtn").onclick = async () => {
  const link = location.origin + location.pathname + "?room=" + session.code;
  const text = "Join my Live Location Share room: " + link + "  (Room code: " + session.code + ")";
  try {
    if (navigator.share) { await navigator.share({ title: "Live Location Share", text, url: link }); return; }
    await navigator.clipboard.writeText(text);
    $("copyBtn").textContent = "Copied ✓";
    setTimeout(() => ($("copyBtn").textContent = "Copy invite link"), 2000);
  } catch (e) { showError("Copy failed. Invite link: " + link); }
};
function leave(clearSession = true) {
  stopSharing();
  clearInterval(pollTimer);
  if (clearSession) localStorage.removeItem("lls-session");
  session = null; members = []; selectedId = null; render._fitted = false;
  $("roomView").classList.add("hidden");
  $("home").classList.remove("hidden");
}
$("leaveBtn").onclick = () => leave(true);

// ---------- init ----------
(function init() {
  const params = new URLSearchParams(location.search);
  const room = params.get("room");
  if (room) { setMode("join"); $("roomCode").value = room.toUpperCase(); }
  try {
    const saved = JSON.parse(localStorage.getItem("lls-session") || "null");
    if (saved && saved.code && (!room || room.toUpperCase() === saved.code)) {
      session = saved;
      enterRoom();
      refresh();
    }
  } catch (e) { /* fresh start */ }
})();

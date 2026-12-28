# Live Location Share

A simple, consensual live location sharing web app for family safety.
Create a room, send the link to family, and see each other live on a map —
**only when each person chooses to share.**

Made by Ayush Kumar (GitHub: [Vortex-vibe](https://github.com/Vortex-vibe)).

## How it works

1. One person creates a room and gets a 6-letter room code + invite link.
2. Family members open the link, enter their name and phone/email
   (just for identification — **not verified**, no OTP), and join the room.
3. Nobody is tracked automatically. Each person ticks a consent box,
   taps **Start sharing**, and allows GPS permission in the browser.
4. Everyone who is sharing appears live on the map (Leaflet + OpenStreetMap).
5. Tap a person to see the **distance from you**, last-updated time,
   GPS accuracy, and a Google Maps **Directions** link.
6. **Stop sharing** removes that person's location immediately.
   No location history is kept.

## Privacy

- Location is shared only with explicit consent + browser GPS permission.
- Only people in the same room can see sharing members.
- Stopping sharing clears the stored coordinates right away.
- No history, no background/hidden tracking.

## Limits (v1)

- Sharing works **only while the page is open** and GPS permission is allowed.
  If the page/phone is closed, the last location shows as "last seen".
- Rooms are stored in server memory (Vercel serverless), so a room can
  reset on a cold start, and rooms expire after 24 hours. If a room
  disappears, just create a new one.
- Name + phone/email are not verified (no OTP/login yet).

## Tech

- Static frontend: HTML/CSS/JavaScript, Leaflet + OpenStreetMap tiles.
- Backend: one Vercel serverless function (`api/room.js`) with an
  in-memory room store.
- No build step, no dependencies to install.

## Run locally

```bash
# Option 1: Vercel CLI (runs the API function too)
npm i -g vercel
vercel dev

# Option 2: any static server for the UI only (API calls will fail)
npx serve .
```

## Deploy

Deployed on Vercel as a static site + serverless function.
Push to GitHub and import the repo in Vercel, or run `vercel deploy --prod`.

## Future improvements

- Persistent rooms with a real database (Upstash Redis / Supabase).
- Optional OTP/login verification.
- Arrival alerts ("reached home"), safe-zone notifications.
- PWA install + better background behaviour where browsers allow it.
- Share expiry timer (share for 1 hour, then auto-stop).

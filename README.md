# Drak Karaoke

[![Release](https://img.shields.io/github/v/release/drak905/replit_kara?color=ff1e2d&label=release)](https://github.com/drak905/replit_kara/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](https://github.com/drak905/replit_kara)

Turn any Smart TV and smartphones into a real-time home karaoke system — **no app installation needed**.

- **Product Page (Vietnamese & English):** https://drak905.github.io/replit_kara/
- **Live TV Screen:** https://oke.thinh905.net/tv
- **Mobile Remote:** https://oke.thinh905.net/mobile
- **GitHub Releases:** https://github.com/drak905/replit_kara/releases

<p align="center">
  <img src="./docs/images/hero-banner.png" alt="Drak Karaoke Smart TV and Mobile Controller" width="100%" />
</p>

---

## How It Works (For End Users)

![How Drak Karaoke Works](./docs/images/how-it-works.svg)

1. **Open the TV Screen (`/tv`) & Create a Room**
   Open your Smart TV browser (or a laptop connected to the TV via HDMI) at `/tv` and click **Create Room**. The TV displays a 6-character room code and a scannable QR code.
2. **Scan the QR Code with Any Phone**
   Point your phone camera at the QR code (on the empty welcome screen or anytime in the top-right corner of the TV). Your phone opens `/mobile?room=CODE` automatically with the room pre-filled.
3. **Search, Queue & Sing Together**
   Search YouTube karaoke songs by typing or tapping the microphone button for Vietnamese/English voice search. Tap **`+`** to add songs to the live shared queue—the TV starts playing right away, keeps everyone synced in real time, and celebrates the end of each song with applause and a score!

---

## Features

- **Dual-Screen Design (`/tv` & `/mobile`)**: Obsidian dark theater layout with a 16:9 YouTube IFrame player on TV; high-contrast light touch interface for guests' phones.
- **Persistent QR Join**: Always-available top-right Canvas QR code protected with `color-scheme` and `forced-color-adjust: none` so Android TV / Hisense browsers with Force Dark Mode render crisp black-and-white QR codes.
- **Real-Time WebSocket Sync**: Instant room state, queue updates, device presence (`TV` / `Guest`), playback controls (play, pause, skip, remove), and 25s/30s heartbeats + automatic reconnect across proxies.
- **YouTube Search & API Key Rotation**: Automatically appends `karaoke`, parses ISO-8601 durations, and rotates configured YouTube Data API v3 keys (`GOOGLE_API_KEY`, `GOOGLE_API_KEY_2`, `GOOGLE_API_KEY_3`).
- **Bilingual Vietnamese (`vi` default) & English (`en`)**: Switch UI language in one tap on both TV and Mobile, including localized Web Speech API voice search (`vi-VN` / `en-US`).
- **Production-Ready Docker Stack**: PostgreSQL 16, Node.js 20 + Express 5 + WebSockets, Caddy 2 HTTPS reverse proxy, daily database backup script, and automated unit, integration, and Playwright E2E tests.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 18, TypeScript, Vite, Wouter, TanStack Query, Tailwind CSS, shadcn/ui, `qrcode.react` |
| Backend | Node.js 20, Express 5, `ws` WebSocket server, Zod validation |
| Database | PostgreSQL 16, Drizzle ORM (`shared/schema.ts`), Drizzle Kit |
| Deployment | Multi-stage `Dockerfile`, Docker Compose (`compose.yaml`), Caddy 2 (`Caddyfile`) |
| Testing | Vitest + Supertest (unit, REST API, WebSocket integration), Playwright (Chromium E2E) |

---

## Self-Hosting Quickstart (Docker Compose)

1. **Clone the repository**

   ```bash
   git clone https://github.com/drak905/replit_kara.git drak-karaoke
   cd drak-karaoke
   ```

2. **Configure environment variables**

   ```bash
   cp .env.example .env
   ```

   Edit `.env` with your own values (never commit `.env` to git):

   - `APP_DOMAIN` — Public hostname served by Caddy (for example, `oke.example.com`)
   - `CADDY_BIND_HOST` — Host interface IP for Caddy (default `0.0.0.0`)
   - `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `DATABASE_URL` — PostgreSQL credentials
   - `GOOGLE_API_KEY` (and optional `GOOGLE_API_KEY_2`, `GOOGLE_API_KEY_3`) — YouTube Data API v3 key(s)
   - `SESSION_SECRET` — Strong random string

3. **Build, migrate, and start**

   ```bash
   docker compose up -d --build
   docker compose --profile migrate run --rm migrate
   ```

   Health endpoint: `GET /api/health` returns `200 OK` (`{"status":"ok","db":"connected",...}`) with `Cache-Control: no-store, no-cache, must-revalidate`.

4. **Database backups**

   Use [`scripts/backup-db.sh`](./scripts/backup-db.sh) to dump gzipped PostgreSQL backups cleanly via `docker exec`.

---

## Running Tests

```bash
# TypeScript typecheck
npm run check

# Vitest unit + REST API + WebSocket integration tests (requires DATABASE_URL)
npm test

# Playwright end-to-end tests (requires running app + Chromium)
npm run test:e2e
```

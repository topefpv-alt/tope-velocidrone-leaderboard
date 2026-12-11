# VelociDrone Racing League

A website for VelociDrone pilots with:

- **Public leaderboards** (no login): lap records for each track, pilot rankings and a history of every new PB and record. They refresh every 10 minutes.
- **League racing** (Discord login + admin approval): races in four formats, live brackets, standings, team scoring, a pilot rating and a schedule.
- **Admin tools**: approve or block members, make other admins, create races, enter heat results, manage teams.
- **Discord**: new PBs and records are posted to a channel, and there's an optional bot with slash commands.

It runs free: the site is on GitHub Pages, logins and race data live in Supabase (free tier), and GitHub Actions pulls the leaderboards.

Until Supabase is connected, the site runs in **demo mode**, with fake data and a fake login, so you can click through everything.

## Race formats

| Format | How it works |
|---|---|
| **Bump-up brackets** | Pilots are seeded by qualifying time. The slowest group starts in the bottom bracket (G, F, …). Each bracket races several heats (default 3) and is scored by points. The top pilots (default 2) bump up into the next bracket, where seeded pilots wait for them, all the way to the A final. |
| **Elimination** | Heats of N pilots (default 4) seeded in a snake. The top pilots (default 2) from each heat go through until there's a final. |
| **Points series** | Several rounds (default 4) with line-ups rotated each round. Points for every finish, most points wins. |
| **Time trial** | Fastest lap wins. Seed times can be typed in or pulled from the race's VelociDrone track. |

Any race can be a **team race**: every finish then also scores for the pilot's team. Bracket size, how many bump up or advance, heats per bracket, rounds and the points table (default 10, 7, 5, 3, 2, 1) are set per race.

**Rating**: every finished heat counts as head-to-head results between everyone in it (Elo, K = 32 shared across opponents). Everyone starts at 1500; the first five heats count extra and are marked provisional.

## Setup

You need: this repo, a free [Supabase](https://supabase.com) account, and a Discord application for login. About 15 minutes.

### 1. Supabase project
1. Create a project at [supabase.com/dashboard](https://supabase.com/dashboard). Any region, free plan.
2. **SQL Editor → New query**, paste all of [`supabase/schema.sql`](supabase/schema.sql), **Run**.
3. **Project Settings → API**: note the **Project URL**, the **anon public** key and the **service_role** key.

### 2. Discord login
1. At [discord.com/developers/applications](https://discord.com/developers/applications) create an application (for example "VelociDrone League").
2. **OAuth2**: copy the **Client ID** and **Client Secret**. Under **Redirects** add `https://<your-project>.supabase.co/auth/v1/callback`.
3. In Supabase, **Authentication → Sign In / Providers → Discord**: turn it on and paste the Client ID and Secret.
4. In Supabase, **Authentication → URL Configuration**: set **Site URL** to `https://topefpv-alt.github.io/tope-velocidrone-leaderboard/` and add the same URL under **Redirect URLs**.

### 3. GitHub settings
In the repo, **Settings → Secrets and variables → Actions**:

| Kind | Name | Value |
|---|---|---|
| Variable | `SUPABASE_URL` | Project URL |
| Variable | `SUPABASE_ANON_KEY` | anon public key (safe to be public) |
| Secret | `SUPABASE_SERVICE_KEY` | service_role key (keep secret) |
| Secret | `DISCORD_WEBHOOK_URL` | optional: channel webhook for PB posts |

Then run **Actions → Deploy site → Run workflow** and **Actions → Update leaderboards → Run workflow**.

### 4. Become admin
Open the site and log in with Discord **first**. The first account ever created becomes admin automatically. Everyone after that waits as "pending" until you approve them under **Admin → Members**. You can make other members admins there too.

## Real VelociDrone data

The leaderboards use mock data until VelociDrone gives you an API token (ask through a [support ticket](https://batcavegames.freshdesk.com/support/tickets/new)). Then:

1. Add the secret `VELOCIDRONE_TOKEN`.
2. Set the variable `VD_SOURCE` to `velocidrone`.
3. Edit [`config/tracks.json`](config/tracks.json): list your tracks by VelociDrone track id and remove the "Mock Track" entries.

Switching source starts the history fresh. Nothing scrapes velocidrone.com; its terms forbid automated collection without consent.

## Discord bot (optional)

New PBs and records already go to Discord through the webhook. The bot in `bot/` adds `/leaderboard`, `/pilot`, `/recent` and `/records`. It needs an always-on machine (home PC, Raspberry Pi or a small cloud host; a Dockerfile is included).

1. In your Discord application: **Bot → Reset Token** (`DISCORD_BOT_TOKEN`). The Application ID is `DISCORD_CLIENT_ID`.
2. **OAuth2 → URL Generator**: scopes `bot` and `applications.commands`. Open the URL to add it to your server.
3. Run it:

```sh
cd bot && npm ci
DISCORD_BOT_TOKEN=... DISCORD_CLIENT_ID=... SUPABASE_URL=... SUPABASE_ANON_KEY=... \
SITE_URL=https://topefpv-alt.github.io/tope-velocidrone-leaderboard npm start
```

## Development

```sh
npm test                       # engine, ratings, update job, Discord posts
npm run dev                    # demo data + local site at http://localhost:5173
```

- `engine/`: race formats and ratings (pure JS, shared by site and tests)
- `src/`: leaderboard update job and Discord notifier (Node, no dependencies)
- `web/`: the website (React + Vite)
- `supabase/schema.sql`: tables and access rules: leaderboards public; races, teams and profiles only for approved members; only admins write
- `bot/`: Discord slash-command bot

Not affiliated with VelociDrone or Bat Cave Games.

# Failsafe Racing League (FRL)

The website and Discord bot of the Failsafe Racing League, for VelociDrone pilots:

- **Public leaderboards** (no login): lap records for each track, pilot rankings and a history of every new PB and record. They refresh every 10 minutes.
- **League racing**: races in four formats, live brackets, standings, team scoring, a pilot rating and a schedule. Anyone can read all of it without logging in. Taking part (signing up, joining a team) needs a Discord login and admin approval. Only the Admin/Manage pages are locked to visitors.
- **Automatic qualifying**: give a race a qualifying window and the update job reads the race track's VelociDrone leaderboard only while the window is open (plus one final read just after it closes, then never again). Only laps set inside the window count, matched to signed-up pilots by VelociDrone name, which must be unique per member. A pilot without a lap in the window gets no time ("No lap in window"), never their older best. VelociDrone keeps one best lap per pilot, so a lap only appears if it beats that pilot's earlier best on the track: a fresh track is fairest.
- **Times with gaps**: every slower time shows how far behind the leader it is, in small text underneath.
- **Roles**, and a member can hold several at once (for example pilot + race manager + team manager):
  - **Pilot**: signs up for races.
  - **Race manager**: creates and runs races, adds pilots and guests, enters results.
  - **Team manager**: invites pilots to their team (the pilot accepts on their profile) and signs their own pilots up for races.
  - **Admin**: everything, including approvals, roles and moving anyone between teams.
  A pilot is in at most one team.
- **Ratings**: a pilot rating that moves with every heat, and a team rating (average of the team's 3 best pilots, with the average of all its pilots underneath). Top 3 are highlighted.
- **Achievements**: badges for pilots (heat winner, hat-trick, race champion, climber, giant killer, 1600 club, record holder…) and teams (top team, elite squad, team champions…), shown on profiles and team cards.
- **Admin tools**: approve or block members, set roles and teams, create races, enter heat results, manage teams.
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
2. **SQL Editor → New query**, paste all of [`supabase/schema.sql`](supabase/schema.sql), **Run**. (After an update to that file, paste and run it again: it's safe to re-run.)
3. **Project Settings → API**: note the **Project URL**, the **anon public** key and the **service_role** key.

### 2. Discord login
1. At [discord.com/developers/applications](https://discord.com/developers/applications) create an application (for example "Failsafe Racing League").
2. **OAuth2**: copy the **Client ID** and **Client Secret**. Under **Redirects** add `https://<your-project>.supabase.co/auth/v1/callback`.
3. In Supabase, **Authentication → Sign In / Providers → Discord**: turn it on and paste the Client ID and Secret.
4. In Supabase, **Authentication → URL Configuration**: set **Site URL** to `https://topefpv-alt.github.io/tope-velocidrone-leaderboard/` and add the same URL under **Redirect URLs**.

### 3. Email and password login (optional)
Pilots without Discord can make an account with email and password. They still need your approval, and they can never become admin automatically. The site only shows the email form once the human check (CAPTCHA) is set up, so bots can't mass-create accounts.

1. **Human check**: at [dash.cloudflare.com](https://dash.cloudflare.com) → **Turnstile → Add widget**. Hostname `topefpv-alt.github.io`, mode **Managed**. Copy the **Site Key** and the **Secret Key**.
2. Supabase **Authentication → Attack Protection**: turn on **CAPTCHA protection**, provider **Turnstile**, paste the **Secret Key**.
3. Supabase **Authentication → Sign In / Providers → Email**: on, with **Confirm email** on. Set the minimum password length to **10** and require **lowercase, uppercase letters and digits**. (The site asks for the same.)
4. Supabase **Authentication → Rate Limits**: the defaults are fine; lower *sign-ups and sign-ins* if you ever see abuse.
5. GitHub variable `TURNSTILE_SITE_KEY` = the Site Key (below), then re-run **Deploy site**.

Supabase's built-in mail sender only sends a handful of emails an hour. That's enough for a small league; if confirmation emails stop arriving, add your own SMTP under **Authentication → Emails → SMTP Settings**.

### 4. GitHub settings
In the repo, **Settings → Secrets and variables → Actions**:

| Kind | Name | Value |
|---|---|---|
| Variable | `SUPABASE_URL` | Project URL |
| Variable | `SUPABASE_ANON_KEY` | anon public key (safe to be public) |
| Secret | `SUPABASE_SERVICE_KEY` | service_role key (keep secret) |
| Variable | `TURNSTILE_SITE_KEY` | optional: Turnstile Site Key, turns on email login |
| Secret | `DISCORD_WEBHOOK_URL` | optional: channel webhook for PB posts |

Then run **Actions → Deploy site → Run workflow** and **Actions → Update leaderboards → Run workflow**.

### 5. Become admin
Open the site and log in with Discord **first**. The first account ever created becomes admin automatically. Everyone after that waits as "pending" until you approve them under **Admin → Members**. You can make other members admins there too.

## Security

What protects the site:

- **The database enforces every rule**, not the website. Supabase row level security: anyone can read the leaderboards, published races, teams and approved members' public profiles (draft races and Discord account names stay hidden); only race managers and admins can create or change races and results; only admins can change teams, approvals and roles. A member can only edit their own name, VelociDrone name, country and team, and sign themselves up (under their own name) for open races. Only the GitHub Actions job, with the service key, can write leaderboard data.
- **Teams**: pilots can't put themselves in a team; they join by accepting an invite. Managers can only invite to, remove from and sign up pilots of their own team, and only while a race is open for sign-ups.
- **Approval**: every new account waits as "pending" until an admin approves it. Email accounts only appear once their email address is confirmed, and can never become admin by themselves; only the very first Discord account does. Accounts from any other login method start blocked. Nobody can approve themselves or change their own roles, and an admin can't remove their own admin access by accident.
- **No secrets in the website or the repo.** The Supabase anon key in the site is meant to be public; it can only do what the rules above allow. The service key, Discord webhook and VelociDrone token live in GitHub Actions secrets.
- **No script injection**: React escapes all text, and the site has a Content Security Policy that only allows its own scripts (plus Cloudflare's human check), and it refuses to run inside another site's frame. Avatars can only load from Discord's CDN.
- **Bots and password guessing**: email sign-up, login and password reset need a Cloudflare Turnstile human check, which Supabase verifies on its side (a bot can't skip it by calling the API directly). Supabase also rate-limits logins and sign-ups per IP. Passwords need 10+ characters with upper and lower case and a digit, and a wrong email and a wrong password get the same answer, so nobody can find out who has an account.
- **Discord**: names are shown literally, so nobody can sneak `@everyone` pings or formatting into posts. The bot only reads public data, works only inside servers (no DMs), answers each person at most 5 times in 30 seconds, and with `DISCORD_GUILD_ID` set it leaves any other server it's added to.

What you should do:

- Turn on **two-factor authentication** for GitHub, Discord and Supabase. Your accounts are the real keys to the site.
- Log in to the site **right after** setting up Supabase, so the first (admin) account is yours.
- Protect `main`: **Settings → Branches → Add rule** for `main`, with *Require a pull request before merging*. Nothing automated pushes to `main`, so this doesn't break anything.
- Only make people admin if you'd trust them with everything; admins can approve, block and promote members.
- If a key ever leaks: regenerate it in Supabase (**Project Settings → API**) or Discord, then update the GitHub secret.

## Real VelociDrone data

The leaderboards use mock data until you have a VelociDrone API token (VelociDrone support hands them out). Then:

1. Add the secret `VELOCIDRONE_TOKEN`.
2. Set the variable `VD_SOURCE` to `velocidrone`.
3. Manage the leaderboard tracks on the site under **Admin → Leaderboard tracks**: official or custom track, 1 or 3 laps, open class or one quad class. Race managers can add and edit; only admins remove, and a removed track keeps its data and can be restored. The first update after `schema.sql` copies the starting list from [`config/tracks.json`](config/tracks.json); until then that file is used. In the file, list tracks by name (`"find": "Split-S"`, looked up in the official track list) or by id (`"id": 1699`). A track can set its own `raceMode` (3 = 1 lap, 6 = 3 laps, 10 = weekly time trial) and `"official": false` for user tracks.

Leaderboards list **registered FRL pilots only**: approved members, matched by the VelociDrone name on their profile (each name can belong to one member). A pilot who registers later appears with their existing time, without a "new result" post. Until Supabase is connected there are no members to match, so the build snapshot shows everyone.

The job follows VelociDrone's limits (6 leaderboard calls a minute) and caches the official track list for a day. Qualifying sync only asks for times changed since qualifying opened.

Without Supabase, the site still shows real leaderboards: each deploy takes a snapshot (re-run **Actions → Deploy site** to refresh it). Live 10-minute updates, history and Discord posts start once Supabase is connected.

Switching source starts the history fresh. Nothing scrapes velocidrone.com; its terms forbid automated collection without consent.

## Dependable updates

GitHub's own 10-minute schedule often skips runs (sometimes for hours). A timer in Supabase asks GitHub to run **Update leaderboards** every 10 minutes instead, plus a fast "Qualifying sync" every minute while a qualifying or time trial window is open (only those race tracks, so it stays inside VelociDrone's 6 calls a minute); GitHub's schedule stays on as a backup, and runs never overlap.

1. GitHub → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**. Name it "FRL timer", expiry 1 year, **Only select repositories** → this repo, and under **Repository permissions** set **Actions** to **Read and write**. Nothing else. Copy the token.
2. Supabase → **Integrations → Vault → Add new secret**: name `github_dispatch_token`, value = the token.
3. Supabase → **SQL Editor**: paste and run [`supabase/timer.sql`](supabase/timer.sql).

Runs started by the timer show as "workflow_dispatch" under **Actions → Update leaderboards**. When the token expires, make a new one and replace the Vault secret.

## Discord bot (optional)

New PBs and records already go to Discord through the webhook. The bot in `bot/` adds `/leaderboard`, `/pilot`, `/recent` and `/records`. It needs an always-on machine (home PC, Raspberry Pi or a small cloud host; a Dockerfile is included).

1. In your Discord application: **Bot → Reset Token** (`DISCORD_BOT_TOKEN`). The Application ID is `DISCORD_CLIENT_ID`. On the same **Bot** page turn **Public Bot** off (only you can add it to servers) and leave all three *Privileged Gateway Intents* off; the bot needs none.
2. **OAuth2 → URL Generator**: scopes `bot` and `applications.commands`, and no bot permissions beyond the defaults (it only answers commands). Open the URL to add it to your server. Copy your server's ID (Discord **Settings → Advanced → Developer Mode**, then right-click the server → **Copy Server ID**) as `DISCORD_GUILD_ID`.
3. Run it:

```sh
cd bot && npm ci
DISCORD_BOT_TOKEN=... DISCORD_CLIENT_ID=... DISCORD_GUILD_ID=... SUPABASE_URL=... SUPABASE_ANON_KEY=... \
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

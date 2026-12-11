# VelociDrone Leaderboard

A public leaderboard website for VelociDrone lap times, with Discord posts for new personal bests and track records, plus an optional Discord bot with slash commands.

- **Website**: a static site (track pages, pilot pages, rankings, race history) rebuilt every 10 minutes by GitHub Actions and hosted free on GitHub Pages.
- **Discord posts**: each run posts new PBs, first runs and track records to a channel through a webhook. Nothing to host.
- **Discord bot** (optional, `bot/`): `/leaderboard`, `/pilot`, `/recent` and `/records` slash commands. It needs an always-on machine.

Until a VelociDrone API token is set up, everything runs on **demo data** that changes over time, and the site shows a "Demo data" banner.

## How it works

```
GitHub Actions (every 10 min)
  src/update.js  → pulls each track from the data source, saves data/leaderboards/*.json,
                   adds new PBs/records to data/history.json and data/notify-queue.json
  src/build.js   → writes the site to dist/ (HTML + JSON under dist/data/)
  src/notify.js  → posts queued results to the Discord webhook
  commits data/  → keeps race history in the repo
  deploys dist/  → GitHub Pages
```

The data source is pluggable (`src/sources/`): `mock` (default) or `velocidrone` (the token API at `velocidrone.co.uk/api`). The first pull of a track is saved as a baseline, so nothing gets announced for times that already existed. Switching source wipes `data/` and starts a fresh baseline, so demo results never mix with real ones.

The site does not scrape velocidrone.com. Its terms forbid automated collection without written consent.

## Setup

1. **Make the repo public** (Settings → General → Danger zone → Change visibility). GitHub Pages is free only for public repos. No secrets live in the code.
2. **Turn on Pages**: Settings → Pages → Source: **GitHub Actions**.
3. **Discord webhook**: in Discord, open the channel's settings → Integrations → Webhooks → New Webhook → Copy Webhook URL. In GitHub: Settings → Secrets and variables → Actions → New repository secret named `DISCORD_WEBHOOK_URL`.
4. **Run it**: Actions → "Update leaderboard" → Run workflow. The site appears at `https://<your-user>.github.io/<repo>/`. The first run is a baseline; posts start on later runs.

Optional repository **variables** (Settings → Secrets and variables → Actions → Variables):

| Variable | Default | Use |
|---|---|---|
| `VD_SOURCE` | `mock` | Set to `velocidrone` once you have a token |
| `SITE_URL` | your github.io URL | Set if you use a custom domain |

## Switching to real VelociDrone data

1. Ask Bat Cave Games for API access through a [support ticket](https://batcavegames.freshdesk.com/support/tickets/new). Ask for the rate limit and the race mode codes too.
2. Add the token as the repository **secret** `VELOCIDRONE_TOKEN`. Never commit it.
3. Set the repository **variable** `VD_SOURCE` to `velocidrone`.
4. Edit `config/tracks.json`: list the tracks you want with their VelociDrone track ids, and remove the two "Mock Track" entries. `name` and `scenery` are optional when using the API; official track names are filled in automatically.
5. Run the workflow. The first real run is a baseline.

The API is undocumented. The request format comes from the open-source FPVBattle project. If VelociDrone returns something different, `src/sources/velocidrone.js` is the only file to change.

`config/tracks.json` also sets `simVersion`, `raceMode` (6 = 3 Lap: Single Class on the website) and `historyLimit`.

## Discord bot (optional)

The webhook already posts results. The bot adds slash commands that read the site's JSON, so it never calls VelociDrone.

1. At <https://discord.com/developers/applications> create an application → Bot → Reset Token (this is `DISCORD_BOT_TOKEN`). The Application ID on the General page is `DISCORD_CLIENT_ID`.
2. OAuth2 → URL Generator: scopes `bot` and `applications.commands`, no extra permissions needed. Open the URL to invite it to your server.
3. Run it on any always-on machine (a home PC, Raspberry Pi, or a small cloud host):

```sh
cd bot
npm ci
DISCORD_BOT_TOKEN=... DISCORD_CLIENT_ID=... SITE_URL=https://<you>.github.io/<repo> npm start
```

Add `DISCORD_GUILD_ID=<server id>` to make command changes show up instantly in one server. A `Dockerfile` is included for container hosts.

| Command | Shows |
|---|---|
| `/leaderboard track:<name> [count]` | Top times on a track |
| `/pilot name:<name>` | A pilot's ranks on every track |
| `/recent` | Latest PBs and records |
| `/records` | The record on every track |

## Local development

Needs Node 20 or newer. The site itself has no dependencies.

```sh
cp .env.example .env     # optional: add a webhook to test Discord posts
npm run update           # pull data (run twice, a while apart, to see new results)
npm run build
npm run serve            # http://localhost:8080
npm test
```

`MOCK_NOW=2026-12-11T12:00:00Z npm run update` fakes the time, which is handy for creating demo history quickly.

## Notes

- GitHub can delay scheduled runs by several minutes, and pauses schedules in repos with no activity for 60 days. The data commits count as activity while results keep changing.
- Not affiliated with VelociDrone or Bat Cave Games.

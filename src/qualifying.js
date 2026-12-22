// Automatic qualifying: while a race's qualifying window is open, read the race
// track's VelociDrone leaderboard and use each signed-up pilot's lap as their
// seed time, but only laps set inside the window. After the window closes the
// job reads once more (for laps set in the last minutes), marks qualifying as
// done, and never reads that race again.
//
// The race's settings (edited by race managers) hold qualifying = { sync: true, opensAt, closesAt }.
// The job keeps its own progress in events.qualifying_status = { lastSyncAt, matched, done, doneAt },
// so it never overwrites a race manager's edits.

import { projectUrl, restHeaders } from './supabase-rest.js';

const MAX_EXTRA_TRACKS = 5; // tracks outside config/tracks.json fetched per run

/** waiting | open | closing (closed, final read still due) | done | off */
export function qualifyingState(event, now) {
  const q = event.settings?.qualifying;
  if (!q?.sync || !q.opensAt || !q.closesAt) return 'off';
  if (event.qualifyingStatus?.done) return 'done';
  const t = Date.parse(now);
  if (t < Date.parse(q.opensAt)) return 'waiting';
  if (t <= Date.parse(q.closesAt)) return 'open';
  return 'closing';
}

const norm = (s) => String(s ?? '').trim().toLowerCase();

/**
 * entries: [{ id, name, vdName }]; rows: leaderboard rows with pilot, time, setAt.
 * Returns Map entryId -> { time, setAt, pilot } for laps set inside [opensAt, closesAt].
 */
export function pickTimes(entries, rows, { opensAt, closesAt }) {
  const from = Date.parse(opensAt);
  const to = Date.parse(closesAt);
  const best = new Map();
  for (const r of rows) {
    const at = Date.parse(r.setAt);
    if (!Number.isFinite(at) || at < from || at > to || !Number.isFinite(r.time)) continue;
    const k = norm(r.pilot);
    if (!best.has(k) || r.time < best.get(k).time) best.set(k, r);
  }
  const out = new Map();
  for (const e of entries) {
    const r = best.get(norm(e.vdName)) || best.get(norm(e.name));
    if (r) out.set(e.id, { time: r.time, setAt: r.setAt, pilot: r.pilot });
  }
  return out;
}

/** Add registered pilots who set a lap inside the window and aren't in the race yet. */
async function autoJoin(ev, rows, q, profiles, db) {
  const from = Date.parse(q.opensAt);
  const to = Date.parse(q.closesAt);
  const inWindow = new Set(rows.filter((r) => { const at = Date.parse(r.setAt); return at >= from && at <= to; }).map((r) => norm(r.pilot)));
  const have = new Set(ev.entries.map((e) => e.profileId).filter(Boolean));
  const join = profiles.filter((p) => p.velocidrone_name && inWindow.has(norm(p.velocidrone_name)) && !have.has(p.id));
  if (!join.length) return 0;
  const created = await db.addEntries(ev.id, join);
  for (const c of created) {
    const p = join.find((x) => x.id === c.profile_id);
    ev.entries.push({ id: c.id, profileId: c.profile_id, name: c.name, vdName: p?.velocidrone_name || null, seedTime: null });
  }
  return created.length;
}

/**
 * The track to ask VelociDrone for. A custom (user-made) track needs official: false, set either
 * on the race (settings.trackOfficial) or in config/tracks.json.
 */
export function trackSpec(ev, trackId, knownTracks = [], models = []) {
  const known = knownTracks.find((t) => Number(t.id) === trackId) || {};
  const official = typeof ev.settings?.trackOfficial === 'boolean' ? ev.settings.trackOfficial : known.official;
  // The race's quad class: "open", a class id, or (older races) the leaderboard track's class.
  const cls = ev.settings?.quadClass;
  let classModelId = known.classModelId || null;
  if (cls === 'open') classModelId = null;
  else if (cls) classModelId = models.find((m) => String(m.quadClass) === String(cls))?.id ?? (String(known.quadClass) === String(cls) ? known.classModelId : null);
  return {
    id: trackId,
    name: ev.trackName || known.name || `Track ${trackId}`,
    ...(official != null ? { official } : {}),
    ...(known.raceMode ? { raceMode: known.raceMode } : {}),
    ...(classModelId ? { classModelId } : {}),
    ...(cls && cls !== 'open' && !classModelId ? { classMissing: String(cls) } : {}),
  };
}

/** Same key for the same VelociDrone leaderboard (track, laps, custom flag, quad class). */
export const specKey = (spec, config = {}) => [Number(spec.id), spec.raceMode ?? config.raceMode ?? 6, (spec.official ?? config.officialTracks ?? true) ? 1 : 0, spec.classModelId ?? 0].join('|');

/** The race's tracks: its own, plus a time trial's second track (settings.track2). */
export function raceTracks(ev) {
  const out = [];
  const id1 = Number(ev.trackId);
  if (Number.isInteger(id1) && id1 > 0) out.push({ id: id1, ev });
  const t2 = ev.format === 'time_trial' ? ev.settings?.track2 : null;
  const id2 = Number(t2?.id);
  if (out.length && Number.isInteger(id2) && id2 > 0 && id2 !== id1) {
    // The second track as if it were the race's own track (name and custom flag).
    out.push({ id: id2, ev: { ...ev, trackName: t2.name || null, settings: { ...ev.settings, trackOfficial: typeof t2.official === 'boolean' ? t2.official : undefined } } });
  }
  return out;
}

/**
 * In-window laps for one track, keeping a lap seen inside the window when the pilot
 * beat it after the close (VelociDrone only keeps their newest best).
 */
export function windowTimes(entries, rows, q, { prevTime, prevAt }) {
  const times = pickTimes(entries, rows, q);
  const latest = new Map(rows.map((r) => [norm(r.pilot), r]));
  const opens = Date.parse(q.opensAt);
  const closes = Date.parse(q.closesAt);
  for (const e of entries) {
    const before = prevTime(e);
    const seenAt = prevAt(e);
    if (times.has(e.id) || before == null || !seenAt) continue;
    const at = Date.parse(seenAt);
    const now = latest.get(norm(e.vdName)) || latest.get(norm(e.name));
    if (at >= opens && at <= closes && now && Date.parse(now.setAt) > closes) times.set(e.id, { time: before, setAt: seenAt });
  }
  return times;
}

/**
 * db: { qualifyingEvents(), setSeed(entryId, time), saveStatus(eventId, status) }
 * rowsByTrack: Map leaderboard key (specKey) -> rows already fetched by the update job this run.
 * models: VelociDrone's quad list, to find a race's quad class.
 * knownTracks: the leaderboard tracks from config/tracks.json, for their official flag and race mode.
 */
export async function runQualifying({ db, source, config, now, rowsByTrack = new Map(), knownTracks = [], models = [], log = console.log }) {
  const events = await db.qualifyingEvents();
  let profiles = null;
  let extra = 0;
  let updated = 0;
  for (const ev of events) {
    const state = qualifyingState(ev, now);
    if (state !== 'open' && state !== 'closing') continue;
    const q = ev.settings.qualifying;
    // A time trial can run on two tracks: placing goes by the sum of both times.
    const tracks = raceTracks(ev);
    if (!tracks.length) { log(`! Qualifying "${ev.name}" is open but the track is TBA: no times read until a race manager picks the track.`); continue; }
    const boards = [];
    let skip = false;
    for (const t of tracks) {
      const spec = trackSpec(t.ev, t.id, knownTracks, models);
      if (spec.classMissing) { log(`! Qualifying "${ev.name}": no VelociDrone quad class "${spec.classMissing}" in the quad list. Skipping until it is fixed.`); skip = true; break; }
      const key = specKey(spec, config);
      let rows = rowsByTrack.get(key);
      if (!rows) {
        if (extra >= MAX_EXTRA_TRACKS) { log(`Qualifying "${ev.name}": too many extra tracks this run, next time.`); skip = true; break; }
        extra++;
        try {
          // Only rows changed since qualifying opened: fewer rows, same answer.
          rows = await source.getLeaderboard(spec, config, { createdAfter: q.opensAt });
          rowsByTrack.set(key, rows);
        } catch (e) {
          log(`Qualifying "${ev.name}": leaderboard ${spec.name} failed (${e.message}), trying again next run.`);
          skip = true; break;
        }
      }
      boards.push(rows);
    }
    if (skip) continue;
    // Open time trials: every registered pilot with a lap in the window joins by themselves.
    if (q.autoJoin && db.registeredProfiles && db.addEntries) {
      try {
        profiles ??= await db.registeredProfiles();
        const added = await autoJoin(ev, boards.flat(), q, profiles, db);
        if (added) log(`Time trial "${ev.name}": ${added} pilot${added > 1 ? 's' : ''} joined with a lap in the window.`);
      } catch (e) { log(`Time trial "${ev.name}": couldn't add pilots (${e.message}).`); }
    }
    const st = ev.qualifyingStatus || {};
    const two = boards.length > 1;
    // Per track: the lap seen before, so a lap beaten after the close still counts.
    const perTrack = boards.map((rows, i) => windowTimes(ev.entries, rows, q, {
      prevTime: (e) => (two ? st.trackTimes?.[e.id]?.[i] ?? null : e.seedTime ?? null),
      prevAt: (e) => (two ? st.lapsByTrack?.[i]?.[e.id] : st.laps?.[e.id]),
    }));
    // The sync owns the times of this race: a pilot with no lap inside the window
    // has no time, even if their older best on the track is faster. With two tracks
    // a pilot needs a lap on both for a total.
    let changed = 0;
    let matched = 0;
    for (const e of ev.entries) {
      const ts = perTrack.map((m) => m.get(e.id)?.time ?? null);
      const want = ts.every((t) => t != null) ? Math.round(ts.reduce((a, b) => a + b, 0) * 1000) / 1000 : null;
      if (want != null) matched++;
      if (want !== (e.seedTime ?? null)) { await db.setSeed(e.id, want); changed++; }
    }
    updated += changed;
    const lapsOf = (m) => Object.fromEntries([...m].map(([id, t]) => [id, t.setAt]));
    await db.saveStatus(ev.id, {
      lastSyncAt: now, matched, laps: lapsOf(perTrack[0]),
      ...(two ? {
        lapsByTrack: perTrack.map(lapsOf),
        trackTimes: Object.fromEntries(ev.entries.map((e) => [e.id, perTrack.map((m) => m.get(e.id)?.time ?? null)]).filter(([, ts]) => ts.some((t) => t != null))),
      } : {}),
      ...(state === 'closing' ? { done: true, doneAt: now } : {}),
    });
    log(`Qualifying "${ev.name}": ${matched} of ${ev.entries.length} pilots have ${two ? 'laps on both tracks' : 'a lap'} in the window, ${changed} updated${state === 'closing' ? '; window closed, sync finished' : ''}.`);
  }
  return { updated };
}

/** Race data in Supabase, through the REST API with the service key (GitHub Actions only). */
export function supabaseRaceDb(url, key, fetchImpl = fetch) {
  const base = `${projectUrl(url)}/rest/v1`;
  const headers = { ...restHeaders(key), 'Content-Type': 'application/json' };
  async function call(path, init = {}, what = path) {
    const res = await fetchImpl(`${base}/${path}`, { ...init, headers: { ...headers, ...(init.headers || {}) } });
    if (!res.ok) throw new Error(`Supabase ${what}: HTTP ${res.status} ${await res.text().catch(() => '')}`);
    // "return=minimal" answers 201 with an empty body.
    const text = res.status === 204 ? '' : await res.text();
    return text ? JSON.parse(text) : null;
  }
  const inList = (xs) => `(${xs.map((x) => `"${String(x).replace(/"/g, '')}"`).join(',')})`;
  const count = async (p, what) => ((await call(p, { method: 'DELETE', headers: { Prefer: 'return=representation' } }, what)) || []).length;
  return {
    /** One-off changes from config/maintenance.json (src/maintenance.js). */
    maint: {
      addTracks: (rows) => call('leaderboard_tracks?on_conflict=track_id', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify(rows) }, 'add leaderboard tracks'),
      async eventsOnTrack(id) {
        const n = Number(id);
        return (await call(`events?select=id,name,format,description,settings&or=(track_id.eq.${n},settings->track2->>id.eq.${n})`, {}, 'read races on track')) || [];
      },
      async addEvent(row) {
        const rows = await call('events?select=id,name', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(row) }, 'add draft race');
        return rows?.[0] || null;
      },
      async deleteAchievements(eventIds, badgeIds) {
        let n = await count(`achievement_log?badge_id=in.${inList(badgeIds)}`, 'delete track badges');
        if (eventIds.length) n += await count(`achievement_log?event_id=in.${inList(eventIds)}`, 'delete race badges');
        return n;
      },
      deleteChat: (rooms) => count(`chat_messages?room=in.${inList(rooms)}`, 'delete race chat').catch(() => 0),
      deleteEvents: (ids) => count(`events?id=in.${inList(ids)}`, 'delete races'),
      updateTrack: (id, change) => call(`leaderboard_tracks?track_id=eq.${Number(id)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(change) }, 'change leaderboard track'),
      updateEvent: (id, change) => call(`events?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(change) }, 'change race'),
      deleteTrack: (id) => count(`leaderboard_tracks?track_id=eq.${Number(id)}`, 'delete leaderboard track'),
    },
    /** Leaderboard tracks managed on the site; null when the table doesn't exist yet. */
    async leaderboardTracks() {
      const res = await fetchImpl(`${base}/leaderboard_tracks?select=*&order=sort.asc,created_at.asc`, { headers });
      if (res.status === 404) return null;
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        if (/PGRST205|42P01|does not exist|Could not find the table/i.test(text)) return null;
        throw new Error(`Supabase read leaderboard tracks: HTTP ${res.status} ${text}`);
      }
      return res.json();
    },
    /** First run with the table: copy the tracks from config/tracks.json into it. */
    async seedLeaderboardTracks(rows) {
      await call('leaderboard_tracks?on_conflict=track_id', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify(rows) }, 'seed leaderboard tracks');
    },
    async qualifyingEvents() {
      const rows = await call(
        'events?select=id,name,format,track_id,track_name,settings,qualifying_status,event_pilots(id,name,profile_id,seed_time,profiles(velocidrone_name))'
        + '&settings->qualifying->>sync=eq.true&status=neq.finished',
        {}, 'read races',
      );
      return rows.map((r) => ({
        id: r.id, name: r.name, format: r.format, trackId: r.track_id, trackName: r.track_name, settings: r.settings || {}, qualifyingStatus: r.qualifying_status || null,
        entries: (r.event_pilots || []).map((p) => ({ id: p.id, profileId: p.profile_id || null, name: p.name, vdName: p.profiles?.velocidrone_name || null, seedTime: p.seed_time == null ? null : Number(p.seed_time) })),
      }));
    },
    async registeredProfiles() {
      return call('profiles?select=id,display_name,velocidrone_name,team_id&status=eq.approved&velocidrone_name=not.is.null', {}, 'read members');
    },
    async addEntries(eventId, profiles) {
      const body = profiles.map((p) => ({ event_id: eventId, profile_id: p.id, name: String(p.display_name || p.velocidrone_name).slice(0, 40), team_id: p.team_id || null }));
      return call('event_pilots?on_conflict=event_id,profile_id&select=id,name,profile_id', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=representation' }, body: JSON.stringify(body) }, 'add time trial pilots');
    },
    async registeredNames() {
      const rows = await call('profiles?select=velocidrone_name&status=eq.approved&velocidrone_name=not.is.null', {}, 'read members');
      return new Set(rows.map((r) => String(r.velocidrone_name).trim().toLowerCase()).filter(Boolean));
    },
    async setSeed(entryId, time) {
      await call(`event_pilots?id=eq.${encodeURIComponent(entryId)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ seed_time: time }) }, 'write seed time');
    },
    /** Everything the league badges are worked out from. */
    async leagueData() {
      const [events, profiles, teams] = await Promise.all([
        call('events?select=*,event_pilots(*)&status=neq.draft&order=starts_at.asc', {}, 'read races'),
        call('profiles?select=*', {}, 'read members'),
        call('teams?select=*', {}, 'read teams'),
      ]);
      return { events, profiles, teams };
    },
    /** Badges held now (lost_at empty); null when the table doesn't exist yet. */
    async openAchievements() {
      const res = await fetchImpl(`${base}/achievement_log?select=id,subject_type,subject_id,badge_id,created_at&lost_at=is.null`, { headers });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        if (res.status === 404 || /PGRST205|42P01|does not exist|Could not find the table/i.test(text)) return null;
        throw new Error(`Supabase read achievements: HTTP ${res.status} ${text}`);
      }
      return res.json();
    },
    async addAchievements(rows) {
      for (let i = 0; i < rows.length; i += 200) {
        await call('achievement_log', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(rows.slice(i, i + 200)) }, 'write achievements');
      }
    },
    async loseAchievements(ids, at) {
      for (let i = 0; i < ids.length; i += 100) {
        await call(`achievement_log?id=in.(${ids.slice(i, i + 100).map(Number).join(',')})`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ lost_at: at }) }, 'close achievements');
      }
    },
    /** Remove closed rows of a badge logged before a rule fix (they were never really earned). */
    async deleteClosedBefore(badgeId, before) {
      const match = badgeId.endsWith('*') ? `like.${encodeURIComponent(badgeId)}` : `eq.${encodeURIComponent(badgeId)}`;
      await call(`achievement_log?badge_id=${match}&created_at=lt.${encodeURIComponent(before)}&lost_at=not.is.null`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } }, 'delete achievements');
    },
    async deleteAchievements(ids) {
      for (let i = 0; i < ids.length; i += 100) {
        await call(`achievement_log?id=in.(${ids.slice(i, i + 100).map(Number).join(',')})`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } }, 'delete achievements');
      }
    },
    async saveStatus(eventId, status) {
      await call(`events?id=eq.${encodeURIComponent(eventId)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ qualifying_status: status }) }, 'save qualifying status');
    },
  };
}

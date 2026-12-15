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

/**
 * The track to ask VelociDrone for. A custom (user-made) track needs official: false, set either
 * on the race (settings.trackOfficial) or in config/tracks.json.
 */
export function trackSpec(ev, trackId, knownTracks = []) {
  const known = knownTracks.find((t) => Number(t.id) === trackId) || {};
  const official = typeof ev.settings?.trackOfficial === 'boolean' ? ev.settings.trackOfficial : known.official;
  return {
    id: trackId,
    name: ev.trackName || known.name || `Track ${trackId}`,
    ...(official != null ? { official } : {}),
    ...(known.raceMode ? { raceMode: known.raceMode } : {}),
    ...(known.classModelId ? { classModelId: known.classModelId } : {}),
  };
}

/**
 * db: { qualifyingEvents(), setSeed(entryId, time), saveStatus(eventId, status) }
 * rowsByTrack: Map trackId -> rows already fetched by the update job this run.
 * knownTracks: the leaderboard tracks from config/tracks.json, for their official flag and race mode.
 */
export async function runQualifying({ db, source, config, now, rowsByTrack = new Map(), knownTracks = [], log = console.log }) {
  const events = await db.qualifyingEvents();
  let extra = 0;
  let updated = 0;
  for (const ev of events) {
    const state = qualifyingState(ev, now);
    if (state !== 'open' && state !== 'closing') continue;
    const trackId = Number(ev.trackId);
    if (!Number.isInteger(trackId) || trackId <= 0) { log(`Qualifying "${ev.name}": the race has no VelociDrone track id.`); continue; }
    let rows = rowsByTrack.get(trackId);
    if (!rows) {
      if (extra >= MAX_EXTRA_TRACKS) { log(`Qualifying "${ev.name}": too many extra tracks this run, next time.`); continue; }
      extra++;
      try {
        // Only rows changed since qualifying opened: fewer rows, same answer.
        rows = await source.getLeaderboard(trackSpec(ev, trackId, knownTracks), config, { createdAfter: ev.settings.qualifying.opensAt });
        rowsByTrack.set(trackId, rows);
      } catch (e) {
        log(`Qualifying "${ev.name}": leaderboard failed (${e.message}), trying again next run.`);
        continue;
      }
    }
    const q = ev.settings.qualifying;
    const times = pickTimes(ev.entries, rows, q);
    // The sync owns the times of this race: a pilot with no lap inside the window
    // has no time, even if their older best on the track is faster.
    let changed = 0;
    for (const e of ev.entries) {
      const want = times.get(e.id)?.time ?? null;
      if (want !== (e.seedTime ?? null)) { await db.setSeed(e.id, want); changed++; }
    }
    updated += changed;
    const laps = Object.fromEntries([...times].map(([id, t]) => [id, t.setAt]));
    await db.saveStatus(ev.id, { lastSyncAt: now, matched: times.size, laps, ...(state === 'closing' ? { done: true, doneAt: now } : {}) });
    log(`Qualifying "${ev.name}": ${times.size} of ${ev.entries.length} pilots have a lap in the window, ${changed} updated${state === 'closing' ? '; window closed, sync finished' : ''}.`);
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
    return res.status === 204 ? null : res.json();
  }
  return {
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
        'events?select=id,name,track_id,track_name,settings,qualifying_status,event_pilots(id,name,seed_time,profiles(velocidrone_name))'
        + '&settings->qualifying->>sync=eq.true&status=neq.finished',
        {}, 'read races',
      );
      return rows.map((r) => ({
        id: r.id, name: r.name, trackId: r.track_id, trackName: r.track_name, settings: r.settings || {}, qualifyingStatus: r.qualifying_status || null,
        entries: (r.event_pilots || []).map((p) => ({ id: p.id, name: p.name, vdName: p.profiles?.velocidrone_name || null, seedTime: p.seed_time == null ? null : Number(p.seed_time) })),
      }));
    },
    async registeredNames() {
      const rows = await call('profiles?select=velocidrone_name&status=eq.approved&velocidrone_name=not.is.null', {}, 'read members');
      return new Set(rows.map((r) => String(r.velocidrone_name).trim().toLowerCase()).filter(Boolean));
    },
    async setSeed(entryId, time) {
      await call(`event_pilots?id=eq.${encodeURIComponent(entryId)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ seed_time: time }) }, 'write seed time');
    },
    async saveStatus(eventId, status) {
      await call(`events?id=eq.${encodeURIComponent(eventId)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ qualifying_status: status }) }, 'save qualifying status');
    },
  };
}

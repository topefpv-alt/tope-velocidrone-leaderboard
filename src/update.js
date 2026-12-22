// Pull every configured track from the data source, store the new snapshot,
// and record what changed (new PBs, new pilots, new track records).
import { loadConfig, loadDotEnv } from './util.js';
import { createSource } from './sources/index.js';
import { createStore } from './store.js';
import { diffLeaderboards, rankRows, pilotKey } from './leaderboard.js';
import { derivePilots } from './derive.js';
import { makeLeague, currentAchievements, fromRow } from '../engine/index.js';
import { specKey, runQualifying, supabaseRaceDb } from './qualifying.js';
import { findTrack } from './sources/velocidrone.js';
import { runMaintenance } from './maintenance.js';

export async function runUpdate({ env = process.env, config = loadConfig(), store = createStore(env), raceDb = defaultRaceDb(env), registry, log = console.log } = {}) {
  const source = createSource(env);
  const now = env.MOCK_NOW && source.name === 'mock' ? new Date(env.MOCK_NOW).toISOString() : new Date().toISOString();
  let meta = await store.get('meta');

  if (meta && meta.source !== source.name) {
    log(`Data source changed from ${meta.source} to ${source.name}: starting fresh history.`);
    await store.clear();
    meta = null;
  }

  // The official track list (names, sceneries) changes rarely: keep it for a day.
  let trackInfo = new Map();
  let models = [];
  if (source.getTrackInfo) {
    const cached = await store.get('vd-catalog');
    if (cached?.source === source.name && cached.models && Date.parse(now) - Date.parse(cached.fetchedAt) < 864e5) {
      trackInfo = new Map(cached.tracks);
      models = cached.models;
    } else {
      try {
        trackInfo = await source.getTrackInfo(config);
        if (source.getModels) {
          try {
            models = await source.getModels();
            log(`Quad classes: ${describeClasses(models)}`);
          } catch (e) { log(`Quad list unavailable: ${e.message}`); }
        }
        await store.setMany({ 'vd-catalog': { source: source.name, fetchedAt: now, tracks: [...trackInfo], models } });
      } catch (e) {
        log(`Track list unavailable: ${e.message}`);
        if (cached) { trackInfo = new Map(cached.tracks); models = cached.models || []; }
      }
    }
  }
  // Leaderboard tracks: managed on the site (Admin → Leaderboard tracks) once the table exists;
  // config/tracks.json is the starting list and the fallback.
  // One-off changes (config/maintenance.json), only in the full update.
  let purged = false;
  if (raceDb?.maint && env.UPDATE_MODE !== 'qualifying') {
    try { ({ purged } = await runMaintenance({ db: raceDb, store, log })); } catch (e) { log(`! Maintenance: ${e.message}`); }
  }
  let trackList = config.tracks;
  let seed = false;
  if (raceDb?.leaderboardTracks) {
    try {
      const rows = await raceDb.leaderboardTracks();
      if (rows?.some((r) => !r.removed_at)) {
        // Before the min_pilots column exists, the config file's value still applies.
        const fromConfig = (t) => config.tracks.find((c) => Number(c.id) === t.id || normName(c.name) === normName(t.name))?.minPilots ?? 0;
        trackList = rows.filter((r) => !r.removed_at).map(fromDbTrack).map((t) => (t.minPilots == null ? { ...t, minPilots: fromConfig(t) } : t));
      }
      else if (rows && !rows.length) seed = true;
      else if (rows) log('Every leaderboard track is removed: using config/tracks.json until an admin restores one.');
    } catch (e) { log(`! Leaderboard tracks: ${e.message}. Using config/tracks.json.`); }
  }
  if (source.getModels) log(`Quad list: ${models.length} quads in ${new Set(models.map((m) => m.quadClass).filter((c) => c != null)).size} classes.`);
  const tracks = resolveTracks(trackList, trackInfo, source.name, log, models);
  if (seed && source.name !== 'mock' && tracks.length) {
    try {
      await raceDb.seedLeaderboardTracks(tracks.map((t, i) => toDbTrack(t, i)));
      log(`Copied ${tracks.length} tracks from config/tracks.json to the site's leaderboard track list.`);
    } catch (e) { log(`! Couldn't copy the tracks to the site: ${e.message}`); }
  }

  // Fast mode (every minute while a qualifying or time trial window is open): only the
  // race tracks, only times set since the window opened. The full update still runs every 10 minutes.
  if (env.UPDATE_MODE === 'qualifying') {
    if (!raceDb) { log('Fast qualifying sync needs Supabase. Nothing to do.'); return { newEvents: 0, failures: 0, qualifying: null }; }
    const qualifying = await runQualifying({ db: raceDb, source, config, now, rowsByTrack: new Map(), knownTracks: tracks, models, log });
    log(`Fast qualifying sync: ${qualifying.updated} times changed.`);
    return { newEvents: 0, failures: 0, qualifying };
  }

  // Only registered league pilots (approved members, by VelociDrone name) are kept.
  if (registry === undefined) registry = raceDb ? await raceDb.registeredNames() : null;
  const keep = registry ? (r) => registry.has(normName(r.pilot)) : () => true;
  if (!tracks.length) throw new Error('No leaderboard tracks to update: check config/tracks.json.');

  const history = (await store.get('history', [])) || [];
  const queue = (await store.get('notify-queue', [])) || [];
  const seen = new Set(history.map((e) => e.id));
  const writes = {};
  const boards = [];
  const rowsByTrack = new Map();
  // Every VelociDrone name on the league's tracks (registered or not), so admins and pilots
  // can check a profile's VelociDrone name is spelled the way the leaderboard has it.
  const vdNames = new Map();
  const oldNames = (await store.get('vd-names')) || null;
  const addName = (name, trackId) => { const k = String(name); if (!vdNames.has(k)) vdNames.set(k, new Set()); vdNames.get(k).add(Number(trackId)); };
  let failures = 0;
  let newEvents = 0;

  for (const t of tracks) {
    const info = trackInfo.get(Number(t.id)) || {};
    const track = {
      id: t.id, name: info.name || t.name || `Track ${t.id}`, scenery: info.scenery || t.scenery || null,
      ...(t.raceMode ? { raceMode: t.raceMode } : {}), ...(t.official != null ? { official: t.official } : {}),
      ...(t.minPilots ? { minPilots: Number(t.minPilots) } : {}),
      ...(t.addedAt ? { addedAt: t.addedAt } : {}),
      ...(t.classModelId ? { classModelId: t.classModelId, quadClassId: String(t.quadClass), quadClass: classLabel(t.quadClass, models) } : {}),
    };
    // Same track, other options (laps, class, custom flag): a different leaderboard, so start a new baseline.
    track.filterKey = [track.raceMode ?? config.raceMode ?? 6, (track.official ?? config.officialTracks ?? true) ? 1 : 0, track.classModelId ?? 0].join('|');
    track.raceModeLabel = RACE_MODES[track.raceMode ?? config.raceMode ?? 6] || null;
    const stored = await store.get(`track:${t.id}`);
    const prev = stored && (stored.summary?.filterKey ?? track.filterKey) === track.filterKey ? stored : null;
    if (stored && !prev) log(`${track.name}: options changed, starting this leaderboard fresh.`);
    let rows;
    try {
      const all = await source.getLeaderboard(track, config);
      for (const r of all) if (r.pilot) addName(r.pilot, t.id);
      // Rank among everyone on VelociDrone (vdRank), then among FRL pilots (rank).
      const world = new Map(rankRows(all).map((r) => [pilotKey(r), r.rank]));
      rows = rankRows(all.filter(keep)).map((r) => ({ ...r, vdRank: world.get(pilotKey(r)) ?? null }));
      if (registry) log(`${track.name}: ${all.length} pilots on VelociDrone, ${rows.length} of them registered FRL pilots`);
    } catch (e) {
      failures++;
      log(`! ${track.name}: ${e.message}`);
      if (stored) boards.push({ track: stored.summary, rows: stored.rows });
      for (const [name, ids] of oldNames?.names || []) if (ids.includes(Number(t.id))) addName(name, t.id);
      continue;
    }
    // A pilot who just registered shows up with an old time: that's not news.
    const since = prev?.summary?.updatedAt;
    const events = diffLeaderboards(prev?.rows ?? null, rows, track, now)
      .filter((e) => !seen.has(e.id) && !(e.type === 'new' && since && e.at && e.at < since));
    for (const e of events) seen.add(e.id);
    history.unshift(...events);
    queue.push(...events);
    newEvents += events.length;

    const summary = {
      ...track,
      entries: rows.length,
      record: rows[0] ? { pilot: rows[0].pilot, time: rows[0].time, country: rows[0].country, setAt: rows[0].setAt } : null,
      top3: rows.slice(0, 3).map((r) => ({ pilot: r.pilot, time: r.time, country: r.country })),
      lastChange: events.length ? now : prev?.summary?.lastChange ?? null,
      updatedAt: now,
    };
    writes[`track:${t.id}`] = { summary, rows };
    rowsByTrack.set(specKey(track, config), rows);
    boards.push({ track: summary, rows });
    log(`${track.name}: ${rows.length} pilots, ${prev ? events.length + ' new results' : 'baseline saved'}`);
  }

  history.sort((a, b) => String(b.seenAt).localeCompare(String(a.seenAt)));
  history.length = Math.min(history.length, config.historyLimit ?? 5000);
  writes.history = history;
  writes['notify-queue'] = queue.slice(-500);
  writes.pilots = derivePilots(boards);
  writes['vd-names'] = { updatedAt: now, names: [...vdNames].map(([name, ids]) => [name, [...ids]]).sort((x, y) => x[0].localeCompare(y[0])) };
  writes.meta = { registeredOnly: !!registry, source: source.name, updatedAt: now, raceModeLabel: config.raceModeLabel, simVersion: config.simVersion, tracks: boards.map((b) => b.track) };
  await store.setMany(writes);

  // Races with automatic qualifying: only while their window is open (plus one final read).
  let qualifying = null;
  if (raceDb) {
    try { qualifying = await runQualifying({ db: raceDb, source, config, now, rowsByTrack, knownTracks: tracks, models, log }); } catch (e) { log(`! Qualifying sync: ${e.message}`); }
  }

  // Achievement log: note new badges and badges no longer held.
  if (raceDb?.openAchievements) {
    try { await syncAchievements({ db: raceDb, pilots: writes.pilots, meta: writes.meta, history, now, log, purged }); } catch (e) { log(`! Achievements: ${e.message}`); }
  }

  if (failures && failures === tracks.length) throw new Error('Every track failed to update.');
  return { newEvents, failures, qualifying };
}

/**
 * Tracks come from config/tracks.json, by id or by name ("find": "Split-S").
 * A name is looked up in VelociDrone's official track list; the mock source uses "mockId".
 */
export function resolveTracks(list, catalog, sourceName, log = () => {}, models = []) {
  const out = [];
  for (const raw of list || []) {
    const t = withClass(raw, models, sourceName, log);
    if (!t) continue;
    if (sourceName === 'mock') {
      if (t.mockId != null || t.id != null) out.push({ ...t, id: t.mockId ?? t.id, name: t.name || t.find });
      continue;
    }
    if (t.id != null) { out.push(t); continue; }
    const { match, candidates } = findTrack(catalog, t.find);
    if (!match) { log(`! No official track called "${t.find}". Put its id in config/tracks.json instead.`); continue; }
    if (candidates.length > 1) log(`"${t.find}" matches ${candidates.length} tracks: ${candidates.slice(0, 6).map((c) => `${c.name} (${c.id})`).join(', ')}. Using ${match.id}.`);
    out.push({ ...t, id: match.id, name: t.name || match.name });
  }
  return out;
}

/**
 * "quadClass": "<class>" in config/tracks.json limits a track to one quad class.
 * VelociDrone filters by the class of a model, so pick any model of that class.
 */
function withClass(t, models, sourceName, log) {
  if (!t.quadClass || t.classModelId || sourceName === 'mock') return t;
  const want = normName(t.quadClass);
  const m = models.find((x) => normName(x.quadClass) === want);
  if (!m) {
    log(`! ${t.name || t.find}: no quad class called "${t.quadClass}". Known classes: ${describeClasses(models) || 'none loaded'}. Skipping this track.`);
    return null;
  }
  return { ...t, classModelId: m.id };
}

/** VelociDrone numbers its quad classes: shown as "Class 9". */
export function classLabel(cls) {
  if (!cls) return null;
  return /^\d+$/.test(String(cls)) ? `Class ${cls}` : String(cls);
}

export function describeClasses(models) {
  const byClass = new Map();
  for (const m of models) {
    const k = m.quadClass ?? '(none)';
    if (!byClass.has(k)) byClass.set(k, []);
    byClass.get(k).push(m.name);
  }
  return [...byClass].map(([k, names]) => `${k} (${names.length}: ${names.slice(0, 4).join(', ')}${names.length > 4 ? '…' : ''})`).join('; ');
}

export const RACE_MODES = { 3: '1 lap', 6: '3 laps', 10: 'Weekly time trial' };

const fromDbTrack = (r) => ({
  id: Number(r.track_id), name: r.name, official: r.official, raceMode: r.race_mode,
  ...(r.min_pilots !== undefined ? { minPilots: Number(r.min_pilots) || 0 } : {}),
  ...(r.quad_class ? { quadClass: r.quad_class } : {}),
  ...(r.created_at ? { addedAt: r.created_at } : {}),
});
const toDbTrack = (t, i) => ({
  track_id: Number(t.id), name: String(t.name || `Track ${t.id}`).slice(0, 80), official: t.official ?? true,
  race_mode: t.raceMode ?? 6, quad_class: t.quadClass || null, sort: i,
});

export const normName = (s) => String(s ?? '').trim().toLowerCase();

function defaultRaceDb(env) {
  return env.SUPABASE_URL && env.SUPABASE_SERVICE_KEY ? supabaseRaceDb(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY) : null;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  loadDotEnv();
  runUpdate().then(
    (r) => console.log(`Done: ${r.newEvents} new results${r.failures ? `, ${r.failures} tracks failed` : ''}.`),
    (e) => { console.error(e.message); process.exit(1); },
  );
}

/** Compare the badges held now with the stored log: add new ones, mark lost ones. */
// Badge rules that were corrected: rows created before this time that no longer qualify are removed.
// Keys ending in * match every badge id with that start.
const RULE_FIXED = { topteam: '2026-12-17T00:40:00Z', record: '2026-12-17T01:45:00Z', top3: '2026-12-17T01:45:00Z', 'track:*': '2026-12-17T01:45:00Z' };
const ruleFixedAt = (badgeId) => {
  for (const [k, at] of Object.entries(RULE_FIXED)) if (k.endsWith('*') ? String(badgeId).startsWith(k.slice(0, -1)) : k === badgeId) return at;
  return null;
};

export async function syncAchievements({ db, pilots, meta, history, now, log = () => {}, purged = false }) {
  const open = await db.openAchievements();
  if (open === null) { log('Achievement log table missing: run supabase/schema.sql to keep badge history.'); return null; }
  const { events, profiles, teams } = await db.leagueData();
  const L = makeLeague(events.map(fromRow), profiles, teams, pilots || [], { trackCount: meta?.tracks?.length || 0, history: history || [], log: null, now });
  const want = currentAchievements(L);
  const key = (r) => `${r.subject_type}|${r.subject_id}|${r.badge_id}`;
  const have = new Map(open.map((r) => [key(r), r]));
  const wanted = new Set(want.map(key));
  const added = want.filter((r) => !have.has(key(r))).map((r) => ({ ...r, earned_at: r.earned_at || now, event_id: r.event_id || null }));
  const gone = open.filter((r) => !wanted.has(key(r)));
  // A badge given under a rule that was later corrected was never really earned: remove it
  // rather than keep it in the history as "held until".
  // After a track or race was removed, badges that came from it are deleted, not kept as lost.
  const wrong = gone.filter((r) => purged || ruleFixedAt(r.badge_id) && String(r.created_at || '') < ruleFixedAt(r.badge_id)).map((r) => r.id);
  const lost = gone.map((r) => r.id).filter((id) => !wrong.includes(id));
  if (added.length) await db.addAchievements(added);
  if (lost.length) await db.loseAchievements(lost, now);
  if (wrong.length && db.deleteAchievements) await db.deleteAchievements(wrong);
  // Rows closed by a run before the fix was deployed go too.
  if (db.deleteClosedBefore) for (const [badge, before] of Object.entries(RULE_FIXED)) await db.deleteClosedBefore(badge, before);
  log(`Achievements: ${added.length} new, ${lost.length} no longer held, ${wrong.length} removed (rule fixed), ${want.length} held now.`);
  return { added: added.length, lost: lost.length, removed: wrong.length };
}

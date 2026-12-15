// Pull every configured track from the data source, store the new snapshot,
// and record what changed (new PBs, new pilots, new track records).
import { loadConfig, loadDotEnv } from './util.js';
import { createSource } from './sources/index.js';
import { createStore } from './store.js';
import { diffLeaderboards, rankRows } from './leaderboard.js';
import { derivePilots } from './derive.js';
import { runQualifying, supabaseRaceDb } from './qualifying.js';
import { findTrack } from './sources/velocidrone.js';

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
  if (source.getTrackInfo) {
    const cached = await store.get('vd-catalog');
    if (cached?.source === source.name && Date.parse(now) - Date.parse(cached.fetchedAt) < 864e5) trackInfo = new Map(cached.tracks);
    else {
      try {
        trackInfo = await source.getTrackInfo(config);
        await store.setMany({ 'vd-catalog': { source: source.name, fetchedAt: now, tracks: [...trackInfo] } });
      } catch (e) {
        log(`Track list unavailable: ${e.message}`);
        if (cached) trackInfo = new Map(cached.tracks);
      }
    }
  }
  const tracks = resolveTracks(config.tracks, trackInfo, source.name, log);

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
  let failures = 0;
  let newEvents = 0;

  for (const t of tracks) {
    const info = trackInfo.get(Number(t.id)) || {};
    const track = { id: t.id, name: info.name || t.name || `Track ${t.id}`, scenery: info.scenery || t.scenery || null, ...(t.raceMode ? { raceMode: t.raceMode } : {}), ...(t.official != null ? { official: t.official } : {}) };
    const prev = await store.get(`track:${t.id}`);
    let rows;
    try {
      const all = await source.getLeaderboard(track, config);
      rows = rankRows(all.filter(keep));
      if (registry) log(`${track.name}: ${all.length} pilots on VelociDrone, ${rows.length} of them registered FRL pilots`);
    } catch (e) {
      failures++;
      log(`! ${track.name}: ${e.message}`);
      if (prev) boards.push({ track: prev.summary, rows: prev.rows });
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
      lastChange: events.length ? now : prev?.summary?.lastChange ?? null,
      updatedAt: now,
    };
    writes[`track:${t.id}`] = { summary, rows };
    rowsByTrack.set(Number(t.id), rows);
    boards.push({ track: summary, rows });
    log(`${track.name}: ${rows.length} pilots, ${prev ? events.length + ' new results' : 'baseline saved'}`);
  }

  history.sort((a, b) => String(b.seenAt).localeCompare(String(a.seenAt)));
  history.length = Math.min(history.length, config.historyLimit ?? 5000);
  writes.history = history;
  writes['notify-queue'] = queue.slice(-500);
  writes.pilots = derivePilots(boards);
  writes.meta = { registeredOnly: !!registry, source: source.name, updatedAt: now, raceModeLabel: config.raceModeLabel, simVersion: config.simVersion, tracks: boards.map((b) => b.track) };
  await store.setMany(writes);

  // Races with automatic qualifying: only while their window is open (plus one final read).
  let qualifying = null;
  if (raceDb) {
    try { qualifying = await runQualifying({ db: raceDb, source, config, now, rowsByTrack, knownTracks: tracks, log }); } catch (e) { log(`! Qualifying sync: ${e.message}`); }
  }

  if (failures && failures === tracks.length) throw new Error('Every track failed to update.');
  return { newEvents, failures, qualifying };
}

/**
 * Tracks come from config/tracks.json, by id or by name ("find": "Split-S").
 * A name is looked up in VelociDrone's official track list; the mock source uses "mockId".
 */
export function resolveTracks(list, catalog, sourceName, log = () => {}) {
  const out = [];
  for (const t of list || []) {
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

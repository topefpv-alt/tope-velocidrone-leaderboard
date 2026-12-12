// Pull every configured track from the data source, store the new snapshot,
// and record what changed (new PBs, new pilots, new track records).
import { loadConfig, loadDotEnv } from './util.js';
import { createSource } from './sources/index.js';
import { createStore } from './store.js';
import { diffLeaderboards, rankRows } from './leaderboard.js';
import { derivePilots } from './derive.js';
import { runQualifying, supabaseRaceDb } from './qualifying.js';

export async function runUpdate({ env = process.env, config = loadConfig(), store = createStore(env), raceDb = defaultRaceDb(env), log = console.log } = {}) {
  const source = createSource(env);
  const now = env.MOCK_NOW && source.name === 'mock' ? new Date(env.MOCK_NOW).toISOString() : new Date().toISOString();
  let meta = await store.get('meta');

  if (meta && meta.source !== source.name) {
    log(`Data source changed from ${meta.source} to ${source.name}: starting fresh history.`);
    await store.clear();
    meta = null;
  }

  let trackInfo = new Map();
  if (source.getTrackInfo) {
    try { trackInfo = await source.getTrackInfo(config); } catch (e) { log(`Track names unavailable: ${e.message}`); }
  }

  const history = (await store.get('history', [])) || [];
  const queue = (await store.get('notify-queue', [])) || [];
  const seen = new Set(history.map((e) => e.id));
  const writes = {};
  const boards = [];
  const rowsByTrack = new Map();
  let failures = 0;
  let newEvents = 0;

  for (const t of config.tracks) {
    const info = trackInfo.get(Number(t.id)) || {};
    const track = { id: t.id, name: t.name || info.name || `Track ${t.id}`, scenery: t.scenery || info.scenery || null };
    const prev = await store.get(`track:${t.id}`);
    let rows;
    try {
      rows = rankRows(await source.getLeaderboard(track, config));
    } catch (e) {
      failures++;
      log(`! ${track.name}: ${e.message}`);
      if (prev) boards.push({ track: prev.summary, rows: prev.rows });
      continue;
    }
    const events = diffLeaderboards(prev?.rows ?? null, rows, track, now).filter((e) => !seen.has(e.id));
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
  writes.meta = { source: source.name, updatedAt: now, raceModeLabel: config.raceModeLabel, simVersion: config.simVersion, tracks: boards.map((b) => b.track) };
  await store.setMany(writes);

  // Races with automatic qualifying: only while their window is open (plus one final read).
  let qualifying = null;
  if (raceDb) {
    try { qualifying = await runQualifying({ db: raceDb, source, config, now, rowsByTrack, log }); } catch (e) { log(`! Qualifying sync: ${e.message}`); }
  }

  if (failures && failures === config.tracks.length) throw new Error('Every track failed to update.');
  return { newEvents, failures, qualifying };
}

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

// Pull every configured track from the data source, store the new snapshot,
// and record what changed (new PBs, new pilots, new track records).
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, loadConfig, loadDotEnv, readJson, writeJson } from './util.js';
import { createSource } from './sources/index.js';
import { diffLeaderboards, rankRows } from './leaderboard.js';

export async function runUpdate({ env = process.env, config = loadConfig(), dataDir = DATA_DIR, log = console.log } = {}) {
  const source = createSource(env);
  const now = env.MOCK_NOW && source.name === 'mock' ? new Date(env.MOCK_NOW).toISOString() : new Date().toISOString();
  const metaFile = path.join(dataDir, 'meta.json');
  let meta = readJson(metaFile, null);

  if (meta && meta.source !== source.name) {
    log(`Data source changed from ${meta.source} to ${source.name}: starting fresh history.`);
    fs.rmSync(dataDir, { recursive: true, force: true });
    meta = null;
  }

  let trackInfo = new Map();
  if (source.getTrackInfo) {
    try { trackInfo = await source.getTrackInfo(config); } catch (e) { log(`Track names unavailable: ${e.message}`); }
  }

  const history = readJson(path.join(dataDir, 'history.json'), []);
  const queue = readJson(path.join(dataDir, 'notify-queue.json'), []);
  const seen = new Set(history.map((e) => e.id));
  const tracksMeta = [];
  let failures = 0;
  let newEvents = 0;

  for (const t of config.tracks) {
    const info = trackInfo.get(Number(t.id)) || {};
    const track = { id: t.id, name: t.name || info.name || `Track ${t.id}`, scenery: t.scenery || info.scenery || null };
    const file = path.join(dataDir, 'leaderboards', `${t.id}.json`);
    const prev = readJson(file, null);
    let rows;
    try {
      rows = rankRows(await source.getLeaderboard(track, config));
    } catch (e) {
      failures++;
      log(`! ${track.name}: ${e.message}`);
      if (prev) tracksMeta.push(prev.summary);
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
    writeJson(file, { summary, rows });
    tracksMeta.push(summary);
    log(`${track.name}: ${rows.length} pilots, ${prev ? events.length + ' new results' : 'baseline saved'}`);
  }

  history.sort((a, b) => String(b.seenAt).localeCompare(String(a.seenAt)));
  history.length = Math.min(history.length, config.historyLimit ?? 5000);
  writeJson(path.join(dataDir, 'history.json'), history);
  writeJson(path.join(dataDir, 'notify-queue.json'), queue.slice(-500));
  writeJson(metaFile, { source: source.name, updatedAt: now, tracks: tracksMeta });

  if (failures && failures === config.tracks.length) throw new Error('Every track failed to update.');
  return { newEvents, failures };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  loadDotEnv();
  runUpdate().then(
    (r) => console.log(`Done: ${r.newEvents} new results${r.failures ? `, ${r.failures} tracks failed` : ''}.`),
    (e) => { console.error(e.message); process.exit(1); },
  );
}

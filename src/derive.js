// Pilot rankings across all tracked VelociDrone leaderboards.
import { pilotKey } from './leaderboard.js';
import { slugify } from './util.js';

export function derivePilots(boards) {
  const pilots = new Map();
  for (const { track, rows } of boards) {
    const record = rows[0]?.time;
    for (const r of rows) {
      const k = pilotKey(r);
      if (!pilots.has(k)) pilots.set(k, { key: k, name: r.pilot, country: r.country, userId: r.userId ?? null, score: 0, wins: 0, tracks: [] });
      const p = pilots.get(k);
      p.name = r.pilot;
      p.country = r.country || p.country;
      p.tracks.push({ trackId: track.id, trackName: track.name, official: track.official !== false, rank: r.rank, vdRank: r.vdRank ?? null, time: r.time, gap: r.time - record, entries: rows.length, minPilots: track.minPilots ?? 0, model: r.model ?? null, setAt: r.setAt ?? null });
      p.score += Math.round((1000 * record) / r.time);
      if (r.rank === 1) p.wins++;
    }
  }
  const list = [...pilots.values()].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  const used = new Set();
  list.forEach((p, i) => {
    let slug = slugify(p.name);
    if (used.has(slug)) slug = `${slug}-${p.userId ?? i}`;
    used.add(slug);
    p.slug = slug;
    p.overallRank = i + 1;
  });
  return list;
}

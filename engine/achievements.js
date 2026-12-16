import { isRelay } from './formats.js';
// Achievement badges for pilots and teams, worked out from race results,
// ratings and the VelociDrone leaderboards. Nothing is stored: badges appear
// (and could disappear, e.g. "Top team") as the data changes.

export const PILOT_BADGES = [
  { id: 'rookie', icon: '🛫', name: 'First heat', desc: 'Raced a league heat', test: (s) => s.heats >= 1 },
  { id: 'winner', icon: '🥇', name: 'Heat winner', desc: 'Won a heat', test: (s) => s.heatWins >= 1 },
  { id: 'hattrick', icon: '🎩', name: 'Hat-trick', desc: 'Won 3 heats in one race', test: (s) => s.bestHeatWinsInRace >= 3 },
  { id: 'podium', icon: '🏅', name: 'Podium', desc: 'Finished a race in the top 3', test: (s) => s.podiums >= 1 },
  { id: 'champion', icon: '🏆', name: 'Race champion', desc: 'Won a race', test: (s) => s.raceWins >= 1 },
  { id: 'dynasty', icon: '👑', name: 'Dynasty', desc: 'Won 3 races', test: (s) => s.raceWins >= 3 },
  { id: 'climber', icon: '🧗', name: 'Climber', desc: 'Bumped up 2+ brackets in one race', test: (s) => s.bestClimb >= 2 },
  { id: 'giantkiller', icon: '⚔️', name: 'Giant killer', desc: 'Beat a pilot rated 100+ higher', test: (s) => s.bestUpset >= 100 },
  { id: 'veteran', icon: '🎖️', name: 'Veteran', desc: 'Raced 25 heats', test: (s) => s.heats >= 25 },
  { id: 'centurion', icon: '💯', name: 'Centurion', desc: 'Raced 100 heats', test: (s) => s.heats >= 100 },
  { id: 'r1600', icon: '🔥', name: '1600 club', desc: 'Reached a 1600 rating', test: (s) => s.peak >= 1600 },
  { id: 'r1700', icon: '⚡', name: '1700 club', desc: 'Reached a 1700 rating', test: (s) => s.peak >= 1700 },
  { id: 'teamplayer', icon: '🤝', name: 'Team player', desc: 'Raced in a team race', test: (s) => s.teamRaces >= 1 },
  { id: 'record', icon: '🏁', name: 'Record holder', desc: 'Holds a VelociDrone track record', test: (s) => s.trackRecords >= 1 },
  { id: 'topten', icon: '🎯', name: 'Top 10', desc: 'Top 10 on a tracked VelociDrone track', test: (s) => s.bestTrackRank != null && s.bestTrackRank <= 10 },
];

export const TEAM_BADGES = [
  { id: 'teamchamps', icon: '🏆', name: 'Team champions', desc: 'Won a team race', test: (s) => s.teamRaceWins >= 1 },
  { id: 'topteam', icon: '👑', name: 'Top team', desc: 'Number 1 team rating', test: (s) => s.rank === 1 && s.members >= 1 },
  { id: 'elite', icon: '💎', name: 'Elite squad', desc: 'Team rating 1550 or more', test: (s) => s.rating >= 1550 },
  { id: 'fullsquad', icon: '👥', name: 'Full squad', desc: '5 or more pilots', test: (s) => s.members >= 5 },
  { id: 'trophycase', icon: '🏅', name: 'Trophy case', desc: 'Team pilots won 3 races', test: (s) => s.memberRaceWins >= 3 },
];

export const badgesFor = (list, stats) => list.filter((b) => b.test(stats)).map(({ test, ...b }) => b);

/**
 * Per-pilot stats from events.
 * events: engine events (pilots have id, profileId?, name, team?)
 * built: Map eventId -> buildEvent(event)
 * identity: (entry) -> stable pilot key across events
 * ratings: Map key -> computeRatings row
 */
export function pilotStats({ events, built, identity, ratings }) {
  const stats = new Map();
  const get = (k) => {
    if (!stats.has(k)) stats.set(k, { heats: 0, heatWins: 0, bestHeatWinsInRace: 0, podiums: 0, raceWins: 0, bestClimb: 0, teamRaces: 0, bestUpset: 0, peak: 0, trackRecords: 0, bestTrackRank: null });
    return stats.get(k);
  };
  for (const ev of events) {
    const b = built.get(ev.id);
    if (!b || b.error) continue;
    const idOf = new Map(ev.pilots.map((p) => [p.id, identity(p)]));
    const winsHere = new Map();
    for (const h of b.heats) {
      for (const e of ev.results?.[h.id]?.entries || []) {
        const k = idOf.get(e.pilotId);
        if (!k) continue;
        const s = get(k);
        s.heats++;
        if (e.position === 1 && !e.dnf) { s.heatWins++; winsHere.set(k, (winsHere.get(k) || 0) + 1); }
      }
    }
    for (const [k, n] of winsHere) get(k).bestHeatWinsInRace = Math.max(get(k).bestHeatWinsInRace, n);
    if (ev.status === 'finished' && b.complete) {
      b.standings.slice(0, 3).forEach((r, i) => {
        const k = idOf.get(r.pilotId);
        if (!k) return;
        get(k).podiums++;
        if (i === 0) get(k).raceWins++;
      });
    }
    if (isRelay(ev)) {
      const raced = new Set(b.heats.flatMap((h) => (ev.results?.[h.id]?.entries || []).map((e) => e.pilotId)));
      for (const p of ev.pilots) if (p.team && raced.has(p.team)) get(idOf.get(p.id)).teamRaces++;
    } else if (ev.teamEvent) {
      for (const p of ev.pilots) if (p.team && b.heats.some((h) => ev.results?.[h.id]?.entries?.some((e) => e.pilotId === p.id))) get(idOf.get(p.id)).teamRaces++;
    }
    if (ev.format === 'bump_up' && !isRelay(ev)) {
      // rounds run bottom bracket first; climb = brackets between first and last appearance
      const seen = new Map();
      b.rounds.forEach((r, i) => r.heats[0]?.slots.forEach((id) => { if (!id) return; const k = idOf.get(id); if (!seen.has(k)) seen.set(k, [i, i]); else seen.get(k)[1] = i; }));
      for (const [k, [from, to]] of seen) get(k).bestClimb = Math.max(get(k).bestClimb, to - from);
    }
  }
  for (const [k, r] of ratings) { const s = get(k); s.bestUpset = r.bestUpset || 0; s.peak = r.peak || 0; }
  return stats;
}

/** Add VelociDrone leaderboard facts (records held, best rank) for pilots matched by name. */
export function addLeaderboardStats(stats, vdPilots, nameOf) {
  const byName = new Map((vdPilots || []).map((p) => [p.name.toLowerCase(), p]));
  for (const [k, s] of stats) {
    const vd = byName.get(String(nameOf(k) || '').toLowerCase());
    if (!vd) continue;
    s.trackRecords = vd.wins || 0;
    s.bestTrackRank = Math.min(...vd.tracks.map((t) => t.rank));
  }
  return stats;
}

import { isRelay } from './formats.js';
// Achievement badges for pilots and teams, worked out from race results,
// ratings and the VelociDrone leaderboards. Nothing is stored: badges appear
// (and could disappear, e.g. "Top team") as the data changes.

export const PILOT_BADGES = [
  { id: 'rookie', icon: '🛫', name: 'First heat', desc: 'Raced a league heat', test: (s) => s.heats >= 1 },
  { id: 'winner', icon: '🥇', name: 'Heat winner', desc: 'Won a heat', test: (s) => s.heatWins >= 1 },
  { id: 'hattrick', icon: '🎩', name: 'Hat-trick', desc: 'Won 3 heats in one race', test: (s) => s.bestHeatWinsInRace >= 3 },
  { id: 'cleansweep', icon: '🧹', name: 'Clean sweep', desc: 'Won every heat of a bracket or round (2+ heats)', test: (s) => s.cleanSweeps >= 1 },
  { id: 'flawless', icon: '💫', name: 'Flawless', desc: 'Won a race and every heat you flew in it (3+ heats)', test: (s) => s.flawless >= 1 },
  { id: 'pole', icon: '🚦', name: 'Pole position', desc: 'Fastest qualifying time in a race', test: (s) => s.poles >= 1 },
  { id: 'podium', icon: '🏅', name: 'Podium', desc: 'Finished a race in the top 3', test: (s) => s.podiums >= 1 },
  { id: 'champion', icon: '🏆', name: 'Race champion', desc: 'Won a race', test: (s) => s.raceWins >= 1 },
  { id: 'streak', icon: '🔥', name: 'On a streak', desc: 'Won 2 races in a row', test: (s) => s.bestStreak >= 2 },
  { id: 'dynasty', icon: '👑', name: 'Dynasty', desc: 'Won 3 races', test: (s) => s.raceWins >= 3 },
  { id: 'comeback', icon: '🔄', name: 'Comeback', desc: 'Won a double elimination race from the losers bracket', test: (s) => s.comebacks >= 1 },
  { id: 'climber', icon: '🧗', name: 'Climber', desc: 'Bumped up 2+ brackets in one race', test: (s) => s.bestClimb >= 2 },
  { id: 'giantkiller', icon: '⚔️', name: 'Giant killer', desc: 'Beat a pilot rated 100+ higher', test: (s) => s.bestUpset >= 100 },
  { id: 'ttpodium', icon: '⏱️', name: 'Time trial podium', desc: 'Top 3 in a time trial', test: (s) => s.ttPodiums >= 1 },
  { id: 'ttwinner', icon: '🥇', name: 'Time trial winner', desc: 'Won a time trial', test: (s) => s.ttWins >= 1 },
  { id: 'teamplayer', icon: '🤝', name: 'Team player', desc: 'Raced in a team race', test: (s) => s.teamRaces >= 1 },
  { id: 'relaywinner', icon: '🎽', name: 'Relay winner', desc: 'Won a team relay race with your team', test: (s) => s.relayWins >= 1 },
  { id: 'veteran', icon: '🎖️', name: 'Veteran', desc: 'Raced 25 heats', test: (s) => s.heats >= 25 },
  { id: 'centurion', icon: '💯', name: 'Centurion', desc: 'Raced 100 heats', test: (s) => s.heats >= 100 },
  { id: 'rising', icon: '📈', name: 'Rising star', desc: 'Gained 100 rating points within 30 days', test: (s) => s.bestGain30 >= 100 },
  { id: 'r1600', icon: '🌶️', name: '1600 club', desc: 'Reached a 1600 rating', test: (s) => s.peak >= 1600 },
  { id: 'r1700', icon: '⚡', name: '1700 club', desc: 'Reached a 1700 rating', test: (s) => s.peak >= 1700 },
  { id: 'record', icon: '🏁', name: 'Record holder', desc: 'Fastest FRL pilot on a league track', test: (s) => s.trackRecords >= 1 },
  { id: 'top3', icon: '🎯', name: 'Top 3', desc: 'Top 3 FRL pilots on a league track', test: (s) => s.bestTrackRank != null && s.bestTrackRank <= 3 },
  { id: 'explorer', icon: '🧭', name: 'Explorer', desc: 'A time on every league track (2+ tracks)', test: (s) => s.leagueTracks >= 2 && s.tracksFlown >= s.leagueTracks },
  { id: 'grinder', icon: '⚙️', name: 'Grinder', desc: '10 new personal bests on league tracks', test: (s) => s.pbs >= 10 },
];

export const TEAM_BADGES = [
  { id: 'teamchamps', icon: '🏆', name: 'Team champions', desc: 'Won a team race', test: (s) => s.teamRaceWins >= 1 },
  { id: 'topteam', icon: '👑', name: 'Top team', desc: 'Number 1 team rating', test: (s) => s.rank === 1 && s.members >= 1 },
  { id: 'elite', icon: '💎', name: 'Elite squad', desc: 'Team rating 1550 or more', test: (s) => s.rating >= 1550 },
  { id: 'fullsquad', icon: '👥', name: 'Full squad', desc: '5 or more pilots', test: (s) => s.members >= 5 },
  { id: 'trophycase', icon: '🏅', name: 'Trophy case', desc: 'Team pilots won 3 races', test: (s) => s.memberRaceWins >= 3 },
];

export const badgesFor = (list, stats) => [...list.filter((b) => b.test(stats)).map(({ test, ...b }) => b), ...(stats.eventBadges || [])];

/**
 * Per-pilot stats from events.
 * events: engine events (pilots have id, profileId?, name, team?)
 * built: Map eventId -> buildEvent(event)
 * identity: (entry) -> stable pilot key across events
 * ratings: Map key -> computeRatings row
 */
export function pilotStats({ events, built, identity, ratings, keys = [] }) {
  const stats = new Map();
  const get = (k) => {
    if (!stats.has(k)) stats.set(k, {
      heats: 0, heatWins: 0, bestHeatWinsInRace: 0, podiums: 0, raceWins: 0, bestClimb: 0, teamRaces: 0, bestUpset: 0, peak: 0, trackRecords: 0, bestTrackRank: null,
      cleanSweeps: 0, flawless: 0, poles: 0, bestStreak: 0, streak: 0, comebacks: 0, ttPodiums: 0, ttWins: 0, relayWins: 0, bestGain30: 0, pbs: 0, tracksFlown: 0, leagueTracks: 0,
      eventBadges: [],
    });
    return stats.get(k);
  };
  for (const k of keys) get(k);
  const wonAll = (heats, results, id) => heats.length > 0 && heats.every((h) => results?.[h.id]?.entries?.some((e) => e.pilotId === id && e.position === 1 && !e.dnf));
  // Oldest race first, so win streaks count in order.
  const ordered = [...events].sort((a, b) => String(a.startsAt).localeCompare(String(b.startsAt)));
  for (const ev of ordered) {
    const b = built.get(ev.id);
    if (!b || b.error) continue;
    const idOf = new Map(ev.pilots.map((p) => [p.id, identity(p)]));
    const relay = isRelay(ev);
    const tt = ev.format === 'time_trial';
    const finished = ev.status === 'finished' && b.complete;
    const winsHere = new Map();
    const flown = new Map();
    for (const h of b.heats) {
      for (const e of ev.results?.[h.id]?.entries || []) {
        const k = idOf.get(e.pilotId);
        if (!k) continue;
        const s = get(k);
        s.heats++;
        flown.set(e.pilotId, (flown.get(e.pilotId) || 0) + 1);
        if (e.position === 1 && !e.dnf) { s.heatWins++; winsHere.set(k, (winsHere.get(k) || 0) + 1); }
      }
    }
    for (const [k, n] of winsHere) get(k).bestHeatWinsInRace = Math.max(get(k).bestHeatWinsInRace, n);

    if (!relay && !tt) {
      // Clean sweep: every heat of one bracket/round with 2+ heats for that pilot.
      for (const r of b.rounds) {
        const ids = new Set(r.heats.flatMap((h) => h.slots).filter(Boolean));
        for (const id of ids) {
          const mine = r.heats.filter((h) => h.slots.includes(id));
          if (mine.length >= 2 && mine.every((h) => h.status === 'done') && wonAll(mine, ev.results, id)) get(idOf.get(id)).cleanSweeps++;
        }
      }
      // Pole: fastest seed time when 3+ pilots have one and the race has started.
      if (ev.status !== 'open' && ev.status !== 'draft') {
        const timed = ev.pilots.filter((p) => Number.isFinite(p.seedTime));
        if (timed.length >= 3) { const best = timed.reduce((a, p) => (p.seedTime < a.seedTime ? p : a)); get(idOf.get(best.id)).poles++; }
      }
    }

    if (finished && !relay) {
      const winnerId = b.standings[0]?.pilotId;
      if (tt) {
        b.standings.filter((r) => r.time != null).slice(0, 3).forEach((r, i) => { const s = get(idOf.get(r.pilotId)); s.ttPodiums++; if (i === 0) s.ttWins++; });
      } else {
        b.standings.slice(0, 3).forEach((r, i) => {
          const k = idOf.get(r.pilotId);
          if (!k) return;
          get(k).podiums++;
          if (i === 0) get(k).raceWins++;
        });
        // Streaks: every pilot in this race either extends theirs (winner) or resets it.
        for (const p of ev.pilots) {
          const s = get(idOf.get(p.id));
          s.streak = p.id === winnerId ? s.streak + 1 : 0;
          s.bestStreak = Math.max(s.bestStreak, s.streak);
        }
        if (winnerId) {
          const allMine = b.heats.filter((h) => h.slots.includes(winnerId));
          if (allMine.length >= 3 && wonAll(allMine, ev.results, winnerId)) get(idOf.get(winnerId)).flawless++;
          if (ev.format === 'double_elim' && b.rounds.some((r) => r.bracket === 'L' && r.heats.some((h) => h.slots.includes(winnerId)))) get(idOf.get(winnerId)).comebacks++;
        }
      }
    }
    if (relay && finished) {
      const team = b.standings[0]?.pilotId;
      for (const p of ev.pilots) if (team && p.team === team) get(idOf.get(p.id)).relayWins++;
    }

    if (relay) {
      const raced = new Set(b.heats.flatMap((h) => (ev.results?.[h.id]?.entries || []).map((e) => e.pilotId)));
      for (const p of ev.pilots) if (p.team && raced.has(p.team)) get(idOf.get(p.id)).teamRaces++;
    } else if (ev.teamEvent) {
      for (const p of ev.pilots) if (p.team && b.heats.some((h) => ev.results?.[h.id]?.entries?.some((e) => e.pilotId === p.id))) get(idOf.get(p.id)).teamRaces++;
    }
    if (ev.format === 'bump_up' && !relay) {
      // rounds run bottom bracket first; climb = brackets between first and last appearance
      const seen = new Map();
      b.rounds.forEach((r, i) => r.heats[0]?.slots.forEach((id) => { if (!id) return; const k = idOf.get(id); if (!seen.has(k)) seen.set(k, [i, i]); else seen.get(k)[1] = i; }));
      for (const [k, [from, to]] of seen) get(k).bestClimb = Math.max(get(k).bestClimb, to - from);
    }

    // Event badge (set on the race): everyone who finished it, i.e. has a time in a time
    // trial or flew a heat (themselves, or their team in a relay).
    const eb = ev.settings?.badge;
    if (eb?.name && finished) {
      const badge = { id: `event:${ev.id}`, icon: eb.icon || '🎖️', name: String(eb.name), desc: `Finished ${ev.name}` };
      const done = tt ? ev.pilots.filter((p) => Number.isFinite(p.seedTime))
        : relay ? ev.pilots.filter((p) => p.team && b.heats.some((h) => ev.results?.[h.id]?.entries?.some((e) => e.pilotId === p.team)))
        : ev.pilots.filter((p) => flown.has(p.id));
      for (const p of done) get(idOf.get(p.id)).eventBadges.push(badge);
    }
  }
  for (const [k, r] of ratings) {
    const s = get(k);
    s.bestUpset = r.bestUpset || 0;
    s.peak = r.peak || 0;
    s.bestGain30 = bestGain(r.history || [], 30 * 864e5);
  }
  return stats;
}

/** Biggest rating rise inside any window of `span` ms (history: [{ at, rating }], starts at 1500). */
export function bestGain(history, span, start = 1500) {
  const pts = history.map((h) => ({ t: Date.parse(h.at), r: h.rating })).filter((p) => Number.isFinite(p.t)).sort((a, b) => a.t - b.t);
  let best = 0;
  for (let j = 0; j < pts.length; j++) {
    // Lowest rating in the window: the rating going into it, or any point inside it.
    let low = start;
    for (let i = 0; i < j; i++) {
      if (pts[i].t < pts[j].t - span) low = pts[i].r; // last rating before the window
      else low = Math.min(low, pts[i].r);
    }
    best = Math.max(best, pts[j].r - low);
  }
  return Math.round(best);
}

/** Add VelociDrone leaderboard facts (records held, best rank) for pilots matched by name. */
export function addLeaderboardStats(stats, vdPilots, nameOf, { trackCount = 0, history = [] } = {}) {
  // New personal bests per VelociDrone pilot, from the update history.
  const pbBy = new Map();
  for (const e of history || []) if (e.type === 'pb') { const n = String(e.pilot || '').toLowerCase(); pbBy.set(n, (pbBy.get(n) || 0) + 1); }
  for (const s of stats.values()) s.leagueTracks = trackCount;
  const byName = new Map((vdPilots || []).map((p) => [p.name.toLowerCase(), p]));
  for (const [k, s] of stats) {
    const vd = byName.get(String(nameOf(k) || '').toLowerCase());
    if (!vd) continue;
    s.trackRecords = vd.wins || 0;
    s.bestTrackRank = Math.min(...vd.tracks.map((t) => t.rank));
    s.tracksFlown = vd.tracks.length;
    s.pbs = pbBy.get(vd.name.toLowerCase()) || 0;
  }
  return stats;
}

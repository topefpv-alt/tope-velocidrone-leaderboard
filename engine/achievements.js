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
  { id: 'r1800', icon: '☄️', name: '1800 club', desc: 'Reached an 1800 rating', test: (s) => s.peak >= 1800 },
  { id: 'r1900', icon: '🌋', name: '1900 club', desc: 'Reached a 1900 rating', test: (s) => s.peak >= 1900 },
  { id: 'r2000', icon: '🐐', name: '2000 club', desc: 'Reached a 2000 rating', test: (s) => s.peak >= 2000 },
  { id: 'record', icon: '🏁', name: 'FRL Record Holder', desc: 'Fastest FRL pilot on one of the FRL leaderboard tracks (once its time trial has ended, or enough pilots have flown it)', test: (s) => s.trackRecords >= 1, live: true },
  { id: 'top3', icon: '🎯', name: 'FRL Top 3', desc: 'Top 3 FRL pilots on one of the FRL leaderboard tracks (once its time trial has ended, or enough pilots have flown it)', test: (s) => s.bestTrackRank != null && s.bestTrackRank <= 3, live: true },
  { id: 'vdrecord', icon: '🌍', name: 'Record Holder', desc: 'Fastest of all VelociDrone pilots on an official track (FRL leaderboard tracks)', test: (s) => s.vdRecords >= 1, live: true },
  { id: 'vdtop10', icon: '🔟', name: 'Top 10', desc: 'Top 10 of all VelociDrone pilots on an official track (FRL leaderboard tracks)', test: (s) => s.bestVdRank != null && s.bestVdRank <= 10, live: true },
  { id: 'explorer', icon: '🧭', name: 'Explorer', desc: 'A time on every league track (2+ tracks)', test: (s) => s.leagueTracks >= 2 && s.tracksFlown >= s.leagueTracks, live: true },
  { id: 'grinder', icon: '⚙️', name: 'Grinder', desc: '10 new personal bests on league tracks', test: (s) => s.pbs >= 10, live: true },
];

export const TEAM_BADGES = [
  { id: 'teamchamps', icon: '🏆', name: 'Team champions', desc: 'Won a team race', test: (s) => s.teamRaceWins >= 1 },
  { id: 'topteam', icon: '👑', name: 'Top team', desc: 'Number 1 team rating on its own (no other team level with it)', test: (s) => s.soleTop === true },
  { id: 'elite', icon: '💎', name: 'Elite squad', desc: 'Team rating 1550 or more', test: (s) => s.rating >= 1550 },
  { id: 'unbeaten', icon: '🛡️', name: 'Unbeaten', desc: 'Won a round robin team race without losing a heat', test: (s) => s.unbeaten >= 1 },
  { id: 'fullsquad', icon: '👥', name: 'Full squad', desc: '5 or more pilots', test: (s) => s.members >= 5, live: true },
  { id: 'trophycase', icon: '🏅', name: 'Trophy case', desc: 'Team pilots won 3 races', test: (s) => s.memberRaceWins >= 3 },
];

/** When a race was decided: its last result, or a time trial's close; else its start. */
export function eventEnd(ev) {
  const times = Object.values(ev.results || {}).map((r) => Date.parse(r?.completedAt)).filter(Number.isFinite);
  if (ev.format === 'time_trial' && ev.settings?.qualifying?.closesAt) times.push(Date.parse(ev.settings.qualifying.closesAt));
  return times.length ? new Date(Math.max(...times)).toISOString() : ev.startsAt;
}

export const badgesFor = (list, stats) => [
  ...list.filter((b) => b.test(stats)).map(({ test, ...b }) => ({ ...b, at: stats.dates?.[b.id] ?? null })),
  ...(stats.eventBadges || []),
  ...(stats.trackBadges || []),
];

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
      heats: 0, heatWins: 0, bestHeatWinsInRace: 0, podiums: 0, raceWins: 0, bestClimb: 0, teamRaces: 0, bestUpset: 0, peak: 0, trackRecords: 0, bestTrackRank: null, vdRecords: 0, bestVdRank: null,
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

    // Event badge (set on the race): everyone who took part, i.e. has a time in a time
    // trial (on either track of a two-track trial) or flew a heat (themselves, or their team in a relay).
    const eb = ev.settings?.badge;
    if (eb?.name && finished) {
      const badge = { id: `event:${ev.id}`, icon: eb.icon || '🎖️', name: String(eb.name), desc: `Finished ${ev.name}`, at: eventEnd(ev), eventId: ev.id };
      // Time trial: a time on any of its tracks counts (two-track trials keep each track's time).
      const flewTt = (p) => Number.isFinite(p.seedTime) || (ev.qualifyingStatus?.trackTimes?.[p.id] || []).some(Number.isFinite);
      const done = tt ? ev.pilots.filter(flewTt)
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
/**
 * FRL leaderboard badges on a track that has a time trial wait until that time trial ends,
 * so nobody holds "FRL Record Holder" just for flying first. Returns trackId -> { locked, from }:
 * locked while any time trial on the track is still running; otherwise badges count from the end.
 */
export function timeTrialGates(events, now = Date.now()) {
  const gates = new Map();
  for (const ev of events || []) {
    if (ev.format !== 'time_trial' || ev.status === 'draft' || ev.status === 'cancelled' || ev.trackId == null) continue;
    const closes = ev.settings?.qualifying?.closesAt;
    const ended = closes ? Date.parse(closes) <= now : ev.status === 'finished';
    // A two-track time trial holds back both tracks.
    for (const tid of [ev.trackId, ev.settings?.track2?.id].filter((x) => x != null)) {
      const g = gates.get(String(tid)) || { locked: false, from: null };
      if (!ended) g.locked = true;
      else {
        const end = new Date(closes || eventEnd(ev)).toISOString();
        if (!g.from || end > g.from) g.from = end;
      }
      gates.set(String(tid), g);
    }
  }
  return gates;
}

export function addLeaderboardStats(stats, vdPilots, nameOf, { trackCount = 0, history = [], gates = new Map() } = {}) {
  for (const s of stats.values()) s.leagueTracks = trackCount;
  const byName = new Map((vdPilots || []).map((p) => [p.name.toLowerCase(), p]));
  for (const [k, s] of stats) {
    const vd = byName.get(String(nameOf(k) || '').toLowerCase());
    if (!vd) continue;
    // FRL places only count on tracks whose time trial (if any) has ended; dated from that end.
    const gate = (t) => gates.get(String(t.trackId));
    // Tracks with a minimum field size count once that many FRL pilots have flown them;
    // the badge is then dated when it is first logged, not by the (older) lap.
    const ranked = vd.tracks.filter((t) => !gate(t)?.locked && !(t.minPilots > 0 && (t.entries ?? 0) < t.minPilots)).map((t) => {
      const from = gate(t)?.from;
      if (t.minPilots > 0) return { ...t, setAt: null };
      return from && (!t.setAt || t.setAt < from) ? { ...t, setAt: from } : t;
    });
    s.trackRecords = ranked.filter((t) => t.rank === 1).length;
    s.bestTrackRank = ranked.length ? Math.min(...ranked.map((t) => t.rank)) : null;
    s.tracksFlown = vd.tracks.length;
    const official = vd.tracks.filter((t) => t.official !== false && t.vdRank != null);
    s.vdRecords = official.filter((t) => t.vdRank === 1).length;
    s.bestVdRank = official.length ? Math.min(...official.map((t) => t.vdRank)) : null;
    const mine = (history || []).filter((e) => e.type === 'pb' && String(e.pilot || '').toLowerCase() === vd.name.toLowerCase()).sort((x, y) => String(x.seenAt).localeCompare(String(y.seenAt)));
    s.pbs = mine.length;
    // When the leaderboard badges were earned, as far as the data tells.
    const setAt = (list) => list.map((t) => t.setAt).filter(Boolean).sort();
    s.dates = {
      ...(s.dates || {}),
      record: setAt(ranked.filter((t) => t.rank === 1))[0] ?? null,
      top3: setAt(ranked.filter((t) => t.rank <= 3))[0] ?? null,
      vdrecord: setAt(official.filter((t) => t.vdRank === 1))[0] ?? null,
      vdtop10: setAt(official.filter((t) => t.vdRank <= 10))[0] ?? null,
      explorer: setAt(vd.tracks).pop() ?? null,
      grinder: mine[9]?.seenAt ?? null,
    };
    // One badge per league track a pilot holds the FRL record on, and per official track
    // where they are the fastest of everyone on VelociDrone.
    s.trackBadges = [
      ...ranked.filter((t) => t.rank === 1).map((t) => ({ id: `track:${t.trackId}`, icon: '🏁', name: `FRL Record Holder: ${t.trackName}`, desc: `Fastest FRL pilot on ${t.trackName}`, at: t.setAt ?? null, live: true })),
      ...vd.tracks.filter((t) => t.vdRank === 1 && t.official !== false).map((t) => ({ id: `world:${t.trackId}`, icon: '🌍', name: `Record Holder: ${t.trackName}`, desc: `VelociDrone track record on ${t.trackName}: fastest of all pilots`, at: t.setAt ?? null, live: true })),
    ];
  }
  return stats;
}

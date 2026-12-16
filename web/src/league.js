import { api } from './api.js';
import { useAsync } from './lib.js';
import { buildEvent, isRelay, computeRatings, teamRatings, pilotStats, addLeaderboardStats, badgesFor, PILOT_BADGES, TEAM_BADGES, START_RATING, TIME_TRIAL_WEIGHT, RELAY_PILOT_WEIGHT } from '../../engine/index.js';

/** Who an event entry is across events: their profile, or a guest by name. */
export const identity = (entry) => (entry.profileId ? `p:${entry.profileId}` : `g:${String(entry.name).toLowerCase()}`);
export const profileKey = (id) => `p:${id}`;

export function useLeague() {
  return useAsync(async () => {
    const [events, profiles, teams, vdPilots, meta, history] = await Promise.all([api.events(), api.profiles(), api.teams(), api.siteData('pilots').catch(() => null), api.siteData('meta').catch(() => null), api.siteData('history').catch(() => null)]);
    return makeLeague(events, profiles, teams, vdPilots || [], { trackCount: meta?.tracks?.length || 0, history: history || [] });
  }, []);
}

/** Entries saved without a team (signed up before joining one) ride for the pilot's current team. */
export function withProfileTeams(event, profileById) {
  if (!event.teamEvent) return event;
  return { ...event, pilots: event.pilots.map((p) => (p.team || !p.profileId ? p : { ...p, team: profileById.get(p.profileId)?.team_id || null })) };
}

/**
 * The race as its racers see it. In a team relay the racers are teams: they stand in
 * for pilots (name, colour, logo, the pilots who signed up for them, summed seed time).
 */
export function raceView(event, built, teamById) {
  if (built?.unit !== 'team') return event;
  return {
    ...event,
    pilots: built.racers.map((r) => {
      const t = teamById.get(r.id);
      return { ...r, name: t?.name || 'Team', color: t?.color || null, teamObj: t || null, crewNames: event.pilots.filter((p) => r.crew.includes(p.id)).map((p) => p.name) };
    }),
  };
}

export function makeLeague(rawEvents, profiles, teams, vdPilots = [], site = {}) {
  const profileById = new Map(profiles.map((p) => [p.id, p]));
  const events = rawEvents.map((ev) => withProfileTeams(ev, profileById));
  const teamById = new Map(teams.map((t) => [t.id, t]));
  const built = new Map();
  for (const ev of events) {
    try { built.set(ev.id, buildEvent(ev)); } catch (err) { built.set(ev.id, { error: err, rounds: [], heats: [], standings: [], teams: [] }); }
  }

  // ----- pilot ratings: every finished heat, oldest race first
  const heats = [];
  const teamHeats = [];
  const names = new Map();
  for (const ev of [...events].sort((a, b) => a.startsAt.localeCompare(b.startsAt))) {
    const idOf = new Map(ev.pilots.map((p) => [p.id, identity(p)]));
    ev.pilots.forEach((p) => names.set(identity(p), { name: profileById.get(p.profileId)?.display_name || p.name, profileId: p.profileId }));
    const b = built.get(ev.id);
    // A finished time trial nudges ratings a tiny bit: everyone with a time, in finishing order.
    if (ev.format === 'time_trial' && ev.status === 'finished') {
      const timed = (b.standings || []).filter((r) => r.time != null);
      if (timed.length >= 2) heats.push({ at: ev.settings?.qualifying?.closesAt || ev.startsAt, weight: TIME_TRIAL_WEIGHT, entries: timed.map((r, i) => ({ pilotId: idOf.get(r.pilotId), position: i + 1 })).filter((e) => e.pilotId) });
    }
    // Team relay: teams race each other (team rating); every pilot of a team gets a small
    // share (RELAY_PILOT_WEIGHT) of a head-to-head result against the other teams' pilots.
    if (isRelay(ev)) {
      for (const h of b.heats || []) {
        const res = ev.results?.[h.id];
        if (!res?.entries?.length) continue;
        const at = res.completedAt || ev.startsAt;
        teamHeats.push({ at, entries: res.entries.map((e) => ({ pilotId: e.pilotId, position: e.position, dnf: e.dnf })) });
        const entries = res.entries.flatMap((e) => ev.pilots.filter((p) => p.team === e.pilotId).map((p) => ({ pilotId: idOf.get(p.id), position: e.position, dnf: e.dnf, group: e.pilotId })));
        heats.push({ at, weight: RELAY_PILOT_WEIGHT, entries });
      }
      continue;
    }
    for (const h of b.heats || []) {
      const res = ev.results?.[h.id];
      if (res?.entries?.length) heats.push({ at: res.completedAt || ev.startsAt, entries: res.entries.map((e) => ({ ...e, pilotId: idOf.get(e.pilotId) })).filter((e) => e.pilotId) });
    }
  }
  const ratingTable = computeRatings(heats);
  const ratings = [...ratingTable.values()].map((r) => ({ ...r, ...names.get(r.pilotId), profile: profileById.get(names.get(r.pilotId)?.profileId) }))
    .sort((a, b) => b.rating - a.rating)
    .map((r, i) => ({ ...r, rank: i + 1 }));
  const ratingByKey = new Map(ratings.map((r) => [r.pilotId, r]));

  // ----- team ratings: average of the top 3 members, plus the average of all members
  const approved = profiles.filter((p) => p.status === 'approved');
  const members = new Map(teams.map((t) => [t.id, approved.filter((p) => p.team_id === t.id).map((p) => profileKey(p.id))]));
  // Team rating comes from team races (Elo between teams, everyone starts at START_RATING).
  // Under it: the average of the team's 3 best pilot ratings, and of all its pilots.
  const teamElo = computeRatings(teamHeats);
  const teamTable = teamRatings(teams, members, new Map(ratings.map((r) => [r.pilotId, r.rating])))
    .map((t) => {
      const elo = teamElo.get(t.teamId);
      return { ...t, top3: t.rating, rating: elo || t.members ? elo?.rating ?? START_RATING : null, teamRaces: elo?.heats || 0, peak: elo?.peak ?? null };
    })
    .sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1) || (b.top3 ?? -1) - (a.top3 ?? -1))
    .map((t, i) => ({ ...t, rank: t.rating == null ? null : i + 1 }));

  // ----- achievements
  const stats = pilotStats({ events, built, identity, ratings: ratingTable, keys: profiles.filter((p) => p.status === 'approved').map((p) => profileKey(p.id)) });
  addLeaderboardStats(stats, vdPilots, (k) => {
    const p = profileById.get(k.slice(2));
    return p ? p.velocidrone_name || p.display_name : names.get(k)?.name;
  }, site);
  const pilotBadges = (k) => badgesFor(PILOT_BADGES, stats.get(k) || {});
  const raceWins = (k) => stats.get(k)?.raceWins || 0;
  const teamStats = new Map(teamTable.map((t) => [t.teamId, {
    ...t,
    teamRaceWins: events.filter((ev) => ev.teamEvent && ev.status === 'finished' && built.get(ev.id)?.teams?.[0]?.teamId === t.teamId && built.get(ev.id).teams[0].points > 0).length,
    memberRaceWins: (members.get(t.teamId) || []).reduce((n, k) => n + raceWins(k), 0),
  }]));
  const teamBadges = (id) => badgesFor(TEAM_BADGES, teamStats.get(id) || {});

  return {
    teamLine: (t) => (t?.top3 != null ? `top-3 pilots ${t.top3} · all ${t.average}` : 'no pilots yet'),
    events, profiles, teams, profileById, teamById, built, ratings, ratingByKey, members, teamTable, teamStats,
    stats, pilotBadges, teamBadges, startRating: START_RATING, vdPilots,
    // A member's VelociDrone leaderboard entry, and the member behind a VelociDrone name.
    vdFor: (profile) => (profile?.velocidrone_name ? vdPilots.find((v) => v.name.trim().toLowerCase() === profile.velocidrone_name.trim().toLowerCase()) || null : null),
    memberForVd: (name) => profiles.find((p) => p.status === 'approved' && p.velocidrone_name && p.velocidrone_name.trim().toLowerCase() === String(name).trim().toLowerCase()) || null,
  };
}
